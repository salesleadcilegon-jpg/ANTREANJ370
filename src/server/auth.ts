import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AuthSessionUser, UserRole } from '../types/buddyQueue';

const EPHEMERAL_SIGNING_SECRET = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  const configured =
    process.env.SESSION_SECRET?.trim() ||
    process.env.GAS_SHARED_SECRET?.trim() ||
    process.env.ADMIN_PASSCODE?.trim();
  if (configured) return configured;
  const seed = process.env.GAS_WEBAPP_URL?.trim() || process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim();
  if (seed) {
    return crypto.createHash('sha256').update(`buddy-queue::${seed}`).digest('hex');
  }
  return EPHEMERAL_SIGNING_SECRET;
}

export function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasscodeHash(passcode: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(passcode, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function verifyEnvAdminPasscode(passcode: string): boolean {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (!envPass) return false;
  const a = Buffer.from(passcode);
  const b = Buffer.from(envPass);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export interface SignedTokenPayload extends AuthSessionUser {
  iat: number;
  exp: number;
}

export function signAuthToken(user: AuthSessionUser): string {
  const now = Math.floor(Date.now() / 1000);
  const ttlSeconds = user.role === 'SMT' ? 60 * 60 * 24 * 30 : 60 * 60 * 16; // 30 days for SMT 1x login, 16h for Admin/Display
  const payload: SignedTokenPayload = {
    ...user,
    iat: now,
    exp: now + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyAuthToken(token: string): SignedTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SignedTokenPayload;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export interface AuthenticatedRequest extends IncomingMessage {
  body?: unknown;
  authUser?: SignedTokenPayload;
}

export function extractBearerUser(req: IncomingMessage): SignedTokenPayload | null {
  const rawHeader = req.headers.authorization;
  const authHeader = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return verifyAuthToken(token);
}

export function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  const json = JSON.stringify(payload);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(json);
}

export function authenticateRoles(
  req: AuthenticatedRequest,
  res: ServerResponse,
  ...allowedRoles: UserRole[]
): SignedTokenPayload | null {
  const user = extractBearerUser(req);
  if (!user) {
    sendJson(res, 401, {
      ok: false,
      code: 'UNAUTHORIZED',
      error: 'Silakan login terlebih dahulu untuk melakukan aksi ini.',
    });
    return null;
  }
  if (!allowedRoles.includes(user.role)) {
    sendJson(res, 403, {
      ok: false,
      code: 'FORBIDDEN',
      error: `Akses ditolak untuk peran ${user.role}.`,
    });
    return null;
  }
  req.authUser = user;
  return user;
}
