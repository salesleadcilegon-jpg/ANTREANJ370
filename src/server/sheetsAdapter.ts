import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  createInitialDatabase,
  DEFAULT_REMINDER_ACCOUNT,
  evaluateClosingAndRollover,
} from '../shared/queueLogic';
import type {
  AuditLogEntry,
  BuddyQueueDatabase,
  BuddySessionRecord,
  DailyQueueEntry,
  DailyReportRecord,
  EntranceName,
  SmtMasterRecord,
  StandbySlotCode,
  TransactionRecord,
} from '../types/buddyQueue';
import {
  sanitizeRadiusMeters,
  sanitizeStoreCoordinates,
} from '../utils/geofence';
import { extractSpreadsheetId, normalizePhotoUrl } from '../utils/photoUrl';
import { parseLocaleNumber, parseReminderAccountRows, parseSmtSalesRows } from '../utils/smtSales';
import { normalizeWhatsappNumber } from '../utils/whatsapp';
import { getWibParts } from '../utils/wibTime';

export const DEFAULT_SPREADSHEET_ID = '1xBeKFihVIBn1n1dhrirKCg_Kn0cyCnpc8LbupFUy46E';

export interface SmtOtpChallenge {
  codeHash: string;
  expiresAtMs: number;
  latitude: number;
  longitude: number;
  accuracyMeters?: number;
}

export interface AuthCredentialsStore {
  adminPasscodeHash: string | null;
  smtPinHashes: Record<string, string>;
  smtOtpChallenges?: Record<string, SmtOtpChallenge>;
}

interface PersistedEnvelope {
  db: BuddyQueueDatabase;
  credentials: AuthCredentialsStore;
}

const IS_SERVERLESS = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
const DATA_DIR = IS_SERVERLESS ? '/tmp/buddy-queue-data' : path.resolve(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'buddy-queue-db.json');

let memoryEnvelopeFallback: PersistedEnvelope | null = null;
let mutexChain: Promise<unknown> = Promise.resolve();

export function runSerialized<T>(fn: () => Promise<T>): Promise<T> {
  const task = mutexChain.then(fn, fn);
  mutexChain = task.then(
    () => undefined,
    () => undefined,
  );
  return task;
}

export function getConfiguredSpreadsheetId(): string {
  const fromEnv = process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim();
  if (fromEnv) {
    return extractSpreadsheetId(fromEnv) || fromEnv;
  }
  return DEFAULT_SPREADSHEET_ID;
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

let hasAttemptedInitialHydration = false;
let hasHydratedRemoteSuccessfully = false;

export function resetRemoteSyncStateForTest(): void {
  hasAttemptedInitialHydration = false;
  hasHydratedRemoteSuccessfully = false;
  lastRemoteRefreshMs = 0;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 12000,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function ensureLocalDataFile(): Promise<PersistedEnvelope> {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const raw = await fs.readFile(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw) as PersistedEnvelope;
    if (parsed && parsed.db && parsed.credentials) {
      const safeCoords = sanitizeStoreCoordinates(
        parsed.db.settings.storeLatitude,
        parsed.db.settings.storeLongitude,
      );
      parsed.db.settings.storeLatitude = safeCoords.latitude;
      parsed.db.settings.storeLongitude = safeCoords.longitude;
      parsed.db.settings.checkInRadiusMeters = sanitizeRadiusMeters(
        parsed.db.settings.checkInRadiusMeters,
      );
      // Safe migration for newly introduced fields
      if (!parsed.db.reminderAccount) {
        parsed.db.reminderAccount = { ...DEFAULT_REMINDER_ACCOUNT };
      }
      if (!Array.isArray(parsed.db.reminderLogs)) {
        parsed.db.reminderLogs = [];
      }
      if (!Array.isArray(parsed.db.smtSalesMtd)) {
        parsed.db.smtSalesMtd = [];
      }
      if (!parsed.credentials.smtOtpChallenges) {
        parsed.credentials.smtOtpChallenges = {};
      }
      memoryEnvelopeFallback = parsed;
      // On cold boot of local/serverless store, hydrate once from live Google Sheet and merge safely
      if (!hasAttemptedInitialHydration) {
        hasAttemptedInitialHydration = true;
        const hydrated = await hydrateDatabaseFromGoogleSheet().catch(() => null);
        if (hydrated?.ok) {
          hasHydratedRemoteSuccessfully = true;
          parsed.db = mergeRemoteAndLocalDb(parsed.db, hydrated.db);
          await writeLocalEnvelope(parsed);
        }
      }
      return parsed;
    }
  } catch {
    // Initialize fresh database on first boot
  }

  if (memoryEnvelopeFallback) {
    return memoryEnvelopeFallback;
  }

  const baseDb = createInitialDatabase(new Date());
  hasAttemptedInitialHydration = true;
  const hydrated = await hydrateDatabaseFromGoogleSheet().catch(() => null);
  if (hydrated?.ok) {
    hasHydratedRemoteSuccessfully = true;
  }
  const initial: PersistedEnvelope = {
    db: hydrated?.ok ? hydrated.db : baseDb,
    credentials: {
      adminPasscodeHash: null,
      smtPinHashes: {},
      smtOtpChallenges: {},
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

export const SHEET_TABS: Record<string, string[]> = {
  // Full Columns A–G: Employee_ID, SMT_Name, Photo_URL, Active_Status, Role, Specialty, WhatsApp_Number
  SMT_MASTER: ['Employee_ID', 'SMT_Name', 'Photo_URL', 'Active_Status', 'Role', 'Specialty', 'WhatsApp_Number'],
  DAILY_QUEUE: ['Date', 'Queue_ID', 'Employee_ID', 'SMT_Name', 'Queue_Number', 'Queue_Status', 'Created_At', 'Updated_At'],
  BUDDY_SESSIONS: [
    'Session_ID',
    'Date',
    'Employee_ID',
    'SMT_Name',
    'Entrance',
    'Standby_Slot',
    'Start_Time',
    'End_Time',
    'Duration_Seconds',
    'Session_Status',
    'Transaction_Status',
    'Fpro_Count',
    'Comser_Value',
    'Pending_Value',
    'Pending_Reason',
  ],
  TRANSACTIONS: [
    'Transaction_ID',
    'Session_ID',
    'Date',
    'Employee_ID',
    'SMT_Name',
    'Transaction_Value',
    'Transaction_Time',
    'Entrance',
    'Fpro_Count',
    'Comser_Value',
  ],
  DAILY_REPORT: [
    'Date',
    'Total_SMT',
    'Total_Buddy',
    'Successful_Transactions',
    'No_Transactions',
    'Unfinished_Sessions',
    'Total_Sales',
    'Average_Duration_Seconds',
    'Closing_Time',
    'Report_Status',
    'Total_Fpro',
    'Total_Comser',
    'Total_Pending_Value',
  ],
  SYSTEM_SETTINGS: ['Setting_Key', 'Setting_Value'],
  AUDIT_LOG: ['Timestamp', 'User', 'Action', 'Previous_Value', 'New_Value'],
};

/**
 * Parses a CSV line supporting quoted fields and escaped double quotes.
 */
function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      out.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  out.push(current.trim());
  return out;
}

/**
 * Maps rows from SMT_MASTER (columns A to F) into typed SmtMasterRecord entries.
 * Supports flexible casing/spacing for Active_Status and Role.
 */
export function parseSmtMasterRows(rows: string[][]): SmtMasterRecord[] {
  const records: SmtMasterRecord[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const colA = (row[0] ?? '').trim(); // Employee_ID
    const colB = (row[1] ?? '').trim(); // SMT_Name
    const colC = (row[2] ?? '').trim(); // Photo_URL
    const colD = (row[3] ?? '').trim().toUpperCase(); // Active_Status
    const colE = (row[4] ?? '').trim().toUpperCase().replace(/\s+/g, '_'); // Role
    const colF = (row[5] ?? '').trim(); // Specialty
    const colG = (row[6] ?? '').trim(); // WhatsApp_Number

    if (!colA || !colB) continue;
    // Skip header row
    if (i === 0 && /employee[_\s]?id|id/i.test(colA) && /name|nama/i.test(colB)) {
      continue;
    }

    const employeeId = colA.toUpperCase();
    if (seen.has(employeeId)) continue;
    seen.add(employeeId);

    const activeStatus: SmtMasterRecord['activeStatus'] =
      colD === 'INACTIVE' || colD === 'NONAKTIF' || colD === 'FALSE' || colD === 'OFF'
        ? 'INACTIVE'
        : 'ACTIVE';

    const role: SmtMasterRecord['role'] =
      colE === 'LEAD_SMT' || colE === 'LEAD'
        ? 'LEAD_SMT'
        : colE === 'SENIOR_SMT' || colE === 'SENIOR'
          ? 'SENIOR_SMT'
          : 'SMT';

    records.push({
      employeeId,
      smtName: colB,
      photoUrl: normalizePhotoUrl(colC),
      activeStatus,
      role,
      specialty: colF || 'Sales Marketing Team',
      whatsappNumber: normalizeWhatsappNumber(colG) || '',
    });
  }

  return records;
}

/**
 * Fetches live SMT_MASTER columns A:F directly from the configured Google Sheet.
 * Tries (1) Service Account JWT if configured, (2) GAS READ_SMT_MASTER if configured,
 * (3) Google Sheets gviz CSV endpoint (works when sheet is shared as Viewer).
 */
export async function pullSmtMasterFromGoogleSheet(
  spreadsheetIdOverride?: string,
  oauthBearerToken?: string,
): Promise<{ ok: true; source: string; spreadsheetId: string; records: SmtMasterRecord[] } | { ok: false; error: string }> {
  const spreadsheetId = extractSpreadsheetId(spreadsheetIdOverride || '') || getConfiguredSpreadsheetId();
  if (!spreadsheetId) {
    return { ok: false, error: 'Spreadsheet ID tidak valid.' };
  }

  // 1. User OAuth Bearer token (if Admin signed in with Google)
  if (oauthBearerToken) {
    try {
      const encodedId = encodeURIComponent(spreadsheetId);
      const data = await sheetsRestRequest<{ values?: string[][] }>(
        oauthBearerToken,
        `https://sheets.googleapis.com/v4/spreadsheets/${encodedId}/values/SMT_MASTER!A1:G200`,
      );
      const records = parseSmtMasterRows(data.values ?? []);
      if (records.length > 0) {
        return { ok: true, source: 'google_oauth', spreadsheetId, records };
      }
    } catch {
      // Fall through to other configured adapters
    }
  }

  // 2. Service Account JWT
  const clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim();
  const rawPrivateKey = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.trim();
  if (clientEmail && rawPrivateKey) {
    try {
      const accessToken = await getGoogleSheetsAccessToken(clientEmail, rawPrivateKey.replace(/\\n/g, '\n'));
      const encodedId = encodeURIComponent(spreadsheetId);
      const data = await sheetsRestRequest<{ values?: string[][] }>(
        accessToken,
        `https://sheets.googleapis.com/v4/spreadsheets/${encodedId}/values/SMT_MASTER!A1:G200`,
      );
      const records = parseSmtMasterRows(data.values ?? []);
      if (records.length > 0) {
        return { ok: true, source: 'service_account', spreadsheetId, records };
      }
    } catch {
      // Fall through to CSV gviz
    }
  }

  // 3. Google Apps Script READ_SMT_MASTER
  const gasUrl = process.env.GAS_WEBAPP_URL?.trim();
  if (gasUrl) {
    try {
      const resp = await fetch(gasUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'READ_SMT_MASTER',
          secret: process.env.GAS_SHARED_SECRET ?? '',
        }),
      });
      if (resp.ok) {
        const json = (await resp.json().catch(() => ({}))) as { ok?: boolean; rows?: string[][] };
        if (json.ok && Array.isArray(json.rows)) {
          const records = parseSmtMasterRows(json.rows);
          if (records.length > 0) {
            const hasAnyWa = records.some((r) => Boolean(normalizeWhatsappNumber(r.whatsappNumber)));
            if (!hasAnyWa) {
              const csvWaMap = await fetchSmtMasterWhatsappMapFromCsv(spreadsheetId);
              if (csvWaMap.size > 0) {
                for (const rec of records) {
                  const wa = csvWaMap.get(rec.employeeId);
                  if (wa) rec.whatsappNumber = wa;
                }
              }
            }
            return { ok: true, source: 'gas_lockservice', spreadsheetId, records };
          }
        }
      }
    } catch {
      // Fall through to CSV gviz
    }
  }

  // 4. Google Sheets gviz CSV (columns A:G)
  for (const sheetTab of ['SMT_MASTER', 'SMT MASTER']) {
    try {
      const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(sheetTab)}&range=A1:G200`;
      const resp = await fetch(url, { redirect: 'follow' });
      if (!resp.ok) continue;
      const csvText = await resp.text();
      if (!csvText.trim() || csvText.trim().startsWith('<!DOCTYPE')) continue;
      const lines = csvText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      const rows = lines.map(parseCsvLine);
      const records = parseSmtMasterRows(rows);
      if (records.length > 0) {
        return { ok: true, source: 'google_sheets_csv', spreadsheetId, records };
      }
    } catch {
      // Try next tab name
    }
  }

  return {
    ok: false,
    error: 'Gagal membaca sheet SMT_MASTER (kolom A–G). Pastikan tab bernama SMT_MASTER dan Spreadsheet dapat diakses.',
  };
}

function parseCsvTable(csvText: string): string[][] {
  if (!csvText.trim() || csvText.trim().startsWith('<!DOCTYPE')) return [];
  return csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map(parseCsvLine);
}

const LEGACY_DUMMY_EMPLOYEE_RE = /^SMT-10[1-8]$/i;

export function filterOrphanedDummyQueue(
  queue: DailyQueueEntry[],
  smtMaster: SmtMasterRecord[],
): DailyQueueEntry[] {
  if (smtMaster.length === 0) return queue;
  const validIds = new Set(smtMaster.map((s) => s.employeeId.toUpperCase()));
  return queue.filter((q) => {
    const id = q.employeeId.toUpperCase();
    if (LEGACY_DUMMY_EMPLOYEE_RE.test(id) && !validIds.has(id)) {
      return false;
    }
    return true;
  });
}

async function fetchSmtMasterWhatsappMapFromCsv(spreadsheetId: string): Promise<Map<string, string>> {
  const waMap = new Map<string, string>();
  for (const sheetTab of ['SMT_MASTER', 'SMT MASTER']) {
    try {
      const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(sheetTab)}&range=A1:G200`;
      const resp = await fetch(url, { redirect: 'follow' });
      if (!resp.ok) continue;
      const csvText = await resp.text();
      const rows = parseCsvTable(csvText);
      const parsed = parseSmtMasterRows(rows);
      for (const rec of parsed) {
        const wa = normalizeWhatsappNumber(rec.whatsappNumber);
        if (wa) waMap.set(rec.employeeId.toUpperCase(), wa);
      }
      if (waMap.size > 0) break;
    } catch {
      // Ignore optional fallback fetch failure
    }
  }
  return waMap;
}

export function mergeSmtMasterPreserveWhatsapp(
  primary: SmtMasterRecord[],
  fallback: SmtMasterRecord[],
): SmtMasterRecord[] {
  if (primary.length === 0) return fallback;
  const fallbackWaById = new Map<string, string>();
  for (const rec of fallback) {
    const wa = normalizeWhatsappNumber(rec.whatsappNumber);
    if (wa) fallbackWaById.set(rec.employeeId.toUpperCase(), wa);
  }
  return primary.map((rec) => {
    const cleanPrimary = normalizeWhatsappNumber(rec.whatsappNumber);
    if (cleanPrimary) {
      return { ...rec, whatsappNumber: cleanPrimary };
    }
    const kept = fallbackWaById.get(rec.employeeId.toUpperCase());
    return kept ? { ...rec, whatsappNumber: kept } : rec;
  });
}

/**
 * Normalizes date values coming back from Google Sheets / Apps Script / gviz CSV
 * into strict YYYY-MM-DD (Asia/Jakarta WIB).
 * Handles: "2026-12-30", "2026-12-30T00:00:00+07:00", "2026-12-29T18:00:00.000Z",
 * "2026-12-30 00:00:00", "30/12/2026", "12/30/2026".
 */
export function normalizeSheetDate(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

  // ISO timestamp with explicit offset or Z
  const isoWithTz = /^(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}/.test(s);
  if (isoWithTz) {
    // If already +07:00 (WIB), trust the date prefix directly
    if (/\+07:?00$/i.test(s)) return s.slice(0, 10);
    const parsed = new Date(s);
    if (!Number.isNaN(parsed.getTime())) {
      return getWibParts(parsed).date;
    }
    return s.slice(0, 10);
  }

  // "YYYY-MM-DD HH:mm:ss" or "YYYY/MM/DD"
  const ymdMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})\b/);
  if (ymdMatch) {
    const y = ymdMatch[1];
    const m = ymdMatch[2].padStart(2, '0');
    const d = ymdMatch[3].padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  // "DD/MM/YYYY" (Indonesian Sheets default) or "MM/DD/YYYY" (US gviz)
  const slashMatch = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})\b/);
  if (slashMatch) {
    const a = Number(slashMatch[1]);
    const b = Number(slashMatch[2]);
    const y = slashMatch[3];
    let day: number;
    let month: number;
    if (a > 12 && b <= 12) {
      day = a;
      month = b;
    } else if (b > 12 && a <= 12) {
      month = a;
      day = b;
    } else {
      // Default to Indonesian DD/MM/YYYY
      day = a;
      month = b;
    }
    return `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  return s;
}

/**
 * Parses timestamps coming back from Google Sheets / Apps Script as WIB (+07:00)
 * when no explicit timezone offset (Z or ±HH:MM) is present.
 * Prevents an older sheet row from appearing 7 hours newer than a live WIB timestamp.
 */
export function parseWibTimestampMs(ts: string | null | undefined): number {
  const s = String(ts ?? '').trim();
  if (!s) return 0;
  // Already has explicit timezone offset (Z or +HH:MM / -HH:MM / +HHMM)
  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(s)) {
    const parsed = Date.parse(s);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  // YYYY-MM-DD HH:mm:ss or YYYY-MM-DDTHH:mm:ss without timezone -> interpret as WIB (+07:00)
  const localIsoMatch = s.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)/);
  if (localIsoMatch) {
    const parsed = Date.parse(`${localIsoMatch[1]}T${localIsoMatch[2]}+07:00`);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  // Date-only YYYY-MM-DD -> midnight WIB
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const parsed = Date.parse(`${s}T00:00:00+07:00`);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  const fallback = Date.parse(s);
  return Number.isFinite(fallback) ? fallback : 0;
}

function maxQueueActivityMs(db: BuddyQueueDatabase, opDate: string): number {
  let maxMs = 0;
  for (const q of db.dailyQueue) {
    if (q.date === opDate) {
      maxMs = Math.max(maxMs, parseWibTimestampMs(q.updatedAt), parseWibTimestampMs(q.createdAt));
    }
  }
  for (const s of db.buddySessions) {
    if (s.date === opDate) {
      maxMs = Math.max(maxMs, parseWibTimestampMs(s.endTime), parseWibTimestampMs(s.startTime));
    }
  }
  return maxMs;
}

export function mergeRemoteAndLocalDb(
  localDb: BuddyQueueDatabase,
  remoteDb: BuddyQueueDatabase,
): BuddyQueueDatabase {
  const localOp = normalizeSheetDate(localDb.settings.operationalDate) || localDb.settings.operationalDate;
  const remoteOp = normalizeSheetDate(remoteDb.settings.operationalDate) || remoteDb.settings.operationalDate;

  // If local is on a strictly newer operational day (e.g. local rolled over before remote synced), keep local as base
  const localIsNewerDay = Boolean(localOp && remoteOp && localOp > remoteOp);
  const remoteIsNewerDay = Boolean(localOp && remoteOp && remoteOp > localOp);
  const sameDay = !localIsNewerDay && !remoteIsNewerDay;

  const merged = structuredClone(localIsNewerDay ? localDb : remoteDb);
  merged.settings.operationalDate = localIsNewerDay ? localOp : remoteOp || localOp;

  // Never overwrite a populated WA number with an empty string from a stale remote read
  merged.smtMaster = mergeSmtMasterPreserveWhatsapp(
    remoteDb.smtMaster.length > 0 ? remoteDb.smtMaster : localDb.smtMaster,
    localDb.smtMaster,
  );
  // Sanitize coordinates/radius defensively
  const safeCoords = sanitizeStoreCoordinates(
    merged.settings.storeLatitude,
    merged.settings.storeLongitude,
  );
  merged.settings.storeLatitude = safeCoords.latitude;
  merged.settings.storeLongitude = safeCoords.longitude;
  merged.settings.checkInRadiusMeters = sanitizeRadiusMeters(merged.settings.checkInRadiusMeters);

  // Union-merge historical reports (prefer FINALIZED over IN_PROGRESS / PENDING_RECONCILIATION)
  const reportByDate = new Map<string, DailyReportRecord>();
  const rankReport = (r: DailyReportRecord) =>
    r.reportStatus === 'FINALIZED' ? 3 : r.reportStatus === 'PENDING_RECONCILIATION' ? 2 : 1;
  for (const r of [...localDb.dailyReports, ...remoteDb.dailyReports]) {
    const d = normalizeSheetDate(r.date) || r.date;
    const normalized = { ...r, date: d };
    const existing = reportByDate.get(d);
    if (!existing || rankReport(normalized) >= rankReport(existing)) {
      reportByDate.set(d, normalized);
    }
  }
  merged.dailyReports = Array.from(reportByDate.values()).sort((a, b) =>
    b.date.localeCompare(a.date),
  );

  // Union-merge transactions by transactionId
  const txById = new Map<string, TransactionRecord>();
  for (const t of [...localDb.transactions, ...remoteDb.transactions]) {
    const d = normalizeSheetDate(t.date) || t.date;
    txById.set(t.transactionId, { ...t, date: d });
  }
  merged.transactions = Array.from(txById.values()).sort(
    (a, b) => parseWibTimestampMs(b.transactionTime) - parseWibTimestampMs(a.transactionTime),
  );

  // Union-merge buddySessions by sessionId (prefer completed/cancelled/unfinished over active)
  const sessionRank = (s: BuddySessionRecord) =>
    s.sessionStatus === 'COMPLETED'
      ? 4
      : s.sessionStatus === 'CANCELLED'
        ? 3
        : s.sessionStatus === 'UNFINISHED'
          ? 2
          : 1;
  const sessionById = new Map<string, BuddySessionRecord>();
  for (const s of [...localDb.buddySessions, ...remoteDb.buddySessions]) {
    const d = normalizeSheetDate(s.date) || s.date;
    const normalized = { ...s, date: d };
    const existing = sessionById.get(normalized.sessionId);
    if (!existing) {
      sessionById.set(normalized.sessionId, normalized);
      continue;
    }
    const rNew = sessionRank(normalized);
    const rOld = sessionRank(existing);
    if (rNew > rOld) {
      sessionById.set(normalized.sessionId, normalized);
    } else if (
      rNew === rOld &&
      parseWibTimestampMs(normalized.endTime || normalized.startTime) >=
        parseWibTimestampMs(existing.endTime || existing.startTime)
    ) {
      sessionById.set(normalized.sessionId, normalized);
    }
  }
  merged.buddySessions = Array.from(sessionById.values()).sort(
    (a, b) => parseWibTimestampMs(b.startTime) - parseWibTimestampMs(a.startTime),
  );

  // Normalize & union-merge dailyQueue by (date, employeeId) so concurrent logins never wipe each other
  const cleanRemoteQueue = filterOrphanedDummyQueue(
    remoteDb.dailyQueue.map((q) => ({ ...q, date: normalizeSheetDate(q.date) || q.date })),
    merged.smtMaster,
  );
  const cleanLocalQueue = filterOrphanedDummyQueue(
    localDb.dailyQueue.map((q) => ({ ...q, date: normalizeSheetDate(q.date) || q.date })),
    merged.smtMaster,
  );

  const queueStatusRank = (st: DailyQueueEntry['queueStatus']) =>
    st === 'BUDDY' ? 5 : st === 'PAUSED' ? 4 : st === 'WAITING' ? 3 : st === 'FROZEN' ? 2 : 1;

  const queueByKey = new Map<string, DailyQueueEntry>();
  const upsertQueue = (entry: DailyQueueEntry) => {
    const key = `${entry.date}::${entry.employeeId.toUpperCase()}`;
    const existing = queueByKey.get(key);
    if (!existing) {
      queueByKey.set(key, entry);
      return;
    }
    const tNew = parseWibTimestampMs(entry.updatedAt) || parseWibTimestampMs(entry.createdAt);
    const tOld = parseWibTimestampMs(existing.updatedAt) || parseWibTimestampMs(existing.createdAt);
    if (tNew > tOld) {
      queueByKey.set(key, entry);
    } else if (tNew === tOld) {
      const rankDiff = queueStatusRank(entry.queueStatus) - queueStatusRank(existing.queueStatus);
      if (rankDiff > 0 || (rankDiff === 0 && entry.queueNumber > existing.queueNumber)) {
        queueByKey.set(key, entry);
      }
    }
  };

  for (const q of cleanRemoteQueue) upsertQueue(q);
  for (const q of cleanLocalQueue) upsertQueue(q);

  // Resolve rare concurrent duplicate queueNumber ties for the active operational day deterministically by createdAt
  const opDate = merged.settings.operationalDate;
  const allMergedQueue = Array.from(queueByKey.values());
  const todayEntries = allMergedQueue
    .filter((q) => q.date === opDate)
    .sort((a, b) => {
      if (a.queueNumber !== b.queueNumber) return a.queueNumber - b.queueNumber;
      const ca = parseWibTimestampMs(a.createdAt);
      const cb = parseWibTimestampMs(b.createdAt);
      if (ca !== cb) return ca - cb;
      return a.employeeId.localeCompare(b.employeeId);
    });

  // Detect concurrent duplicate queueNumber collisions for the active operational day.
  // When no collisions exist, preserve assigned numbers as-is.
  // When collisions occur (e.g. two instances assigned #1 independently), re-index chronologically
  // by last turn timestamp (updatedAt, then createdAt) so FIFO order stays completely fair.
  const seenNums = new Set<number>();
  let hasQueueNumberCollision = false;
  for (const entry of todayEntries) {
    if (seenNums.has(entry.queueNumber)) {
      hasQueueNumberCollision = true;
      break;
    }
    seenNums.add(entry.queueNumber);
  }

  let nextSeq = Math.max(
    localDb.nextQueueSequence,
    remoteDb.nextQueueSequence,
    todayEntries.reduce((m, q) => Math.max(m, q.queueNumber), 0) + 1,
    1,
  );

  if (hasQueueNumberCollision) {
    todayEntries.sort((a, b) => {
      const ua = parseWibTimestampMs(a.updatedAt) || parseWibTimestampMs(a.createdAt);
      const ub = parseWibTimestampMs(b.updatedAt) || parseWibTimestampMs(b.createdAt);
      if (ua !== ub) return ua - ub;
      const ca = parseWibTimestampMs(a.createdAt);
      const cb = parseWibTimestampMs(b.createdAt);
      if (ca !== cb) return ca - cb;
      if (a.queueNumber !== b.queueNumber) return a.queueNumber - b.queueNumber;
      return a.employeeId.localeCompare(b.employeeId);
    });
    todayEntries.forEach((entry, idx) => {
      entry.queueNumber = idx + 1;
    });
    nextSeq = Math.max(nextSeq, todayEntries.length + 1);
  }

  merged.dailyQueue = allMergedQueue;
  merged.nextQueueSequence = nextSeq;

  // Pick nextDispatchIndex from the side with the latest operational activity today
  if (sameDay) {
    const localActivity = maxQueueActivityMs(localDb, opDate);
    const remoteActivity = maxQueueActivityMs(remoteDb, opDate);
    const localSessionsToday = localDb.buddySessions.filter((s) => s.date === opDate).length;
    const remoteSessionsToday = remoteDb.buddySessions.filter((s) => s.date === opDate).length;
    if (localSessionsToday > remoteSessionsToday || (localSessionsToday === remoteSessionsToday && localActivity > remoteActivity)) {
      merged.settings.nextDispatchIndex = localDb.settings.nextDispatchIndex;
    } else {
      merged.settings.nextDispatchIndex = remoteDb.settings.nextDispatchIndex;
    }
  }

  if (merged.announcements.length === 0 && localDb.announcements.length > 0) {
    merged.announcements = localDb.announcements;
  }
  if (merged.smtSalesMtd.length === 0 && localDb.smtSalesMtd.length > 0) {
    merged.smtSalesMtd = localDb.smtSalesMtd;
  }
  if ((merged.reminderLogs?.length ?? 0) === 0 && (localDb.reminderLogs?.length ?? 0) > 0) {
    merged.reminderLogs = localDb.reminderLogs;
  }

  // Merge processedOpIds for idempotency across serverless instances
  const opSet = new Set([...localDb.processedOpIds, ...remoteDb.processedOpIds]);
  merged.processedOpIds = Array.from(opSet).slice(-500);
  merged.stateVersion = Math.max(localDb.stateVersion, remoteDb.stateVersion);
  return merged;
}

function isHeaderRow(row: string[] | undefined, keyword: RegExp): boolean {
  if (!row || row.length === 0) return false;
  return keyword.test(row[0] ?? '');
}

export function buildDatabaseFromTabRows(
  tabRows: Record<string, string[][]>,
  fallbackBase: BuddyQueueDatabase,
): BuddyQueueDatabase {
  const db: BuddyQueueDatabase = structuredClone(fallbackBase);
  const wib = getWibParts(new Date());

  // 1. SMT_MASTER (A–G)
  const smtRows = tabRows.SMT_MASTER ?? [];
  const parsedSmt = parseSmtMasterRows(smtRows);
  if (parsedSmt.length > 0) {
    db.smtMaster = parsedSmt;
  }

  // 1b. REMINDER_AKUN (A–B) — read-only reference tab
  const reminderRows = tabRows.REMINDER_AKUN ?? [];
  if (reminderRows.length > 0) {
    db.reminderAccount = parseReminderAccountRows(reminderRows, DEFAULT_REMINDER_ACCOUNT);
  }

  // 1c. SMT_SALES (A–T) — read-only MTD comparison tab
  const salesRows = tabRows.SMT_SALES ?? [];
  if (salesRows.length > 0) {
    const parsedSales = parseSmtSalesRows(salesRows);
    if (parsedSales.length > 0) {
      db.smtSalesMtd = parsedSales;
    }
  }

  // 2. SYSTEM_SETTINGS (handles merged "Setting_Key store_name" header gracefully)
  const settingRows = tabRows.SYSTEM_SETTINGS ?? [];
  for (const row of settingRows) {
    const rawKey = (row[0] ?? '').trim();
    const rawVal = (row[1] ?? '').trim();
    if (!rawKey) continue;
    if (rawKey === 'Setting_Key' && rawVal === 'Setting_Value') continue;
    const key = rawKey.replace(/^Setting_Key\s+/i, '').trim();
    const val = rawVal.replace(/^Setting_Value\s+/i, '').trim();
    if (key === 'store_name' && val) db.settings.storeName = val;
    if (key === 'closing_time_wib' && /^\d{2}:\d{2}$/.test(val)) db.settings.closingTimeWib = val;
    if (key === 'next_dispatch_index' && Number.isFinite(Number(val))) {
      db.settings.nextDispatchIndex = Math.max(0, Math.floor(Number(val)));
    }
    if (key === 'system_status' && (val === 'OPEN' || val === 'CLOSING' || val === 'CLOSED')) {
      db.settings.systemStatus = val;
    }
    if (key === 'report_status' && (val === 'IN_PROGRESS' || val === 'FINALIZED')) {
      db.settings.reportStatus = val;
    }
    if (key === 'operational_date') {
      const normalizedOp = normalizeSheetDate(val);
      if (/^\d{4}-\d{2}-\d{2}$/.test(normalizedOp)) {
        db.settings.operationalDate = normalizedOp;
      }
    }
    if (key === 'last_closing_timestamp') {
      db.settings.lastClosingTimestamp = val || null;
    }
    if (key === 'store_latitude') {
      const safe = sanitizeStoreCoordinates(val, db.settings.storeLongitude);
      db.settings.storeLatitude = safe.latitude;
    }
    if (key === 'store_longitude') {
      const safe = sanitizeStoreCoordinates(db.settings.storeLatitude, val);
      db.settings.storeLongitude = safe.longitude;
    }
    if (key === 'checkin_radius_meters') {
      const rawDigits = Number(String(val).replace(/[^\d.-]/g, ''));
      if (Number.isFinite(rawDigits)) {
        db.settings.checkInRadiusMeters = sanitizeRadiusMeters(rawDigits);
      }
    }
    if (key === 'state_version') {
      const ver = Math.floor(Number(String(val).replace(/[^\d]/g, '')));
      if (Number.isFinite(ver) && ver > db.stateVersion) {
        db.stateVersion = ver;
      }
    }
  }
  // Final coordinate safety check (guards against Indonesian-locale corruption like -60.156 / 1.060.531)
  const finalCoords = sanitizeStoreCoordinates(db.settings.storeLatitude, db.settings.storeLongitude);
  db.settings.storeLatitude = finalCoords.latitude;
  db.settings.storeLongitude = finalCoords.longitude;
  db.settings.checkInRadiusMeters = sanitizeRadiusMeters(db.settings.checkInRadiusMeters);

  // 3. DAILY_QUEUE
  const queueRows = tabRows.DAILY_QUEUE ?? [];
  const parsedQueue: DailyQueueEntry[] = [];
  for (let i = 0; i < queueRows.length; i++) {
    const r = queueRows[i];
    if (i === 0 && isHeaderRow(r, /^date$/i)) continue;
    const date = normalizeSheetDate(r[0]);
    const queueId = (r[1] ?? '').trim();
    const employeeId = (r[2] ?? '').trim().toUpperCase();
    const smtName = (r[3] ?? '').trim();
    const rawNumText = String(r[4] ?? '').replace(/^[#\s]+/, '').trim();
    const parsedNum = parseLocaleNumber(rawNumText);
    const queueNumber =
      rawNumText && Number.isFinite(parsedNum) && parsedNum > 0
        ? Math.round(parsedNum)
        : i + 1;
    const queueStatus = (r[5] ?? 'WAITING').trim().toUpperCase() as DailyQueueEntry['queueStatus'];
    if (!date || !employeeId) continue;
    parsedQueue.push({
      date,
      queueId: queueId || `Q-${date}-${employeeId}`,
      employeeId,
      smtName: smtName || employeeId,
      queueNumber,
      queueStatus:
        queueStatus === 'BUDDY' ||
        queueStatus === 'PAUSED' ||
        queueStatus === 'FROZEN' ||
        queueStatus === 'OFFLINE'
          ? queueStatus
          : 'WAITING',
      createdAt: (r[6] ?? wib.isoWib).trim() || wib.isoWib,
      updatedAt: (r[7] ?? wib.isoWib).trim() || wib.isoWib,
    });
  }
  const cleanedQueue = filterOrphanedDummyQueue(parsedQueue, db.smtMaster);
  if (cleanedQueue.length > 0) {
    db.dailyQueue = cleanedQueue;
    const maxSeq = cleanedQueue.reduce((max, q) => Math.max(max, q.queueNumber), db.nextQueueSequence - 1);
    db.nextQueueSequence = maxSeq + 1;
  }

  const normalizeEntrance = (raw: string, slot: StandbySlotCode): EntranceName => {
    if (/entrance\s*2|floor\s*2|l2/i.test(raw)) return 'Gate Entrance 2, Floor 2';
    if (/entrance\s*1|floor\s*1|l1/i.test(raw)) return 'Gate Entrance 1, Floor 1';
    return slot === 'L2-A' ? 'Gate Entrance 2, Floor 2' : 'Gate Entrance 1, Floor 1';
  };

  // 4. BUDDY_SESSIONS
  const sessionRows = tabRows.BUDDY_SESSIONS ?? [];
  const parsedSessions: BuddySessionRecord[] = [];
  const sessionSlotMap = new Map<string, StandbySlotCode>();
  for (let i = 0; i < sessionRows.length; i++) {
    const r = sessionRows[i];
    if (i === 0 && isHeaderRow(r, /^session[_\s]?id$/i)) continue;
    const sessionId = (r[0] ?? '').trim();
    const date = normalizeSheetDate(r[1]);
    const employeeId = (r[2] ?? '').trim().toUpperCase();
    if (!sessionId || !date || !employeeId) continue;
    const slotRaw = (r[5] ?? 'L1-A').trim().toUpperCase();
    const standbySlot: StandbySlotCode =
      slotRaw === 'L1-B' || slotRaw === 'L2-A' ? slotRaw : 'L1-A';
    sessionSlotMap.set(sessionId, standbySlot);
    const sessionStatus = (r[9] ?? 'COMPLETED').trim().toUpperCase() as BuddySessionRecord['sessionStatus'];
    const txStatus = (r[10] ?? 'PENDING').trim().toUpperCase() as BuddySessionRecord['transactionStatus'];
    parsedSessions.push({
      sessionId,
      date,
      employeeId,
      smtName: (r[3] ?? employeeId).trim(),
      entrance: normalizeEntrance((r[4] ?? '').trim(), standbySlot),
      standbySlot,
      startTime: (r[6] ?? wib.isoWib).trim(),
      endTime: (r[7] ?? '').trim() || null,
      durationSeconds: Number.isFinite(Number(r[8])) ? Number(r[8]) : 0,
      sessionStatus:
        sessionStatus === 'ACTIVE' || sessionStatus === 'CANCELLED' || sessionStatus === 'UNFINISHED'
          ? sessionStatus
          : 'COMPLETED',
      transactionStatus:
        txStatus === 'SUCCESS' || txStatus === 'NO_TRANSACTION' ? txStatus : 'PENDING',
      transactionValue: 0,
      fproCount: Math.max(0, Math.round(parseLocaleNumber(r[11]))),
      comserValue: Math.max(0, Math.round(parseLocaleNumber(r[12]))),
      pendingValue: Math.max(0, Math.round(parseLocaleNumber(r[13]))),
      pendingReason: (r[14] ?? '').trim() || undefined,
    });
  }

  // 5. TRANSACTIONS
  const txRows = tabRows.TRANSACTIONS ?? [];
  const parsedTx: TransactionRecord[] = [];
  const txValueBySession = new Map<string, number>();
  for (let i = 0; i < txRows.length; i++) {
    const r = txRows[i];
    if (i === 0 && isHeaderRow(r, /^transaction[_\s]?id$/i)) continue;
    const transactionId = (r[0] ?? '').trim();
    const sessionId = (r[1] ?? '').trim();
    const date = normalizeSheetDate(r[2]);
    const employeeId = (r[3] ?? '').trim().toUpperCase();
    const transactionValue = Number(String(r[5] ?? '0').replace(/[^\d.-]/g, ''));
    if (!transactionId || !sessionId || !employeeId || !Number.isFinite(transactionValue)) continue;
    txValueBySession.set(sessionId, (txValueBySession.get(sessionId) ?? 0) + transactionValue);
    const slotFromSession = sessionSlotMap.get(sessionId) ?? (/floor\s*2|entrance\s*2/i.test(r[7] ?? '') ? 'L2-A' : 'L1-A');
    parsedTx.push({
      transactionId,
      sessionId,
      date,
      employeeId,
      smtName: (r[4] ?? employeeId).trim(),
      transactionValue,
      fproCount: Math.max(0, Math.round(parseLocaleNumber(r[8]))),
      comserValue: Math.max(0, Math.round(parseLocaleNumber(r[9]))),
      transactionTime: (r[6] ?? wib.isoWib).trim(),
      entrance: normalizeEntrance((r[7] ?? '').trim(), slotFromSession),
      standbySlot: slotFromSession,
    });
  }
  for (const s of parsedSessions) {
    s.transactionValue = txValueBySession.get(s.sessionId) ?? 0;
  }
  if (parsedSessions.length > 0) db.buddySessions = parsedSessions;
  if (parsedTx.length > 0) db.transactions = parsedTx;

  // 6. DAILY_REPORT
  const reportRows = tabRows.DAILY_REPORT ?? [];
  const parsedReports: DailyReportRecord[] = [];
  for (let i = 0; i < reportRows.length; i++) {
    const r = reportRows[i];
    if (i === 0 && isHeaderRow(r, /^date$/i)) continue;
    const date = normalizeSheetDate(r[0]);
    if (!date) continue;
    parsedReports.push({
      date,
      totalSmt: Number(r[1] ?? 0) || 0,
      totalBuddy: Number(r[2] ?? 0) || 0,
      successfulTransactions: Number(r[3] ?? 0) || 0,
      noTransactions: Number(r[4] ?? 0) || 0,
      unfinishedSessions: Number(r[5] ?? 0) || 0,
      totalSales: Number(String(r[6] ?? '0').replace(/[^\d.-]/g, '')) || 0,
      averageDurationSeconds: Number(r[7] ?? 0) || 0,
      closingTime: (r[8] ?? db.settings.closingTimeWib).trim(),
      reportStatus: (r[9] ?? '').trim().toUpperCase() === 'FINALIZED' ? 'FINALIZED' : 'IN_PROGRESS',
      totalFpro: Math.max(0, Math.round(parseLocaleNumber(r[10]))),
      totalComser: Math.max(0, Math.round(parseLocaleNumber(r[11]))),
      totalPendingValue: Math.max(0, Math.round(parseLocaleNumber(r[12]))),
    });
  }
  if (parsedReports.length > 0) db.dailyReports = parsedReports;

  // 7. AUDIT_LOG
  const auditRows = tabRows.AUDIT_LOG ?? [];
  const parsedAudit: AuditLogEntry[] = [];
  for (let i = 0; i < auditRows.length; i++) {
    const r = auditRows[i];
    if (i === 0 && isHeaderRow(r, /^timestamp$/i)) continue;
    const timestamp = (r[0] ?? '').trim();
    const action = (r[2] ?? '').trim();
    if (!timestamp || !action) continue;
    parsedAudit.push({
      id: `AUD-SHEET-${i}`,
      timestamp,
      user: (r[1] ?? 'SYSTEM').trim(),
      action,
      previousValue: (r[3] ?? '').trim(),
      newValue: (r[4] ?? '').trim(),
    });
  }
  if (parsedAudit.length > 0) db.auditLog = parsedAudit;

  db.stateVersion += 1;
  return db;
}

/**
 * Hydrates ALL 7 worksheets from the configured Google Sheet.
 * Tries (1) OAuth Bearer token, (2) Service Account, (3) GAS READ_ALL, (4) public gviz CSV.
 */
export async function hydrateDatabaseFromGoogleSheet(
  spreadsheetIdOverride?: string,
  oauthBearerToken?: string,
): Promise<{ ok: true; source: string; spreadsheetId: string; db: BuddyQueueDatabase } | { ok: false; error: string }> {
  const spreadsheetId = extractSpreadsheetId(spreadsheetIdOverride || '') || getConfiguredSpreadsheetId();
  if (!spreadsheetId) {
    return { ok: false, error: 'Spreadsheet ID tidak valid.' };
  }
  const baseDb = createInitialDatabase(new Date());
  const readTabs = [...Object.keys(SHEET_TABS), 'REMINDER_AKUN', 'SMT_SALES'];

  const tryBatchGet = async (token: string, source: string) => {
    const rangesQuery = readTabs
      .map((t) => `ranges=${encodeURIComponent(t === 'SMT_SALES' ? `${t}!A1:T1000` : `${t}!A1:P5000`)}`)
      .join('&');
    const data = await sheetsRestRequest<{ valueRanges?: Array<{ range?: string; values?: string[][] }> }>(
      token,
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchGet?${rangesQuery}`,
    );
    const tabRows: Record<string, string[][]> = {};
    (data.valueRanges ?? []).forEach((vr, idx) => {
      tabRows[readTabs[idx]] = vr.values ?? [];
    });
    if ((tabRows.SMT_MASTER ?? []).length === 0) return null;
    return {
      ok: true as const,
      source,
      spreadsheetId,
      db: buildDatabaseFromTabRows(tabRows, baseDb),
    };
  };

  if (oauthBearerToken) {
    try {
      const res = await tryBatchGet(oauthBearerToken, 'google_oauth');
      if (res) return res;
    } catch {
      // Fall through
    }
  }

  const clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim();
  const rawPrivateKey = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.trim();
  if (clientEmail && rawPrivateKey) {
    try {
      const accessToken = await getGoogleSheetsAccessToken(clientEmail, rawPrivateKey.replace(/\\n/g, '\n'));
      const res = await tryBatchGet(accessToken, 'service_account');
      if (res) return res;
    } catch {
      // Fall through
    }
  }

  const gasUrl = process.env.GAS_WEBAPP_URL?.trim();
  if (gasUrl) {
    try {
      const resp = await fetchWithTimeout(
        gasUrl,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'READ_ALL', secret: process.env.GAS_SHARED_SECRET ?? '' }),
        },
        12000,
      );
      if (resp.ok) {
        const json = (await resp.json().catch(() => ({}))) as {
          ok?: boolean;
          data?: Record<string, string[][]>;
        };
        if (json.ok && json.data && Array.isArray(json.data.SMT_MASTER) && json.data.SMT_MASTER.length > 0) {
          const mergedData: Record<string, string[][]> = { ...json.data };
          const smtRows = mergedData.SMT_MASTER;
          const hasAnyColG = smtRows.some((r, idx) => {
            if (idx === 0) return false;
            return Boolean(normalizeWhatsappNumber(r[6] ?? ''));
          });
          const needsColGMerge = !hasAnyColG || smtRows.every((r) => (r?.length ?? 0) < 7);
          const missingRefTabs = (['REMINDER_AKUN', 'SMT_SALES'] as const).filter(
            (t) => !Array.isArray(mergedData[t]) || mergedData[t].length === 0,
          );
          await Promise.all([
            ...missingRefTabs.map(async (tab) => {
              try {
                const rangeParam = tab === 'SMT_SALES' ? '&range=A1:T500' : '';
                const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(tab)}${rangeParam}`;
                const r = await fetch(url, { redirect: 'follow' });
                if (r.ok) {
                  const text = await r.text();
                  const parsedRows = parseCsvTable(text);
                  if (parsedRows.length > 0) mergedData[tab] = parsedRows;
                }
              } catch {
                // Ignore optional fallback fetch failure
              }
            }),
            needsColGMerge
              ? (async () => {
                  const waMap = await fetchSmtMasterWhatsappMapFromCsv(spreadsheetId);
                  if (waMap.size > 0) {
                    mergedData.SMT_MASTER = smtRows.map((row, idx) => {
                      if (idx === 0) {
                        const header = [...row];
                        while (header.length < 7) header.push('');
                        if (!header[6]) header[6] = 'WhatsApp_Number';
                        return header;
                      }
                      const empId = (row[0] ?? '').trim().toUpperCase();
                      const wa = waMap.get(empId);
                      const padded = [...row];
                      while (padded.length < 7) padded.push('');
                      if (!normalizeWhatsappNumber(padded[6]) && wa) {
                        padded[6] = wa;
                      }
                      return padded;
                    });
                  }
                })()
              : Promise.resolve(),
          ]);
          return {
            ok: true,
            source: 'gas_lockservice',
            spreadsheetId,
            db: buildDatabaseFromTabRows(mergedData, baseDb),
          };
        }
      }
    } catch {
      // Fall through
    }
  }

  // Fallback: parallel gviz CSV fetch of core + reference tabs (never writes to REMINDER_AKUN or SMT_SALES)
  try {
    const entries = await Promise.all(
      readTabs.map(async (tab) => {
        const rangeParam = tab === 'SMT_SALES' ? '&range=A1:T500' : '';
        const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(tab)}${rangeParam}`;
        const resp = await fetch(url, { redirect: 'follow' });
        if (!resp.ok) return [tab, [] as string[][]] as const;
        const text = await resp.text();
        return [tab, parseCsvTable(text)] as const;
      }),
    );
    const tabRows = Object.fromEntries(entries);
    if ((tabRows.SMT_MASTER ?? []).length > 0) {
      return {
        ok: true,
        source: 'google_sheets_csv',
        spreadsheetId,
        db: buildDatabaseFromTabRows(tabRows, baseDb),
      };
    }
  } catch {
    // Return error below
  }

  return {
    ok: false,
    error: 'Gagal memuat seluruh data dari Google Sheets. Pastikan Spreadsheet bisa diakses.',
  };
}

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
  const spreadsheetId = getConfiguredSpreadsheetId();
  const clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim();
  const rawPrivateKey = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.trim();

  if (!spreadsheetId || !clientEmail || !rawPrivateKey) return;

  const privateKey = rawPrivateKey.replace(/\\n/g, '\n');
  const accessToken = await getGoogleSheetsAccessToken(clientEmail, privateKey);
  await syncToGoogleSheetsWithToken(db, accessToken, spreadsheetId);
}

export async function pushSnapshotWithOAuthToken(
  db: BuddyQueueDatabase,
  oauthBearerToken: string,
  spreadsheetUrlOrId?: string,
): Promise<{ spreadsheetId: string; updatedTabs: string[] }> {
  const spreadsheetId = extractSpreadsheetId(spreadsheetUrlOrId || '') || getConfiguredSpreadsheetId();
  if (!spreadsheetId) {
    throw new Error('Spreadsheet ID tidak valid.');
  }
  await syncToGoogleSheetsWithToken(db, oauthBearerToken, spreadsheetId);
  return { spreadsheetId, updatedTabs: Object.keys(SHEET_TABS) };
}

async function syncToGoogleSheetsWithToken(
  db: BuddyQueueDatabase,
  accessToken: string,
  spreadsheetId: string,
): Promise<void> {
  const encodedId = encodeURIComponent(spreadsheetId);
  const baseUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodedId}`;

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
      range: 'SMT_MASTER!A1:G200',
      values: [
        SHEET_TABS.SMT_MASTER,
        ...db.smtMaster.map((s) => [
          s.employeeId,
          s.smtName,
          s.photoUrl || '',
          s.activeStatus,
          s.role,
          s.specialty || '',
          s.whatsappNumber || '',
        ]),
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
          b.fproCount ?? 0,
          b.comserValue ?? 0,
          b.pendingValue ?? 0,
          b.pendingReason ?? '',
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
          t.fproCount ?? 0,
          t.comserValue ?? 0,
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
          r.unfinishedSessions,
          r.totalSales,
          r.averageDurationSeconds,
          r.closingTime,
          r.reportStatus,
          r.totalFpro ?? 0,
          r.totalComser ?? 0,
          r.totalPendingValue ?? 0,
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
        ['store_latitude', String(db.settings.storeLatitude)],
        ['store_longitude', String(db.settings.storeLongitude)],
        ['checkin_radius_meters', String(db.settings.checkInRadiusMeters)],
        ['state_version', String(db.stateVersion)],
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
      valueInputOption: 'RAW',
      data: dataUpdates,
    },
  });
}

async function syncToGasLockService(db: BuddyQueueDatabase, attempts = 2): Promise<void> {
  const gasUrl = process.env.GAS_WEBAPP_URL?.trim();
  if (!gasUrl) return;
  const parsedUrl = new URL(gasUrl);
  if (parsedUrl.protocol !== 'https:') {
    throw new Error('GAS_WEBAPP_URL must use HTTPS');
  }
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      const resp = await fetchWithTimeout(
        gasUrl,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'SYNC_SNAPSHOT',
            secret: process.env.GAS_SHARED_SECRET ?? '',
            allowQueueDelete: false,
            db,
          }),
        },
        18000,
      );
      if (!resp.ok) {
        throw new Error(`GAS LockService HTTP ${resp.status}`);
      }
      const json = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        code?: string;
      };
      if (json.ok === false) {
        throw new Error(json.error || `GAS LockService error (${json.code || 'UNKNOWN'})`);
      }
      return;
    } catch (err) {
      lastError = err;
      if (i < attempts - 1) {
        await new Promise((r) => setTimeout(r, 450 * (i + 1)));
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error('GAS LockService sync failed');
}

export async function registerQueueEntryInGas(entry: DailyQueueEntry): Promise<{
  supported: boolean;
  ok: boolean;
  alreadyQueued?: boolean;
  entry?: DailyQueueEntry;
}> {
  const gasUrl = process.env.GAS_WEBAPP_URL?.trim();
  if (!gasUrl) return { supported: false, ok: false };
  try {
    const parsedUrl = new URL(gasUrl);
    if (parsedUrl.protocol !== 'https:') return { supported: false, ok: false };
    const resp = await fetchWithTimeout(
      gasUrl,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'REGISTER_QUEUE_ENTRY',
          secret: process.env.GAS_SHARED_SECRET ?? '',
          entry,
        }),
      },
      12000,
    );
    if (!resp.ok) return { supported: true, ok: false };
    const json = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      code?: string;
      alreadyQueued?: boolean;
      entry?: string[];
    };
    if (json.code === 'UNKNOWN_ACTION') {
      return { supported: false, ok: false };
    }
    if (!json.ok) {
      return { supported: true, ok: false };
    }
    const r = json.entry;
    if (Array.isArray(r) && r.length >= 8) {
      return {
        supported: true,
        ok: true,
        alreadyQueued: Boolean(json.alreadyQueued),
        entry: {
          date: normalizeSheetDate(r[0]) || entry.date,
          queueId: String(r[1] || entry.queueId),
          employeeId: String(r[2] || entry.employeeId).toUpperCase(),
          smtName: String(r[3] || entry.smtName),
          queueNumber: Math.max(1, Math.round(Number(r[4]) || entry.queueNumber)),
          queueStatus: String(r[5] || 'WAITING').toUpperCase() as DailyQueueEntry['queueStatus'],
          createdAt: String(r[6] || entry.createdAt),
          updatedAt: String(r[7] || entry.updatedAt),
        },
      };
    }
    return { supported: true, ok: true, alreadyQueued: Boolean(json.alreadyQueued) };
  } catch {
    return { supported: true, ok: false };
  }
}

export async function saveSmtWhatsappToGas(
  employeeId: string,
  whatsappNumber: string,
): Promise<boolean> {
  const gasUrl = process.env.GAS_WEBAPP_URL?.trim();
  const normalizedWa = normalizeWhatsappNumber(whatsappNumber);
  if (!gasUrl || !employeeId || !normalizedWa) return false;
  try {
    const parsedUrl = new URL(gasUrl);
    if (parsedUrl.protocol !== 'https:') return false;
    const resp = await fetch(gasUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'UPDATE_SMT_WA',
        secret: process.env.GAS_SHARED_SECRET ?? '',
        employeeId: employeeId.trim().toUpperCase(),
        whatsappNumber: normalizedWa,
      }),
    });
    if (!resp.ok) return false;
    const json = (await resp.json().catch(() => ({}))) as { ok?: boolean };
    return Boolean(json.ok);
  } catch {
    return false;
  }
}

let lastRemoteRefreshMs = 0;
const REMOTE_REFRESH_INTERVAL_MS = 2500;

async function hydrateRemoteWithRetry(attempts = 2): Promise<Awaited<ReturnType<typeof hydrateDatabaseFromGoogleSheet>> | null> {
  for (let i = 0; i < attempts; i++) {
    const res = await hydrateDatabaseFromGoogleSheet().catch(() => null);
    if (res?.ok) return res;
    if (i < attempts - 1) {
      await new Promise((r) => setTimeout(r, 350));
    }
  }
  return null;
}

export async function readEnvelope(options?: {
  refreshRemoteIfStale?: boolean;
  forceRemoteRefresh?: boolean;
}): Promise<PersistedEnvelope> {
  return runSerialized(async () => {
    const env = await ensureLocalDataFile();
    const mode = getPersistenceMode();
    const canSyncRemote = mode === 'gas_lockservice' || mode === 'google_sheets';
    const shouldRefresh =
      canSyncRemote &&
      (!hasHydratedRemoteSuccessfully ||
        options?.forceRemoteRefresh ||
        (options?.refreshRemoteIfStale &&
          Date.now() - lastRemoteRefreshMs >= REMOTE_REFRESH_INTERVAL_MS));
    let remoteHydratedThisCall = false;
    if (shouldRefresh) {
      lastRemoteRefreshMs = Date.now();
      const hydrated = await hydrateRemoteWithRetry(options?.forceRemoteRefresh ? 2 : 1);
      if (hydrated?.ok) {
        hasHydratedRemoteSuccessfully = true;
        remoteHydratedThisCall = true;
        const prevSerialized = JSON.stringify({
          q: env.db.dailyQueue,
          s: env.db.buddySessions,
          t: env.db.transactions,
          r: env.db.dailyReports,
          op: env.db.settings.operationalDate,
          idx: env.db.settings.nextDispatchIndex,
        });
        const merged = mergeRemoteAndLocalDb(env.db, hydrated.db);
        const nextSerialized = JSON.stringify({
          q: merged.dailyQueue,
          s: merged.buddySessions,
          t: merged.transactions,
          r: merged.dailyReports,
          op: merged.settings.operationalDate,
          idx: merged.settings.nextDispatchIndex,
        });
        if (nextSerialized !== prevSerialized || merged.stateVersion > env.db.stateVersion) {
          if (nextSerialized !== prevSerialized && merged.stateVersion <= env.db.stateVersion) {
            merged.stateVersion = env.db.stateVersion + 1;
          }
          env.db = merged;
          await writeLocalEnvelope(env);
        }
      }
    }
    const evaluated = evaluateClosingAndRollover(env.db, new Date(), 'SYSTEM_CLOCK');
    if (evaluated.changed) {
      env.db = evaluated.db;
      await writeLocalEnvelope(env);
      // Read paths NEVER overwrite remote Google Sheets unless we actually confirmed remote state first.
      if (!canSyncRemote || remoteHydratedThisCall || hasHydratedRemoteSuccessfully) {
        await replicateExternally(env.db);
      }
    }
    return env;
  });
}

async function replicateExternally(db: BuddyQueueDatabase, strict = false): Promise<void> {
  const mode = getPersistenceMode();
  if (mode === 'gas_lockservice') {
    try {
      await syncToGasLockService(db, strict ? 3 : 2);
    } catch (err) {
      console.error('GAS LockService sync error:', err instanceof Error ? err.message : err);
      if (strict) throw err;
    }
  } else if (mode === 'google_sheets') {
    try {
      await syncToGoogleSheets(db);
    } catch (err) {
      console.error('Google Sheets API sync error:', err instanceof Error ? err.message : err);
      if (strict) throw err;
    }
  }
}

export async function mutateEnvelope<T>(
  mutator: (env: PersistedEnvelope) => Promise<{ envelope: PersistedEnvelope; result: T; changed: boolean }>,
  options?: { skipRemoteMerge?: boolean; strictSync?: boolean },
): Promise<T> {
  return runSerialized(async () => {
    const current = await ensureLocalDataFile();
    const mode = getPersistenceMode();
    const canSyncRemote = mode === 'gas_lockservice' || mode === 'google_sheets';
    // Always pull & union-merge remote state before mutating so concurrent serverless instances
    // never overwrite each other's queue entries or reset the daily queue to empty.
    if (!options?.skipRemoteMerge && canSyncRemote) {
      const hydrated = await hydrateRemoteWithRetry(2);
      if (hydrated?.ok) {
        hasHydratedRemoteSuccessfully = true;
        current.db = mergeRemoteAndLocalDb(current.db, hydrated.db);
        lastRemoteRefreshMs = Date.now();
      } else if (!hasHydratedRemoteSuccessfully) {
        const err = new Error(
          'Sinkronisasi Google Sheets sedang sibuk. Silakan coba ulang beberapa detik lagi agar data antrian SMT lain tidak tertimpa.',
        );
        (err as Error & { statusCode?: number }).statusCode = 503;
        throw err;
      }
    }
    const evaluated = evaluateClosingAndRollover(current.db, new Date(), 'SYSTEM_CLOCK');
    if (evaluated.changed) {
      current.db = evaluated.db;
    }
    const { envelope, result, changed } = await mutator(current);
    if (changed || evaluated.changed) {
      await writeLocalEnvelope(envelope);
      if (!canSyncRemote || hasHydratedRemoteSuccessfully) {
        await replicateExternally(envelope.db, Boolean(options?.strictSync));
      }
    }
    return result;
  });
}
