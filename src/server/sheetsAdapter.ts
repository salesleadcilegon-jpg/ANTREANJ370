import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createInitialDatabase, evaluateClosingAndRollover } from '../shared/queueLogic';
import type { BuddyQueueDatabase } from '../types/buddyQueue';

export interface AuthCredentialsStore {
  adminPasscodeHash: string | null;
  smtPinHashes: Record<string, string>;
}

interface PersistedEnvelope {
  db: BuddyQueueDatabase;
  credentials: AuthCredentialsStore;
}

const IS_SERVERLESS = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
const DATA_DIR = IS_SERVERLESS ? '/tmp/buddy-queue-data' : path.resolve(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'buddy-queue-db.json');

// In-memory warm fallback in case filesystem persistence is temporarily unavailable
let memoryEnvelopeFallback: PersistedEnvelope | null = null;

// Process-level serialization lock for safe concurrent writes + Google Sheets/GAS syncing
let mutexChain: Promise<unknown> = Promise.resolve();

export function runSerialized<T>(fn: () => Promise<T>): Promise<T> {
  const task = mutexChain.then(fn, fn);
  mutexChain = task.then(
    () => undefined,
    () => undefined,
  );
  return task;
}

export function getPersistenceMode(): 'google_sheets' | 'gas_lockservice' | 'local_atomic_store' {
  if (process.env.GAS_WEBAPP_URL?.trim()) {
    return 'gas_lockservice';
  }
  if (
    process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim() &&
    process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim() &&
    process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.trim()
  ) {
    return 'google_sheets';
  }
  return 'local_atomic_store';
}

async function ensureLocalDataFile(): Promise<PersistedEnvelope> {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const raw = await fs.readFile(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw) as PersistedEnvelope;
    if (parsed && parsed.db && parsed.credentials) {
      memoryEnvelopeFallback = parsed;
      return parsed;
    }
  } catch {
    // Initialize fresh database on first boot
  }

  if (memoryEnvelopeFallback) {
    return memoryEnvelopeFallback;
  }

  const initial: PersistedEnvelope = {
    db: createInitialDatabase(new Date()),
    credentials: {
      adminPasscodeHash: null,
      smtPinHashes: {},
    },
  };
  await writeLocalEnvelope(initial);
  return initial;
}

async function writeLocalEnvelope(envelope: PersistedEnvelope): Promise<void> {
  memoryEnvelopeFallback = envelope;
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const tmpFile = `${DATA_FILE}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(tmpFile, JSON.stringify(envelope, null, 2), 'utf8');
    await fs.rename(tmpFile, DATA_FILE);
  } catch (err) {
    console.error('Disk persistence warning (using warm memory fallback):', err instanceof Error ? err.message : err);
  }
}

const SHEET_TABS: Record<string, string[]> = {
  SMT_MASTER: ['Employee_ID', 'SMT_Name', 'Photo_URL', 'Active_Status', 'Role', 'Specialty'],
  DAILY_QUEUE: ['Date', 'Queue_ID', 'Employee_ID', 'SMT_Name', 'Queue_Number', 'Queue_Status', 'Created_At', 'Updated_At'],
  BUDDY_SESSIONS: ['Session_ID', 'Date', 'Employee_ID', 'SMT_Name', 'Entrance', 'Standby_Slot', 'Start_Time', 'End_Time', 'Duration', 'Session_Status', 'Transaction_Status'],
  TRANSACTIONS: ['Transaction_ID', 'Session_ID', 'Date', 'Employee_ID', 'SMT_Name', 'Transaction_Value', 'Transaction_Time', 'Entrance'],
  DAILY_REPORT: ['Date', 'Total_SMT', 'Total_Buddy', 'Successful_Transactions', 'No_Transactions', 'Total_Sales', 'Average_Duration', 'Closing_Time'],
  SYSTEM_SETTINGS: ['Setting_Key', 'Setting_Value'],
  AUDIT_LOG: ['Timestamp', 'User', 'Action', 'Previous_Value', 'New_Value'],
};

let cachedGoogleToken: { token: string; expiresAtMs: number } | null = null;

async function getGoogleSheetsAccessToken(clientEmail: string, privateKeyPem: string): Promise<string> {
  if (cachedGoogleToken && Date.now() < cachedGoogleToken.expiresAtMs) {
    return cachedGoogleToken.token;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const headerB64 = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const claimB64 = Buffer.from(
    JSON.stringify({
      iss: clientEmail,
      scope: 'https://www.googleapis.com/auth/spreadsheets',
      aud: 'https://oauth2.googleapis.com/token',
      exp: nowSec + 3600,
      iat: nowSec,
    }),
  ).toString('base64url');

  const signingInput = `${headerB64}.${claimB64}`;
  const signature = crypto
    .createSign('RSA-SHA256')
    .update(signingInput)
    .end()
    .sign(privateKeyPem, 'base64url');

  const jwt = `${signingInput}.${signature}`;
  const resp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }).toString(),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Google OAuth token exchange failed (${resp.status}): ${errText}`);
  }

  const data = (await resp.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) {
    throw new Error('Google OAuth response missing access_token');
  }

  const ttlMs = Math.max(60, (data.expires_in ?? 3600) - 90) * 1000;
  cachedGoogleToken = {
    token: data.access_token,
    expiresAtMs: Date.now() + ttlMs,
  };
  return data.access_token;
}

async function sheetsRestRequest<T>(
  accessToken: string,
  url: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  const resp = await fetch(url, {
    method: init.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });

  if (!resp.ok) {
    const errBody = await resp.text().catch(() => '');
    throw new Error(`Sheets API HTTP ${resp.status}: ${errBody.slice(0, 240)}`);
  }

  return (await resp.json()) as T;
}

async function syncToGoogleSheets(db: BuddyQueueDatabase): Promise<void> {
  const spreadsheetId = process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim();
  const clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim();
  const rawPrivateKey = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.trim();

  if (!spreadsheetId || !clientEmail || !rawPrivateKey) return;

  const privateKey = rawPrivateKey.replace(/\\n/g, '\n');
  const accessToken = await getGoogleSheetsAccessToken(clientEmail, privateKey);
  const encodedId = encodeURIComponent(spreadsheetId);
  const baseUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodedId}`;

  // Ensure worksheets exist
  const meta = await sheetsRestRequest<{ sheets?: Array<{ properties?: { title?: string } }> }>(
    accessToken,
    `${baseUrl}?fields=sheets.properties.title`,
  );
  const existingTitles = new Set(
    (meta.sheets ?? []).map((s) => s.properties?.title).filter(Boolean) as string[],
  );
  const missingTitles = Object.keys(SHEET_TABS).filter((title) => !existingTitles.has(title));
  if (missingTitles.length > 0) {
    await sheetsRestRequest(accessToken, `${baseUrl}:batchUpdate`, {
      method: 'POST',
      body: {
        requests: missingTitles.map((title) => ({ addSheet: { properties: { title } } })),
      },
    });
  }

  const dataUpdates: Array<{ range: string; values: Array<Array<string | number>> }> = [
    {
      range: 'SMT_MASTER!A1',
      values: [
        SHEET_TABS.SMT_MASTER,
        ...db.smtMaster.map((s) => [s.employeeId, s.smtName, s.photoUrl || '', s.activeStatus, s.role, s.specialty || '']),
      ],
    },
    {
      range: 'DAILY_QUEUE!A1',
      values: [
        SHEET_TABS.DAILY_QUEUE,
        ...db.dailyQueue.map((q) => [
          q.date,
          q.queueId,
          q.employeeId,
          q.smtName,
          q.queueNumber,
          q.queueStatus,
          q.createdAt,
          q.updatedAt,
        ]),
      ],
    },
    {
      range: 'BUDDY_SESSIONS!A1',
      values: [
        SHEET_TABS.BUDDY_SESSIONS,
        ...db.buddySessions.map((b) => [
          b.sessionId,
          b.date,
          b.employeeId,
          b.smtName,
          b.entrance,
          b.standbySlot,
          b.startTime,
          b.endTime ?? '',
          b.durationSeconds,
          b.sessionStatus,
          b.transactionStatus,
        ]),
      ],
    },
    {
      range: 'TRANSACTIONS!A1',
      values: [
        SHEET_TABS.TRANSACTIONS,
        ...db.transactions.map((t) => [
          t.transactionId,
          t.sessionId,
          t.date,
          t.employeeId,
          t.smtName,
          t.transactionValue,
          t.transactionTime,
          t.entrance,
        ]),
      ],
    },
    {
      range: 'DAILY_REPORT!A1',
      values: [
        SHEET_TABS.DAILY_REPORT,
        ...db.dailyReports.map((r) => [
          r.date,
          r.totalSmt,
          r.totalBuddy,
          r.successfulTransactions,
          r.noTransactions,
          r.totalSales,
          r.averageDurationSeconds,
          r.closingTime,
        ]),
      ],
    },
    {
      range: 'SYSTEM_SETTINGS!A1',
      values: [
        SHEET_TABS.SYSTEM_SETTINGS,
        ['store_name', db.settings.storeName],
        ['closing_time_wib', db.settings.closingTimeWib],
        ['next_dispatch_index', String(db.settings.nextDispatchIndex)],
        ['system_status', db.settings.systemStatus],
        ['report_status', db.settings.reportStatus],
        ['operational_date', db.settings.operationalDate],
        ['last_closing_timestamp', db.settings.lastClosingTimestamp ?? ''],
      ],
    },
    {
      range: 'AUDIT_LOG!A1',
      values: [
        SHEET_TABS.AUDIT_LOG,
        ...db.auditLog.slice(0, 200).map((a) => [a.timestamp, a.user, a.action, a.previousValue, a.newValue]),
      ],
    },
  ];

  await sheetsRestRequest(accessToken, `${baseUrl}/values:batchClear`, {
    method: 'POST',
    body: {
      ranges: Object.keys(SHEET_TABS).map((tab) => `${tab}!A:Z`),
    },
  });

  await sheetsRestRequest(accessToken, `${baseUrl}/values:batchUpdate`, {
    method: 'POST',
    body: {
      valueInputOption: 'USER_ENTERED',
      data: dataUpdates,
    },
  });
}

async function syncToGasLockService(db: BuddyQueueDatabase): Promise<void> {
  const gasUrl = process.env.GAS_WEBAPP_URL?.trim();
  if (!gasUrl) return;
  const parsedUrl = new URL(gasUrl);
  if (parsedUrl.protocol !== 'https:') {
    throw new Error('GAS_WEBAPP_URL must use HTTPS');
  }
  const resp = await fetch(gasUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'SYNC_SNAPSHOT',
      secret: process.env.GAS_SHARED_SECRET ?? '',
      db,
    }),
  });
  if (!resp.ok) {
    throw new Error(`GAS LockService HTTP ${resp.status}`);
  }
}

export async function readEnvelope(): Promise<PersistedEnvelope> {
  return runSerialized(async () => {
    const env = await ensureLocalDataFile();
    const evaluated = evaluateClosingAndRollover(env.db, new Date(), 'SYSTEM_CLOCK');
    if (evaluated.changed) {
      env.db = evaluated.db;
      await writeLocalEnvelope(env);
      await replicateExternally(env.db);
    }
    return env;
  });
}

async function replicateExternally(db: BuddyQueueDatabase): Promise<void> {
  const mode = getPersistenceMode();
  if (mode === 'gas_lockservice') {
    await syncToGasLockService(db).catch((err) => {
      console.error('GAS LockService sync error:', err instanceof Error ? err.message : err);
    });
  } else if (mode === 'google_sheets') {
    await syncToGoogleSheets(db).catch((err) => {
      console.error('Google Sheets API sync error:', err instanceof Error ? err.message : err);
    });
  }
}

export async function mutateEnvelope<T>(
  mutator: (env: PersistedEnvelope) => Promise<{ envelope: PersistedEnvelope; result: T; changed: boolean }>,
): Promise<T> {
  return runSerialized(async () => {
    const current = await ensureLocalDataFile();
    const { envelope, result, changed } = await mutator(current);
    if (changed) {
      await writeLocalEnvelope(envelope);
      await replicateExternally(envelope.db);
    }
    return result;
  });
}
