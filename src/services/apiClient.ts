import type {
  AuthSessionUser,
  PublicQueueSnapshot,
  SmtMasterRecord,
  StandbySlotConfig,
} from '../types/buddyQueue';

import { getWibParts } from '../utils/wibTime';

const SMT_SESSION_STORAGE_KEY = 'buddy_queue_smt_session_v1';
const DAILY_SNAPSHOT_CACHE_KEY = 'buddy_queue_daily_snapshot_v1';

interface StoredSmtSession {
  token: string;
  user: AuthSessionUser;
  operationalDate: string;
}

let authTokenMemory: string | null = null;

export function setAuthToken(token: string | null): void {
  authTokenMemory = token;
  if (!token) {
    clearStoredSmtSession();
  }
}

export function getAuthToken(): string | null {
  return authTokenMemory;
}

export function saveStoredSmtSession(
  token: string,
  user: AuthSessionUser,
  operationalDate?: string,
): void {
  if (typeof window === 'undefined' || user.role !== 'SMT' || !token) return;
  try {
    const wibDate = operationalDate || getWibParts(new Date()).date;
    const payload: StoredSmtSession = { token, user, operationalDate: wibDate };
    window.localStorage.setItem(SMT_SESSION_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage errors on restricted mobile browsers
  }
}

export function loadStoredSmtSession(_closingTimeWib = '22:10'): StoredSmtSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SMT_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSmtSession;
    if (
      !parsed ||
      !parsed.token ||
      !parsed.user ||
      parsed.user.role !== 'SMT' ||
      !parsed.user.employeeId
    ) {
      window.localStorage.removeItem(SMT_SESSION_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearStoredSmtSession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(SMT_SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function saveDailySnapshotCache(snapshot: PublicQueueSnapshot): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DAILY_SNAPSHOT_CACHE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadDailySnapshotCache(): PublicQueueSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(DAILY_SNAPSHOT_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PublicQueueSnapshot;
    const wibDate = getWibParts(new Date()).date;
    if (!parsed || !parsed.settings || parsed.settings.operationalDate !== wibDate) {
      window.localStorage.removeItem(DAILY_SNAPSHOT_CACHE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function createOpId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${rand}`;
}

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers ?? {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (authTokenMemory) {
    headers.set('Authorization', `Bearer ${authTokenMemory}`);
  }

  const res = await fetch(url, { ...options, headers });
  const data = (await res.json().catch(() => ({}))) as T & { ok?: boolean; error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request gagal (${res.status})`);
  }
  return data;
}

export interface AuthStatusResponse {
  ok: boolean;
  adminClaimed: boolean;
  hasEnvAdmin: boolean;
  claimedSmtIds: string[];
  waGatewayConfigured?: boolean;
  reminderAccount?: { storeName: string; whatsappNumber: string };
  user: AuthSessionUser;
}

export async function fetchAuthStatus(): Promise<AuthStatusResponse> {
  return apiFetch<AuthStatusResponse>('/api/auth/status');
}

export async function claimAdminPasscode(passcode: string): Promise<{
  ok: boolean;
  token: string;
  user: AuthSessionUser;
}> {
  const res = await apiFetch<{ ok: boolean; token: string; user: AuthSessionUser }>(
    '/api/auth/claim-admin',
    {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    },
  );
  setAuthToken(res.token);
  return res;
}

export async function loginWithRole(params: {
  role: 'ADMIN' | 'SMT' | 'DISPLAY';
  password?: string;
  passcode?: string;
  employeeId?: string;
  latitude?: number;
  longitude?: number;
  accuracyMeters?: number;
}): Promise<{
  ok: boolean;
  token: string;
  user: AuthSessionUser;
  alreadyQueued?: boolean;
  distanceMeters?: number;
  radiusMeters?: number;
  checkInMessage?: string;
  snapshot?: PublicQueueSnapshot;
}> {
  const res = await apiFetch<{
    ok: boolean;
    token: string;
    user: AuthSessionUser;
    alreadyQueued?: boolean;
    distanceMeters?: number;
    radiusMeters?: number;
    checkInMessage?: string;
    snapshot?: PublicQueueSnapshot;
  }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  setAuthToken(res.token);
  return res;
}

export async function apiChangeSmtPassword(params: {
  currentPassword: string;
  newPassword: string;
}): Promise<{ ok: boolean; hasCustomPassword: boolean }> {
  return apiFetch('/api/smt/change-password', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function apiLoginWithGoogleAdmin(googleAccessToken: string): Promise<{
  ok: boolean;
  token: string;
  user: AuthSessionUser;
}> {
  const res = await apiFetch<{ ok: boolean; token: string; user: AuthSessionUser }>(
    '/api/auth/google-admin',
    {
      method: 'POST',
      headers: { 'X-Google-Access-Token': googleAccessToken },
      body: JSON.stringify({ googleAccessToken }),
    },
  );
  setAuthToken(res.token);
  return res;
}

export async function apiSyncAllFromSheet(
  spreadsheetUrl?: string,
  googleAccessToken?: string,
): Promise<{
  ok: boolean;
  source: string;
  spreadsheetId: string;
  sessions: number;
  transactions: number;
  smtSalesCount?: number;
  reminderAccount?: { storeName: string; whatsappNumber: string };
  snapshot: PublicQueueSnapshot;
}> {
  return apiFetch('/api/admin/sync-all-from-sheet', {
    method: 'POST',
    headers: googleAccessToken ? { 'X-Google-Access-Token': googleAccessToken } : undefined,
    body: JSON.stringify({ spreadsheetUrl, googleAccessToken }),
  });
}

export async function fetchSnapshot(forceFresh = false): Promise<PublicQueueSnapshot> {
  const freshParam = forceFresh ? '&fresh=1' : '';
  const res = await apiFetch<{ ok: boolean; snapshot: PublicQueueSnapshot }>(
    `/api/state?t=${Date.now()}${freshParam}`,
    { cache: 'no-store' },
  );
  return res.snapshot;
}

export async function apiStartBuddy(
  employeeId: string,
  opId?: string,
  adminOverride?: boolean,
): Promise<PublicQueueSnapshot> {
  const res = await apiFetch<{ ok: boolean; snapshot: PublicQueueSnapshot }>('/api/buddy/start', {
    method: 'POST',
    body: JSON.stringify({ employeeId, opId: opId ?? createOpId('START'), adminOverride }),
  });
  return res.snapshot;
}

export async function apiCompleteBuddy(params: {
  sessionId: string;
  outcome: 'SUCCESS' | 'NO_TRANSACTION';
  transactionValue?: number;
  fproCount?: number;
  comserValue?: number;
  pendingValue?: number;
  pendingReason?: string;
  opId?: string;
}): Promise<PublicQueueSnapshot> {
  const res = await apiFetch<{ ok: boolean; snapshot: PublicQueueSnapshot }>('/api/buddy/complete', {
    method: 'POST',
    body: JSON.stringify({
      ...params,
      opId: params.opId ?? createOpId('END'),
    }),
  });
  return res.snapshot;
}

export async function apiResendNextReminder(employeeId?: string): Promise<{
  ok: boolean;
  reminder?: {
    reminderId: string;
    status: string;
    waLink: string;
    recipientName: string;
    recipientEmployeeId: string;
  };
  snapshot: PublicQueueSnapshot;
}> {
  return apiFetch('/api/admin/reminder/resend', {
    method: 'POST',
    body: JSON.stringify(employeeId ? { employeeId } : {}),
  });
}

export async function apiTogglePause(employeeId: string, action: 'PAUSE' | 'RESUME'): Promise<PublicQueueSnapshot> {
  const res = await apiFetch<{ ok: boolean; snapshot: PublicQueueSnapshot }>('/api/queue/pause', {
    method: 'POST',
    body: JSON.stringify({ employeeId, action }),
  });
  return res.snapshot;
}

export async function apiGpsCheckIn(params: {
  employeeId: string;
  latitude: number;
  longitude: number;
  accuracyMeters?: number;
}): Promise<{
  ok: boolean;
  alreadyQueued: boolean;
  distanceMeters: number;
  radiusMeters: number;
  message: string;
  snapshot: PublicQueueSnapshot;
}> {
  return apiFetch('/api/queue/check-in', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function apiCancelBuddy(sessionId: string, reason: string): Promise<PublicQueueSnapshot> {
  const res = await apiFetch<{ ok: boolean; snapshot: PublicQueueSnapshot }>('/api/buddy/cancel', {
    method: 'POST',
    body: JSON.stringify({ sessionId, reason }),
  });
  return res.snapshot;
}

export async function apiCorrectTransaction(
  transactionId: string,
  newValue: number,
  reason: string,
): Promise<PublicQueueSnapshot> {
  const res = await apiFetch<{ ok: boolean; snapshot: PublicQueueSnapshot }>('/api/transactions/correct', {
    method: 'POST',
    body: JSON.stringify({ transactionId, newValue, reason }),
  });
  return res.snapshot;
}

export async function apiMoveQueue(
  employeeId: string,
  direction: 'UP' | 'DOWN' | 'TAIL',
): Promise<PublicQueueSnapshot> {
  const res = await apiFetch<{ ok: boolean; snapshot: PublicQueueSnapshot }>('/api/admin/queue/move', {
    method: 'POST',
    body: JSON.stringify({ employeeId, direction }),
  });
  return res.snapshot;
}

export async function apiRegisterSmtToQueue(employeeId: string): Promise<PublicQueueSnapshot> {
  const res = await apiFetch<{ ok: boolean; snapshot: PublicQueueSnapshot }>('/api/admin/queue/register', {
    method: 'POST',
    body: JSON.stringify({ employeeId }),
  });
  return res.snapshot;
}

export async function apiUpsertSmt(
  smt: SmtMasterRecord,
  resetPin?: string,
): Promise<PublicQueueSnapshot> {
  const res = await apiFetch<{ ok: boolean; snapshot: PublicQueueSnapshot }>('/api/admin/smt', {
    method: 'POST',
    body: JSON.stringify({ smt, resetPin }),
  });
  return res.snapshot;
}

export async function apiUpdateSettings(params: {
  closingTimeWib?: string;
  slots?: StandbySlotConfig[];
  storeLatitude?: number;
  storeLongitude?: number;
  checkInRadiusMeters?: number;
}): Promise<PublicQueueSnapshot> {
  const res = await apiFetch<{ ok: boolean; snapshot: PublicQueueSnapshot }>('/api/admin/settings', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  return res.snapshot;
}

export async function apiCloseDaily(): Promise<PublicQueueSnapshot> {
  const res = await apiFetch<{ ok: boolean; snapshot: PublicQueueSnapshot }>('/api/admin/close-daily', {
    method: 'POST',
  });
  return res.snapshot;
}

export async function apiNewOperationalDay(): Promise<PublicQueueSnapshot> {
  const res = await apiFetch<{ ok: boolean; snapshot: PublicQueueSnapshot }>('/api/admin/new-day', {
    method: 'POST',
  });
  return res.snapshot;
}

export type StudioVoiceId =
  | 'gemini-airport'
  | 'id-ID-GadisNeural'
  | 'id-ID-ArdiNeural';

export async function apiSynthesizeVoiceOver(
  text: string,
  voice: StudioVoiceId = 'gemini-airport',
): Promise<{
  ok: boolean;
  audioBuffer: ArrayBuffer;
  mimeType: string;
  voiceUsed: string;
  providerUsed: string;
  fallbackUsed?: string;
  geminiRemaining?: number;
  cached: boolean;
}> {
  const resp = await fetch('/api/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, voice }),
    cache: 'no-store',
  });
  if (!resp.ok) {
    const errPayload = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errPayload.error || `Gagal memuat audio TTS (${resp.status}).`);
  }
  const audioBuffer = await resp.arrayBuffer();
  const remHeader = resp.headers.get('X-TTS-Gemini-Remaining');
  return {
    ok: true,
    audioBuffer,
    mimeType: resp.headers.get('Content-Type') || 'audio/mpeg',
    voiceUsed: resp.headers.get('X-TTS-Voice') || voice,
    providerUsed: resp.headers.get('X-TTS-Provider') || 'edge-tts',
    fallbackUsed: resp.headers.get('X-TTS-Fallback') || undefined,
    geminiRemaining: remHeader !== null && remHeader !== '' ? Number(remHeader) : undefined,
    cached: resp.headers.get('X-TTS-Cache') === 'HIT',
  };
}

export async function apiGetSheetsInfo(): Promise<{
  ok: boolean;
  spreadsheetId: string;
  spreadsheetUrl: string;
  persistenceMode: string;
}> {
  return apiFetch('/api/admin/sheets-info');
}

export async function apiSyncSmtFromSheet(
  spreadsheetUrl?: string,
  googleAccessToken?: string,
): Promise<{
  ok: boolean;
  source: string;
  spreadsheetId: string;
  count: number;
  snapshot: PublicQueueSnapshot;
}> {
  return apiFetch('/api/admin/sync-smt-from-sheet', {
    method: 'POST',
    headers: googleAccessToken ? { 'X-Google-Access-Token': googleAccessToken } : undefined,
    body: JSON.stringify({ spreadsheetUrl, googleAccessToken }),
  });
}

export async function apiPushSnapshotToSheet(
  spreadsheetUrl: string,
  googleAccessToken: string,
): Promise<{
  ok: boolean;
  spreadsheetId: string;
  updatedTabs: string[];
  syncedAt: string;
}> {
  return apiFetch('/api/admin/push-snapshot-to-sheet', {
    method: 'POST',
    headers: { 'X-Google-Access-Token': googleAccessToken },
    body: JSON.stringify({ spreadsheetUrl }),
  });
}

export async function apiDownloadXlsxTemplate(): Promise<void> {
  const headers = new Headers();
  if (authTokenMemory) headers.set('Authorization', `Bearer ${authTokenMemory}`);
  const res = await fetch('/api/admin/download-xlsx', { headers });
  if (!res.ok) throw new Error(`Gagal mengunduh file spreadsheet (${res.status})`);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'BUDDY_QUEUE_Informa_Cilegon.xlsx';
  a.click();
  URL.revokeObjectURL(url);
}

export async function apiFetchGasCode(): Promise<string> {
  const headers = new Headers();
  if (authTokenMemory) headers.set('Authorization', `Bearer ${authTokenMemory}`);
  const res = await fetch('/api/admin/download-gas-code', { headers });
  if (!res.ok) throw new Error(`Gagal mengambil file Code.gs (${res.status})`);
  return res.text();
}

export async function apiTestGasSync(gasUrl: string, secret?: string): Promise<{ ok: boolean; syncedAt?: string }> {
  return apiFetch<{ ok: boolean; syncedAt?: string }>('/api/admin/test-gas', {
    method: 'POST',
    body: JSON.stringify({ gasUrl, secret }),
  });
}

export interface AlishaChatMessage {
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
}

export async function apiAskAlisha(params: {
  question: string;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
}): Promise<{ ok: boolean; reply: string; model: string; contextDate: string }> {
  return apiFetch<{ ok: boolean; reply: string; model: string; contextDate: string }>(
    '/api/alisha/chat',
    {
      method: 'POST',
      body: JSON.stringify(params),
    },
  );
}

