import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  cancelBuddySession,
  completeBuddySession,
  correctTransactionRecord,
  createInitialDatabase,
  evaluateClosingAndRollover,
  getActiveSessions,
  getWaitingQueue,
  moveQueueEntry,
  registerSmtToQueue,
  selectNextAvailableSlot,
  startBuddySession,
  togglePauseSmt,
} from '../shared/queueLogic';
import type { PublicQueueSnapshot, SmtMasterRecord, StandbySlotConfig } from '../types/buddyQueue';
import {
  evaluateStoreGeofence,
  sanitizeRadiusMeters,
  sanitizeStoreCoordinates,
} from '../utils/geofence';
import { normalizePhotoUrl } from '../utils/photoUrl';
import {
  formatNextQueueReminderMessage,
  formatOtpMessage,
  maskWhatsappNumber,
  normalizeWhatsappNumber,
} from '../utils/whatsapp';
import { getWibParts, isPastClosingWib } from '../utils/wibTime';
import {
  authenticateRoles,
  extractBearerUser,
  hashPasscode,
  sendJson,
  signAuthToken,
  verifyEnvAdminPasscode,
  verifyPasscodeHash,
  type AuthenticatedRequest,
} from './auth';
import {
  filterOrphanedDummyQueue,
  getConfiguredSpreadsheetId,
  getPersistenceMode,
  hydrateDatabaseFromGoogleSheet,
  mergeRemoteAndLocalDb,
  mergeSmtMasterPreserveWhatsapp,
  mutateEnvelope,
  pullSmtMasterFromGoogleSheet,
  pushSnapshotWithOAuthToken,
  readEnvelope,
  saveSmtWhatsappToGas,
} from './sheetsAdapter';
import { attachRealtimeClient, broadcastSnapshotUpdate } from './realtimeHub';
import { synthesizeVoiceStudioAnnouncement } from './ttsStudio';
import { dispatchWhatsAppReminder, isWhatsAppGatewayConfigured } from './whatsappService';
import { generateBuddyQueueXlsx } from './xlsxGenerator';

const MAX_BODY_BYTES = 1024 * 1024;

async function readJsonBody(req: AuthenticatedRequest): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string') {
    try {
      const parsed = JSON.parse(req.body);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  if (Buffer.isBuffer(req.body)) {
    try {
      const parsed = JSON.parse(req.body.toString('utf8'));
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }

  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('Ukuran body request melebihi batas 1MB.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        resolve(parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', (err) => reject(err));
  });
}

async function resolveGasCodeText(): Promise<string | null> {
  const candidates = [path.resolve(process.cwd(), 'gas', 'Code.gs')];
  try {
    const currentDir = path.dirname(fileURLToPath(import.meta.url));
    candidates.push(path.resolve(currentDir, '../../gas/Code.gs'));
    candidates.push(path.resolve(currentDir, '../gas/Code.gs'));
  } catch {
    // Ignore when import.meta.url isn't file-based
  }

  for (const candidate of candidates) {
    try {
      return await fs.readFile(candidate, 'utf8');
    } catch {
      // Try next candidate
    }
  }
  return null;
}

export function buildPublicSnapshot(
  db: ReturnType<typeof createInitialDatabase>,
  includeAudit: boolean,
): PublicQueueSnapshot {
  const now = new Date();
  const wib = getWibParts(now);
  const opDate = db.settings.operationalDate;

  const waitingQueue = getWaitingQueue(db);
  const pausedQueue = db.dailyQueue
    .filter((q) => q.date === opDate && q.queueStatus === 'PAUSED')
    .sort((a, b) => a.queueNumber - b.queueNumber);
  const frozenQueue = db.dailyQueue
    .filter((q) => q.date === opDate && q.queueStatus === 'FROZEN')
    .sort((a, b) => a.queueNumber - b.queueNumber);
  const activeSessions = getActiveSessions(db, opDate);
  const todaySessions = db.buddySessions.filter((s) => s.date === opDate);
  const todayTransactions = db.transactions.filter((t) => t.date === opDate);

  const reminderLogs = (db.reminderLogs ?? []).slice(0, 40);
  return {
    settings: db.settings,
    smtMaster: db.smtMaster,
    reminderAccount: db.reminderAccount,
    reminderLogs,
    smtSalesMtd: db.smtSalesMtd ?? [],
    waGatewayConfigured: isWhatsAppGatewayConfigured(),
    waitingQueue,
    pausedQueue,
    frozenQueue,
    activeSessions,
    todaySessions,
    todayTransactions,
    allTransactions: db.transactions,
    allSessions: db.buddySessions,
    dailyReports: db.dailyReports,
    auditLog: includeAudit ? db.auditLog : [],
    latestAnnouncement: db.announcements[0] ?? null,
    latestReminder: reminderLogs[0] ?? null,
    serverTimeWib: wib.time,
    serverDateWib: wib.date,
    isClosingTimePassed: isPastClosingWib(now, db.settings.closingTimeWib),
    stateVersion: db.stateVersion,
    persistenceMode: getPersistenceMode(),
  };
}

export type ApiRequestHandler = (req: IncomingMessage, res: ServerResponse) => Promise<void>;

export function createApiHandler(): ApiRequestHandler {
  return async (rawReq: IncomingMessage, res: ServerResponse): Promise<void> => {
    const req = rawReq as AuthenticatedRequest;
    try {
      const method = (req.method || 'GET').toUpperCase();
      const rawUrl = req.url || '/';
      const parsedUrl = new URL(rawUrl, 'http://localhost');
      const pathname = parsedUrl.pathname.replace(/\/+$/, '') || '/';

      if (method === 'OPTIONS') {
        res.statusCode = 204;
        res.end();
        return;
      }

      if (method === 'GET' && pathname === '/api/health') {
        const wib = getWibParts(new Date());
        sendJson(res, 200, {
          ok: true,
          store: 'Informa Cilegon Center Mall',
          timezone: 'Asia/Jakarta',
          serverTimeWib: wib.isoWib,
          persistenceMode: getPersistenceMode(),
          spreadsheetId: getConfiguredSpreadsheetId(),
        });
        return;
      }

      // Natural Voice Studio TTS (Gemini Bandara Halus 10x/day auto-fallback to Edge Gadis + Edge Ardi/Gadis unlimited)
      if (method === 'POST' && pathname === '/api/tts') {
        const body = await readJsonBody(req);
        const text = typeof body.text === 'string' ? body.text : '';
        const voice =
          typeof body.voice === 'string' && body.voice.trim()
            ? body.voice.trim()
            : 'gemini-airport';
        const result = await synthesizeVoiceStudioAnnouncement({ text, voice });
        if (!result.ok) {
          sendJson(res, result.status, { ok: false, error: result.error });
          return;
        }
        res.statusCode = 200;
        res.setHeader('Content-Type', result.mimeType);
        res.setHeader('Content-Length', String(result.audioBuffer.length));
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-TTS-Provider', result.provider);
        res.setHeader('X-TTS-Voice', result.voiceUsed);
        res.setHeader('X-TTS-Cache', result.cached ? 'HIT' : 'MISS');
        if (result.fallbackUsed) {
          res.setHeader('X-TTS-Fallback', result.fallbackUsed);
        }
        if (typeof result.geminiRemaining === 'number') {
          res.setHeader('X-TTS-Gemini-Remaining', String(result.geminiRemaining));
        }
        res.end(result.audioBuffer);
        return;
      }

      // Realtime SSE stream so PC speaker reacts immediately when any SMT phone clicks Buddy
      if (method === 'GET' && pathname === '/api/stream') {
        const env = await readEnvelope({ refreshRemoteIfStale: true });
        const detach = attachRealtimeClient(res, buildPublicSnapshot(env.db, false));
        req.on('close', detach);
        req.on('error', detach);
        return;
      }

      // Auth status
      if (method === 'GET' && pathname === '/api/auth/status') {
        const env = await readEnvelope();
        const user = extractBearerUser(req);
        const hasEnvAdmin = Boolean(process.env.ADMIN_PASSCODE?.trim());
        const adminClaimed = hasEnvAdmin || Boolean(env.credentials.adminPasscodeHash);
        sendJson(res, 200, {
          ok: true,
          adminClaimed,
          hasEnvAdmin,
          claimedSmtIds: Object.keys(env.credentials.smtPinHashes),
          waGatewayConfigured: isWhatsAppGatewayConfigured(),
          reminderAccount: env.db.reminderAccount,
          user: user
            ? { role: user.role, displayName: user.displayName, employeeId: user.employeeId }
            : { role: 'DISPLAY', displayName: 'Public 3D Display' },
        });
        return;
      }

      // Request auto-generated 6-digit OTP sent to SMT WhatsApp (SMT_MASTER column G)
      if (method === 'POST' && pathname === '/api/auth/request-otp') {
        const body = await readJsonBody(req);
        const employeeId = typeof body.employeeId === 'string' ? body.employeeId.trim().toUpperCase() : '';
        const latitude = Number(body.latitude);
        const longitude = Number(body.longitude);
        const accuracyMeters =
          body.accuracyMeters !== undefined && Number.isFinite(Number(body.accuracyMeters))
            ? Math.round(Number(body.accuracyMeters))
            : undefined;

        const env = await readEnvelope();
        const smt = env.db.smtMaster.find(
          (s) => s.employeeId === employeeId && s.activeStatus === 'ACTIVE',
        );
        if (!smt) {
          sendJson(res, 404, { ok: false, error: 'Akun SMT aktif tidak ditemukan di SMT_MASTER.' });
          return;
        }

        const geo = evaluateStoreGeofence(
          latitude,
          longitude,
          env.db.settings.storeLatitude,
          env.db.settings.storeLongitude,
          env.db.settings.checkInRadiusMeters,
        );
        if (!geo.validCoordinates) {
          sendJson(res, 400, {
            ok: false,
            code: 'GPS_REQUIRED',
            error: `Ambil lokasi GPS terlebih dahulu di area ${env.db.settings.storeName} sebelum meminta kode OTP.`,
          });
          return;
        }
        if (!geo.withinRadius) {
          sendJson(res, 403, {
            ok: false,
            code: 'OUT_OF_RANGE',
            distanceMeters: geo.distanceMeters,
            radiusMeters: geo.radiusMeters,
            error: `Lokasi di luar radius: Anda berjarak ${geo.distanceMeters} m dari ${env.db.settings.storeName} (maks ${geo.radiusMeters} m).`,
          });
          return;
        }

        const rawInputWa =
          typeof body.whatsappNumber === 'string' ? body.whatsappNumber.trim() : '';
        const normalizedInputWa = normalizeWhatsappNumber(rawInputWa);
        const existingWa = normalizeWhatsappNumber(smt.whatsappNumber);
        const targetWa = normalizedInputWa || existingWa;
        if (!targetWa) {
          sendJson(res, 400, {
            ok: false,
            code: 'MISSING_WHATSAPP',
            error: `Nomor WhatsApp untuk ${smt.smtName} belum diisi. Ketik nomor WhatsApp aktif Anda di kolom di atas agar otomatis tersimpan ke SMT_MASTER kolom G.`,
          });
          return;
        }
        const shouldSaveWa = Boolean(normalizedInputWa && normalizedInputWa !== existingWa);
        let waSavedToSheet: boolean | undefined;
        if (shouldSaveWa) {
          waSavedToSheet = await saveSmtWhatsappToGas(smt.employeeId, targetWa);
        }

        const otpCode = String(crypto.randomInt(100000, 1000000));
        const expiresInSeconds = 300;
        const message = formatOtpMessage({
          storeName: env.db.settings.storeName,
          smtName: smt.smtName,
          employeeId: smt.employeeId,
          otpCode,
          expiresMinutes: 5,
        });

        const gatewayConfigured = isWhatsAppGatewayConfigured();
        const waLog = await dispatchWhatsAppReminder({
          type: 'OTP_LOGIN',
          sender: env.db.reminderAccount,
          recipientEmployeeId: smt.employeeId,
          recipientName: smt.smtName,
          recipientWhatsapp: targetWa,
          message,
        });

        await mutateEnvelope(async (curr) => {
          if (shouldSaveWa) {
            const targetProfile = curr.db.smtMaster.find((s) => s.employeeId === smt.employeeId);
            if (targetProfile) {
              targetProfile.whatsappNumber = targetWa;
              curr.db.auditLog.unshift({
                id: `AUD-${Date.now()}`,
                timestamp: getWibParts(new Date()).isoWib,
                user: smt.smtName,
                action: 'UPDATE_SMT_WHATSAPP_COL_G',
                previousValue: existingWa ? maskWhatsappNumber(existingWa) : 'EMPTY',
                newValue: maskWhatsappNumber(targetWa),
              });
            }
          }
          if (!curr.credentials.smtOtpChallenges) {
            curr.credentials.smtOtpChallenges = {};
          }
          curr.credentials.smtOtpChallenges[smt.employeeId] = {
            codeHash: hashPasscode(otpCode),
            expiresAtMs: Date.now() + expiresInSeconds * 1000,
            latitude,
            longitude,
            accuracyMeters,
          };
          if (!Array.isArray(curr.db.reminderLogs)) curr.db.reminderLogs = [];
          curr.db.reminderLogs.unshift(waLog);
          if (curr.db.reminderLogs.length > 100) curr.db.reminderLogs.length = 100;
          curr.db.stateVersion += 1;
          return { envelope: curr, changed: true, result: true };
        });

        sendJson(res, 200, {
          ok: true,
          maskedPhone: maskWhatsappNumber(targetWa),
          savedWhatsapp: shouldSaveWa,
          waSavedToSheet,
          deliveryStatus: waLog.status,
          deliveryMode: gatewayConfigured ? 'AUTO_GATEWAY' : 'MANUAL_WA_LINK',
          provider: waLog.provider,
          waLink: waLog.waLink,
          expiresInSeconds,
          message:
            waLog.status === 'SENT'
              ? `Kode OTP 6 digit telah dikirim otomatis ke WhatsApp ${maskWhatsappNumber(targetWa)}.`
              : waLog.status === 'PENDING_MANUAL'
                ? `Gateway WA otomatis belum disetel (Mode Uji). Gunakan kode di bawah atau klik kirim via WhatsApp ke ${maskWhatsappNumber(targetWa)}.`
                : `Pengiriman otomatis gagal (${waLog.error || 'cek gateway'}). Gunakan tautan wa.me manual.`,
          previewOtp: gatewayConfigured ? undefined : otpCode,
        });
        return;
      }

      // First-run Admin claim
      if (method === 'POST' && pathname === '/api/auth/claim-admin') {
        const body = await readJsonBody(req);
        const passcode = typeof body.passcode === 'string' ? body.passcode.trim() : '';
        if (passcode.length < 4) {
          sendJson(res, 400, { ok: false, error: 'Passcode Admin minimal 4 karakter.' });
          return;
        }
        if (process.env.ADMIN_PASSCODE?.trim()) {
          sendJson(res, 403, {
            ok: false,
            error: 'Admin passcode sudah dikonfigurasi di server environment.',
          });
          return;
        }

        type ClaimAdminResult =
          | { ok: false; error: string }
          | { ok: true; token: string; user: { role: 'ADMIN'; displayName: string } };

        const result = await mutateEnvelope<ClaimAdminResult>(async (env) => {
          if (env.credentials.adminPasscodeHash) {
            return {
              envelope: env,
              changed: false,
              result: { ok: false, error: 'Admin passcode sudah diklaim sebelumnya.' },
            };
          }
          env.credentials.adminPasscodeHash = hashPasscode(passcode);
          const token = signAuthToken({ role: 'ADMIN', displayName: 'Store Supervisor / Admin' });
          return {
            envelope: env,
            changed: true,
            result: {
              ok: true,
              token,
              user: { role: 'ADMIN', displayName: 'Store Supervisor / Admin' },
            },
          };
        });

        sendJson(res, result.ok ? 200 : 409, result);
        return;
      }

      // Login
      if (method === 'POST' && pathname === '/api/auth/login') {
        const body = await readJsonBody(req);
        const role = body.role;
        const passcode = typeof body.passcode === 'string' ? body.passcode.trim() : '';
        const employeeId = typeof body.employeeId === 'string' ? body.employeeId.trim() : '';

        if (role === 'DISPLAY') {
          const token = signAuthToken({ role: 'DISPLAY', displayName: 'Public 3D Display' });
          sendJson(res, 200, {
            ok: true,
            token,
            user: { role: 'DISPLAY', displayName: 'Public 3D Display' },
          });
          return;
        }

        const env = await readEnvelope();

        if (role === 'ADMIN') {
          const hasEnv = Boolean(process.env.ADMIN_PASSCODE?.trim());
          const valid = hasEnv
            ? verifyEnvAdminPasscode(passcode)
            : Boolean(
                env.credentials.adminPasscodeHash &&
                  verifyPasscodeHash(passcode, env.credentials.adminPasscodeHash),
              );

          if (!valid) {
            sendJson(res, 401, { ok: false, error: 'Passcode Admin tidak valid.' });
            return;
          }

          const token = signAuthToken({ role: 'ADMIN', displayName: 'Store Supervisor / Admin' });
          sendJson(res, 200, {
            ok: true,
            token,
            user: { role: 'ADMIN', displayName: 'Store Supervisor / Admin' },
          });
          return;
        }

        if (role === 'SMT') {
          const normalizedEmpId = employeeId.toUpperCase();
          const smt = env.db.smtMaster.find(
            (s) => s.employeeId === normalizedEmpId && s.activeStatus === 'ACTIVE',
          );
          if (!smt) {
            sendJson(res, 404, { ok: false, error: 'SMT tidak ditemukan atau tidak aktif.' });
            return;
          }

          const authMode = body.authMode === 'OTP' ? 'OTP' : 'PASSWORD';
          const rawPassword =
            typeof body.password === 'string'
              ? body.password.trim()
              : typeof passcode === 'string'
                ? passcode.trim()
                : '';
          const otpCode = (typeof body.otpCode === 'string' ? body.otpCode.trim() : '').replace(
            /\s+/g,
            '',
          );
          const usingOtp = authMode === 'OTP' || Boolean(otpCode);

          if (usingOtp) {
            if (!/^\d{6}$/.test(otpCode)) {
              sendJson(res, 400, {
                ok: false,
                code: 'OTP_REQUIRED',
                error: 'Masukkan kode OTP 6 digit yang dikirim ke WhatsApp Anda.',
              });
              return;
            }
          } else if (!rawPassword) {
            sendJson(res, 400, {
              ok: false,
              code: 'PASSWORD_REQUIRED',
              error: `Masukkan password Anda (password awal sesuai Employee ID: ${smt.employeeId}).`,
            });
            return;
          }

          // Fair Queue Rule: GPS coordinates at Informa Cilegon Center Mall are verified
          // right during SMT login so login + attendance + queue registration happen atomically.
          const latitude = Number(body.latitude);
          const longitude = Number(body.longitude);
          const accuracyMeters =
            body.accuracyMeters !== undefined && Number.isFinite(Number(body.accuracyMeters))
              ? Math.round(Number(body.accuracyMeters))
              : undefined;

          const geo = evaluateStoreGeofence(
            latitude,
            longitude,
            env.db.settings.storeLatitude,
            env.db.settings.storeLongitude,
            env.db.settings.checkInRadiusMeters,
          );

          if (!geo.validCoordinates) {
            sendJson(res, 400, {
              ok: false,
              code: 'GPS_REQUIRED',
              error: `Absensi GPS wajib aktif saat login SMT di area ${env.db.settings.storeName}. Klik "Ambil Lokasi GPS" lalu coba masuk lagi.`,
            });
            return;
          }

          if (!geo.withinRadius) {
            sendJson(res, 403, {
              ok: false,
              code: 'OUT_OF_RANGE',
              distanceMeters: geo.distanceMeters,
              radiusMeters: geo.radiusMeters,
              error: `Login & absensi ditolak: jarak Anda ${geo.distanceMeters} m dari ${env.db.settings.storeName} (batas radius ${geo.radiusMeters} m).`,
            });
            return;
          }

          const safeTextEqual = (a: string, b: string): boolean => {
            const ab = Buffer.from(a);
            const bb = Buffer.from(b);
            if (ab.length !== bb.length) return false;
            return crypto.timingSafeEqual(ab, bb);
          };

          type SmtLoginResult =
            | { ok: false; status: number; error: string }
            | {
                ok: true;
                alreadyQueued: boolean;
                distanceMeters: number;
                radiusMeters: number;
                checkInMessage: string;
                db: typeof env.db;
              };

          const loginOut = await mutateEnvelope<SmtLoginResult>(async (curr) => {
            if (usingOtp) {
              const challenge = curr.credentials.smtOtpChallenges?.[smt.employeeId];
              if (!challenge) {
                return {
                  envelope: curr,
                  changed: false,
                  result: {
                    ok: false,
                    status: 401,
                    error: 'Belum ada kode OTP aktif. Klik "Kirim Kode OTP WhatsApp" terlebih dahulu.',
                  },
                };
              }
              if (Date.now() > challenge.expiresAtMs) {
                delete curr.credentials.smtOtpChallenges![smt.employeeId];
                return {
                  envelope: curr,
                  changed: true,
                  result: {
                    ok: false,
                    status: 401,
                    error: 'Kode OTP sudah kedaluwarsa (lebih dari 5 menit). Minta kode OTP baru.',
                  },
                };
              }
              if (!verifyPasscodeHash(otpCode, challenge.codeHash)) {
                return {
                  envelope: curr,
                  changed: false,
                  result: {
                    ok: false,
                    status: 401,
                    error: 'Kode OTP 6 digit tidak sesuai. Periksa kembali pesan WhatsApp Anda.',
                  },
                };
              }
              // Clear OTP challenge once verified
              delete curr.credentials.smtOtpChallenges![smt.employeeId];
            } else {
              const storedHash = curr.credentials.smtPinHashes?.[smt.employeeId];
              const passwordValid = storedHash
                ? verifyPasscodeHash(rawPassword, storedHash)
                : safeTextEqual(rawPassword.toUpperCase(), smt.employeeId.toUpperCase());
              if (!passwordValid) {
                return {
                  envelope: curr,
                  changed: false,
                  result: {
                    ok: false,
                    status: 401,
                    error: storedHash
                      ? 'Password tidak sesuai. Periksa kembali password yang sudah Anda ubah.'
                      : `Password awal tidak sesuai. Gunakan Employee ID Anda (${smt.employeeId}).`,
                  },
                };
              }
            }

            const wib = getWibParts(new Date());
            const opDate = curr.db.settings.operationalDate;
            const existingQueue = curr.db.dailyQueue.find(
              (q) =>
                q.date === opDate &&
                q.employeeId === smt.employeeId &&
                q.queueStatus !== 'OFFLINE',
            );

            const accNote = accuracyMeters !== undefined ? `±${accuracyMeters}m` : 'n/a';
            const coordText = `${latitude.toFixed(6)},${longitude.toFixed(6)} (${geo.distanceMeters}m/${geo.radiusMeters}m, acc=${accNote})`;

            if (existingQueue) {
              curr.db.auditLog.unshift({
                id: `AUD-${Date.now()}-LGN`,
                timestamp: wib.isoWib,
                user: smt.employeeId,
                action: 'GPS_LOGIN_CHECKIN_VERIFIED',
                previousValue: `Status=${existingQueue.queueStatus}`,
                newValue: `${smt.employeeId} login & terverifikasi di lokasi ${coordText}`,
              });
              curr.db.stateVersion += 1;
              return {
                envelope: curr,
                changed: true,
                result: {
                  ok: true,
                  alreadyQueued: true,
                  distanceMeters: geo.distanceMeters,
                  radiusMeters: geo.radiusMeters,
                  checkInMessage: `Login berhasil (${geo.distanceMeters} m dari toko). Anda sudah terdaftar di antrian (${existingQueue.queueStatus}).`,
                  db: curr.db,
                },
              };
            }

            const mutation = registerSmtToQueue(curr.db, {
              employeeId: smt.employeeId,
              actor: `GPS_LOGIN:${smt.employeeId}`,
            });

            if (!mutation.ok || !mutation.data) {
              return {
                envelope: curr,
                changed: true,
                result: {
                  ok: true,
                  alreadyQueued: false,
                  distanceMeters: geo.distanceMeters,
                  radiusMeters: geo.radiusMeters,
                  checkInMessage: `Login berhasil (${geo.distanceMeters} m dari toko). ${mutation.error || 'Antrian belum dapat ditambahkan.'}`,
                  db: curr.db,
                },
              };
            }

            mutation.db.auditLog.unshift({
              id: `AUD-${Date.now()}-LGN`,
              timestamp: wib.isoWib,
              user: smt.employeeId,
              action: 'GPS_LOGIN_CHECKIN_REGISTERED',
              previousValue: 'UNREGISTERED',
              newValue: `${smt.employeeId}#${mutation.data.queueNumber} @ ${coordText}`,
            });
            curr.db = mutation.db;

            return {
              envelope: curr,
              changed: true,
              result: {
                ok: true,
                alreadyQueued: false,
                distanceMeters: geo.distanceMeters,
                radiusMeters: geo.radiusMeters,
                checkInMessage: `Login & absen GPS berhasil (${geo.distanceMeters} m). Anda otomatis masuk antrian #${mutation.data.queueNumber}.`,
                db: curr.db,
              },
            };
          });

          if (!loginOut.ok) {
            sendJson(res, loginOut.status, { ok: false, error: loginOut.error });
            return;
          }

          const token = signAuthToken({
            role: 'SMT',
            displayName: smt.smtName,
            employeeId: smt.employeeId,
          });
          const publicSnap = buildPublicSnapshot(loginOut.db, false);
          broadcastSnapshotUpdate(publicSnap);
          sendJson(res, 200, {
            ok: true,
            token,
            user: { role: 'SMT', displayName: smt.smtName, employeeId: smt.employeeId },
            alreadyQueued: loginOut.alreadyQueued,
            distanceMeters: loginOut.distanceMeters,
            radiusMeters: loginOut.radiusMeters,
            checkInMessage: loginOut.checkInMessage,
            snapshot: publicSnap,
          });
          return;
        }

        sendJson(res, 400, { ok: false, error: 'Role login tidak valid.' });
        return;
      }

      // Authenticated SMT: change own password (default initial password = Employee_ID)
      if (method === 'POST' && pathname === '/api/smt/change-password') {
        const authUser = authenticateRoles(req, res, 'SMT');
        if (!authUser || !authUser.employeeId) return;

        const body = await readJsonBody(req);
        const currentPassword =
          typeof body.currentPassword === 'string' ? body.currentPassword.trim() : '';
        const newPassword = typeof body.newPassword === 'string' ? body.newPassword.trim() : '';

        if (newPassword.length < 4 || newPassword.length > 64) {
          sendJson(res, 400, {
            ok: false,
            error: 'Password baru harus terdiri dari 4 hingga 64 karakter.',
          });
          return;
        }
        if (!currentPassword) {
          sendJson(res, 400, {
            ok: false,
            error: 'Password saat ini wajib diisi (gunakan Employee ID jika belum pernah diubah).',
          });
          return;
        }

        const empId = authUser.employeeId.toUpperCase();
        const safeTextEqual = (a: string, b: string): boolean => {
          const ab = Buffer.from(a);
          const bb = Buffer.from(b);
          if (ab.length !== bb.length) return false;
          return crypto.timingSafeEqual(ab, bb);
        };

        type ChangePwResult =
          | { ok: false; status: number; error: string }
          | { ok: true; hasCustomPassword: true };

        const result = await mutateEnvelope<ChangePwResult>(async (curr) => {
          const storedHash = curr.credentials.smtPinHashes?.[empId];
          const validCurrent = storedHash
            ? verifyPasscodeHash(currentPassword, storedHash)
            : safeTextEqual(currentPassword.toUpperCase(), empId);
          if (!validCurrent) {
            return {
              envelope: curr,
              changed: false,
              result: {
                ok: false,
                status: 401,
                error: storedHash
                  ? 'Password saat ini tidak sesuai.'
                  : `Password awal tidak sesuai. Gunakan Employee ID Anda (${empId}).`,
              },
            };
          }
          if (!curr.credentials.smtPinHashes) curr.credentials.smtPinHashes = {};
          curr.credentials.smtPinHashes[empId] = hashPasscode(newPassword);
          curr.db.auditLog.unshift({
            id: `AUD-${Date.now()}-PW`,
            timestamp: getWibParts(new Date()).isoWib,
            user: empId,
            action: 'SMT_PASSWORD_CHANGED',
            previousValue: storedHash ? 'CUSTOM_PASSWORD' : 'DEFAULT_EMPLOYEE_ID',
            newValue: 'CUSTOM_PASSWORD_UPDATED',
          });
          curr.db.stateVersion += 1;
          return {
            envelope: curr,
            changed: true,
            result: { ok: true, hasCustomPassword: true },
          };
        });

        sendJson(res, result.ok ? 200 : result.status, result);
        return;
      }

      // Google OAuth verified Admin login (checks Google tokeninfo + spreadsheet edit permission / allowlist)
      if (method === 'POST' && pathname === '/api/auth/google-admin') {
        const body = await readJsonBody(req);
        const tokenFromHeader = req.headers['x-google-access-token'];
        const googleAccessToken = (
          typeof tokenFromHeader === 'string'
            ? tokenFromHeader
            : typeof body.googleAccessToken === 'string'
              ? body.googleAccessToken
              : ''
        ).trim();

        if (!googleAccessToken) {
          sendJson(res, 400, { ok: false, error: 'Token akses Google wajib disertakan.' });
          return;
        }

        try {
          const infoRes = await fetch(
            `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(googleAccessToken)}`,
          );
          const info = (await infoRes.json().catch(() => ({}))) as {
            email?: string;
            email_verified?: string;
            error_description?: string;
          };
          if (!infoRes.ok || !info.email || info.email_verified !== 'true') {
            sendJson(res, 401, {
              ok: false,
              error: info.error_description || 'Token Google tidak valid atau email belum terverifikasi.',
            });
            return;
          }

          const verifiedEmail = info.email.toLowerCase();
          const allowlistRaw = process.env.ADMIN_GOOGLE_EMAILS?.trim();
          const allowlist = allowlistRaw
            ? allowlistRaw.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean)
            : [];

          let authorized = allowlist.includes(verifiedEmail);
          if (!authorized) {
            // Confirm user holds edit permission on the configured store spreadsheet via Google Drive API
            const spreadsheetId = getConfiguredSpreadsheetId();
            const driveRes = await fetch(
              `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(spreadsheetId)}?fields=capabilities(canEdit)`,
              { headers: { Authorization: `Bearer ${googleAccessToken}` } },
            );
            if (driveRes.ok) {
              const driveMeta = (await driveRes.json().catch(() => ({}))) as {
                capabilities?: { canEdit?: boolean };
              };
              authorized = Boolean(driveMeta.capabilities?.canEdit);
            }
          }

          if (!authorized) {
            sendJson(res, 403, {
              ok: false,
              error: `Akun ${info.email} tidak memiliki izin editor pada Spreadsheet toko ini.`,
            });
            return;
          }

          const displayName = `Admin (${info.email})`;
          const token = signAuthToken({ role: 'ADMIN', displayName });
          sendJson(res, 200, {
            ok: true,
            token,
            user: { role: 'ADMIN', displayName },
          });
        } catch (err) {
          sendJson(res, 502, {
            ok: false,
            error: err instanceof Error ? err.message : 'Gagal memverifikasi akun Google.',
          });
        }
        return;
      }

      // Public state (always fresh, syncs cross-instance on serverless when external storage active)
      if (method === 'GET' && pathname === '/api/state') {
        const env = await readEnvelope({ refreshRemoteIfStale: true });
        const user = extractBearerUser(req);
        const includeAudit = user?.role === 'ADMIN';
        sendJson(res, 200, { ok: true, snapshot: buildPublicSnapshot(env.db, includeAudit) });
        return;
      }

      // Start Buddy Session
      if (method === 'POST' && pathname === '/api/buddy/start') {
        const authUser = authenticateRoles(req, res, 'SMT', 'ADMIN');
        if (!authUser) return;

        const body = await readJsonBody(req);
        const employeeId = typeof body.employeeId === 'string' ? body.employeeId.trim() : '';
        const opId = typeof body.opId === 'string' ? body.opId.trim() : undefined;

        if (!employeeId) {
          sendJson(res, 400, { ok: false, error: 'Employee ID wajib diisi.' });
          return;
        }
        if (authUser.role === 'SMT' && authUser.employeeId !== employeeId) {
          sendJson(res, 403, {
            ok: false,
            error: 'SMT hanya dapat memulai sesi buddy untuk akunnya sendiri.',
          });
          return;
        }

        const out = await mutateEnvelope(async (env) => {
          const mutation = startBuddySession(env.db, {
            employeeId,
            actor: authUser.employeeId ?? authUser.displayName ?? 'OPERATOR',
            opId,
            allowAdminOverride: authUser.role === 'ADMIN',
          });
          env.db = mutation.db;
          return {
            envelope: env,
            changed: mutation.ok && !mutation.idempotentReplay,
            result: mutation,
          };
        });

        if (!out.ok) {
          sendJson(res, 400, {
            ok: false,
            code: out.code,
            error: out.error,
            snapshot: buildPublicSnapshot(out.db, authUser.role === 'ADMIN'),
          });
          return;
        }

        let latestReminder = null;
        let finalDb = out.db;
        if (!out.idempotentReplay && out.nextWaitingSmt && out.nextTargetSlot) {
          const nextProfile = out.db.smtMaster.find(
            (s) => s.employeeId === out.nextWaitingSmt!.employeeId,
          );
          const message = formatNextQueueReminderMessage({
            storeName: out.db.settings.storeName,
            nextSmtName: out.nextWaitingSmt.smtName,
            nextEmployeeId: out.nextWaitingSmt.employeeId,
            standbySlot: out.nextTargetSlot.slotCode,
            entranceName: out.nextTargetSlot.entranceName,
            previousSmtName: out.data?.smtName,
          });
          latestReminder = await dispatchWhatsAppReminder({
            type: 'NEXT_QUEUE',
            sender: out.db.reminderAccount,
            recipientEmployeeId: out.nextWaitingSmt.employeeId,
            recipientName: out.nextWaitingSmt.smtName,
            recipientWhatsapp: nextProfile?.whatsappNumber ?? '',
            standbySlot: out.nextTargetSlot.slotCode,
            message,
          });
          finalDb = await mutateEnvelope(async (env) => {
            if (!Array.isArray(env.db.reminderLogs)) env.db.reminderLogs = [];
            env.db.reminderLogs.unshift(latestReminder!);
            if (env.db.reminderLogs.length > 100) env.db.reminderLogs.length = 100;
            env.db.stateVersion += 1;
            return { envelope: env, changed: true, result: env.db };
          });
        }

        if (!out.idempotentReplay) {
          broadcastSnapshotUpdate(buildPublicSnapshot(finalDb, false));
        }
        sendJson(res, 200, {
          ok: true,
          idempotentReplay: Boolean(out.idempotentReplay),
          session: out.data,
          reminder: latestReminder,
          snapshot: buildPublicSnapshot(finalDb, authUser.role === 'ADMIN'),
        });
        return;
      }

      // Complete Buddy Session
      if (method === 'POST' && pathname === '/api/buddy/complete') {
        const authUser = authenticateRoles(req, res, 'SMT', 'ADMIN');
        if (!authUser) return;

        const body = await readJsonBody(req);
        const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
        const outcome = body.outcome;
        const transactionValue = Number(body.transactionValue ?? 0);
        const fproCount = body.fproCount !== undefined ? Number(body.fproCount) : 0;
        const comserValue = body.comserValue !== undefined ? Number(body.comserValue) : 0;
        const pendingValue = body.pendingValue !== undefined ? Number(body.pendingValue) : 0;
        const pendingReason = typeof body.pendingReason === 'string' ? body.pendingReason.trim() : '';
        const opId = typeof body.opId === 'string' ? body.opId.trim() : undefined;

        if (!sessionId || (outcome !== 'SUCCESS' && outcome !== 'NO_TRANSACTION')) {
          sendJson(res, 400, { ok: false, error: 'Data penyelesaian sesi tidak valid.' });
          return;
        }

        const out = await mutateEnvelope(async (env) => {
          const targetSession = env.db.buddySessions.find((s) => s.sessionId === sessionId);
          if (
            targetSession &&
            authUser.role === 'SMT' &&
            authUser.employeeId !== targetSession.employeeId
          ) {
            return {
              envelope: env,
              changed: false,
              result: {
                ok: false as const,
                db: env.db,
                code: 'FORBIDDEN',
                error: 'Anda tidak berhak menyelesaikan sesi milik SMT lain.',
              },
            };
          }

          const mutation = completeBuddySession(env.db, {
            sessionId,
            outcome,
            transactionValue,
            fproCount,
            comserValue,
            pendingValue,
            pendingReason,
            actor: authUser.employeeId ?? authUser.displayName ?? 'OPERATOR',
            opId,
          });
          env.db = mutation.db;
          return {
            envelope: env,
            changed: mutation.ok && !mutation.idempotentReplay,
            result: mutation,
          };
        });

        if (!out.ok) {
          sendJson(res, out.code === 'FORBIDDEN' ? 403 : 400, {
            ok: false,
            code: out.code,
            error: out.error,
            snapshot: buildPublicSnapshot(out.db, authUser.role === 'ADMIN'),
          });
          return;
        }

        if (!out.idempotentReplay) {
          broadcastSnapshotUpdate(buildPublicSnapshot(out.db, false));
        }
        sendJson(res, 200, {
          ok: true,
          idempotentReplay: Boolean(out.idempotentReplay),
          data: out.data,
          snapshot: buildPublicSnapshot(out.db, authUser.role === 'ADMIN'),
        });
        return;
      }

      // Pause / Resume SMT
      if (method === 'POST' && pathname === '/api/queue/pause') {
        const authUser = authenticateRoles(req, res, 'SMT', 'ADMIN');
        if (!authUser) return;

        const body = await readJsonBody(req);
        const employeeId = typeof body.employeeId === 'string' ? body.employeeId.trim() : '';
        const action = body.action === 'RESUME' ? 'RESUME' : 'PAUSE';

        if (authUser.role === 'SMT' && authUser.employeeId !== employeeId) {
          sendJson(res, 403, {
            ok: false,
            error: 'SMT hanya dapat mengubah status pause dirinya sendiri.',
          });
          return;
        }

        const out = await mutateEnvelope(async (env) => {
          const mutation = togglePauseSmt(env.db, {
            employeeId,
            action,
            actor: authUser.employeeId ?? authUser.displayName ?? 'OPERATOR',
          });
          env.db = mutation.db;
          return { envelope: env, changed: mutation.ok, result: mutation };
        });

        if (!out.ok) {
          sendJson(res, 400, {
            ok: false,
            error: out.error,
            snapshot: buildPublicSnapshot(out.db, authUser.role === 'ADMIN'),
          });
          return;
        }
        broadcastSnapshotUpdate(buildPublicSnapshot(out.db, false));
        sendJson(res, 200, {
          ok: true,
          snapshot: buildPublicSnapshot(out.db, authUser.role === 'ADMIN'),
        });
        return;
      }

      // SMT GPS Geofence Attendance Check-In & Queue Registration
      if (method === 'POST' && pathname === '/api/queue/check-in') {
        const authUser = authenticateRoles(req, res, 'SMT', 'ADMIN');
        if (!authUser) return;

        const body = await readJsonBody(req);
        const employeeId = (
          typeof body.employeeId === 'string' && body.employeeId.trim()
            ? body.employeeId.trim()
            : authUser.employeeId ?? ''
        ).toUpperCase();
        const latitude = Number(body.latitude);
        const longitude = Number(body.longitude);
        const accuracyMeters =
          body.accuracyMeters !== undefined && Number.isFinite(Number(body.accuracyMeters))
            ? Math.round(Number(body.accuracyMeters))
            : undefined;

        if (!employeeId) {
          sendJson(res, 400, { ok: false, error: 'Employee ID wajib diisi.' });
          return;
        }
        if (authUser.role === 'SMT' && authUser.employeeId !== employeeId) {
          sendJson(res, 403, {
            ok: false,
            error: 'SMT hanya dapat melakukan absensi GPS untuk akunnya sendiri.',
          });
          return;
        }

        const currentEnv = await readEnvelope();
        const smt = currentEnv.db.smtMaster.find(
          (s) => s.employeeId === employeeId && s.activeStatus === 'ACTIVE',
        );
        if (!smt) {
          sendJson(res, 404, {
            ok: false,
            error: 'Akun SMT aktif tidak ditemukan di SMT_MASTER.',
          });
          return;
        }

        const geo = evaluateStoreGeofence(
          latitude,
          longitude,
          currentEnv.db.settings.storeLatitude,
          currentEnv.db.settings.storeLongitude,
          currentEnv.db.settings.checkInRadiusMeters,
        );

        if (!geo.validCoordinates) {
          sendJson(res, 400, {
            ok: false,
            code: 'INVALID_COORDS',
            error: 'Koordinat GPS tidak valid. Pastikan GPS perangkat aktif dan izinkan akses lokasi.',
          });
          return;
        }

        if (!geo.withinRadius) {
          sendJson(res, 403, {
            ok: false,
            code: 'OUT_OF_RANGE',
            distanceMeters: geo.distanceMeters,
            radiusMeters: geo.radiusMeters,
            error: `Absensi ditolak: jarak Anda ${geo.distanceMeters} m dari ${currentEnv.db.settings.storeName} (batas radius ${geo.radiusMeters} m).`,
          });
          return;
        }

        type CheckInResult = {
          ok: boolean;
          alreadyQueued: boolean;
          message: string;
          distanceMeters: number;
          radiusMeters: number;
          db: typeof currentEnv.db;
        };

        const out = await mutateEnvelope<CheckInResult>(async (env) => {
          const wib = getWibParts(new Date());
          const opDate = env.db.settings.operationalDate;
          const existing = env.db.dailyQueue.find(
            (q) =>
              q.date === opDate &&
              q.employeeId === employeeId &&
              q.queueStatus !== 'OFFLINE',
          );

          const accNote = accuracyMeters !== undefined ? `±${accuracyMeters}m` : 'n/a';
          const coordText = `${latitude.toFixed(6)},${longitude.toFixed(6)} (${geo.distanceMeters}m/${geo.radiusMeters}m, acc=${accNote})`;

          if (existing) {
            env.db.auditLog.unshift({
              id: `AUD-${Date.now()}`,
              timestamp: wib.isoWib,
              user: authUser.employeeId ?? authUser.displayName ?? employeeId,
              action: 'GPS_CHECK_IN_VERIFIED',
              previousValue: `Status=${existing.queueStatus}`,
              newValue: `${employeeId} terverifikasi di lokasi ${coordText}`,
            });
            env.db.stateVersion += 1;
            return {
              envelope: env,
              changed: true,
              result: {
                ok: true,
                alreadyQueued: true,
                distanceMeters: geo.distanceMeters,
                radiusMeters: geo.radiusMeters,
                message: `Absensi GPS terverifikasi (${geo.distanceMeters} m dari toko). ${smt.smtName} sudah terdaftar di antrian (${existing.queueStatus}).`,
                db: env.db,
              },
            };
          }

          const mutation = registerSmtToQueue(env.db, {
            employeeId,
            actor: `GPS_CHECK_IN:${employeeId}`,
          });
          if (!mutation.ok || !mutation.data) {
            return {
              envelope: env,
              changed: false,
              result: {
                ok: false,
                alreadyQueued: false,
                distanceMeters: geo.distanceMeters,
                radiusMeters: geo.radiusMeters,
                message: mutation.error || 'Gagal mendaftarkan SMT ke antrian.',
                db: env.db,
              },
            };
          }

          mutation.db.auditLog.unshift({
            id: `AUD-${Date.now()}-GPS`,
            timestamp: wib.isoWib,
            user: authUser.employeeId ?? authUser.displayName ?? employeeId,
            action: 'GPS_CHECK_IN_REGISTERED',
            previousValue: 'UNREGISTERED',
            newValue: `${employeeId}#${mutation.data.queueNumber} @ ${coordText}`,
          });
          env.db = mutation.db;
          return {
            envelope: env,
            changed: true,
            result: {
              ok: true,
              alreadyQueued: false,
              distanceMeters: geo.distanceMeters,
              radiusMeters: geo.radiusMeters,
              message: `Absensi GPS berhasil (${geo.distanceMeters} m dari toko)! ${smt.smtName} terdaftar ke ekor antrian #${mutation.data.queueNumber}.`,
              db: env.db,
            },
          };
        });

        sendJson(res, out.ok ? 200 : 400, {
          ok: out.ok,
          alreadyQueued: out.alreadyQueued,
          distanceMeters: out.distanceMeters,
          radiusMeters: out.radiusMeters,
          message: out.message,
          error: out.ok ? undefined : out.message,
          snapshot: buildPublicSnapshot(out.db, authUser.role === 'ADMIN'),
        });
        return;
      }

      // Cancel active buddy session (Admin)
      if (method === 'POST' && pathname === '/api/buddy/cancel') {
        const authUser = authenticateRoles(req, res, 'ADMIN');
        if (!authUser) return;

        const body = await readJsonBody(req);
        const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
        const reason =
          typeof body.reason === 'string' ? body.reason.trim() : 'Dibatalkan oleh Admin';

        const out = await mutateEnvelope(async (env) => {
          const mutation = cancelBuddySession(env.db, {
            sessionId,
            reason,
            actor: authUser.displayName ?? 'ADMIN',
          });
          env.db = mutation.db;
          return { envelope: env, changed: mutation.ok, result: mutation };
        });

        if (!out.ok) {
          sendJson(res, 400, { ok: false, error: out.error });
          return;
        }
        sendJson(res, 200, { ok: true, snapshot: buildPublicSnapshot(out.db, true) });
        return;
      }

      // Manual transaction correction (Admin)
      if (method === 'POST' && pathname === '/api/transactions/correct') {
        const authUser = authenticateRoles(req, res, 'ADMIN');
        if (!authUser) return;

        const body = await readJsonBody(req);
        const transactionId = typeof body.transactionId === 'string' ? body.transactionId.trim() : '';
        const newValue = Number(body.newValue ?? 0);
        const reason = typeof body.reason === 'string' ? body.reason.trim() : '';

        const out = await mutateEnvelope(async (env) => {
          const mutation = correctTransactionRecord(env.db, {
            transactionId,
            newValue,
            reason,
            actor: authUser.displayName ?? 'ADMIN',
          });
          env.db = mutation.db;
          return { envelope: env, changed: mutation.ok, result: mutation };
        });

        if (!out.ok) {
          sendJson(res, 400, { ok: false, error: out.error });
          return;
        }
        sendJson(res, 200, { ok: true, snapshot: buildPublicSnapshot(out.db, true) });
        return;
      }

      // Admin: Queue reorder
      if (method === 'POST' && pathname === '/api/admin/queue/move') {
        const authUser = authenticateRoles(req, res, 'ADMIN');
        if (!authUser) return;

        const body = await readJsonBody(req);
        const employeeId = typeof body.employeeId === 'string' ? body.employeeId.trim() : '';
        const direction = body.direction;
        if (direction !== 'UP' && direction !== 'DOWN' && direction !== 'TAIL') {
          sendJson(res, 400, { ok: false, error: 'Arah perubahan antrian tidak valid.' });
          return;
        }

        const out = await mutateEnvelope(async (env) => {
          const mutation = moveQueueEntry(env.db, {
            employeeId,
            direction,
            actor: authUser.displayName ?? 'ADMIN',
          });
          env.db = mutation.db;
          return { envelope: env, changed: mutation.ok, result: mutation };
        });

        if (!out.ok) {
          sendJson(res, 400, { ok: false, error: out.error });
          return;
        }
        sendJson(res, 200, { ok: true, snapshot: buildPublicSnapshot(out.db, true) });
        return;
      }

      // Admin: Register SMT to queue
      if (method === 'POST' && pathname === '/api/admin/queue/register') {
        const authUser = authenticateRoles(req, res, 'ADMIN');
        if (!authUser) return;

        const body = await readJsonBody(req);
        const employeeId = typeof body.employeeId === 'string' ? body.employeeId.trim() : '';
        const out = await mutateEnvelope(async (env) => {
          const mutation = registerSmtToQueue(env.db, {
            employeeId,
            actor: authUser.displayName ?? 'ADMIN',
          });
          env.db = mutation.db;
          return { envelope: env, changed: mutation.ok, result: mutation };
        });

        if (!out.ok) {
          sendJson(res, 400, { ok: false, error: out.error });
          return;
        }
        sendJson(res, 200, { ok: true, snapshot: buildPublicSnapshot(out.db, true) });
        return;
      }

      // Admin: SMT Master upsert & PIN reset (Columns A–F)
      if (method === 'POST' && pathname === '/api/admin/smt') {
        const authUser = authenticateRoles(req, res, 'ADMIN');
        if (!authUser) return;

        const body = await readJsonBody(req);
        const smtInput = body.smt as Partial<SmtMasterRecord> | undefined;
        const resetPin = typeof body.resetPin === 'string' ? body.resetPin.trim() : '';
        if (!smtInput?.employeeId || !smtInput?.smtName) {
          sendJson(res, 400, { ok: false, error: 'Employee ID dan Nama SMT wajib diisi.' });
          return;
        }

        const out = await mutateEnvelope(async (env) => {
          const wib = getWibParts(new Date());
          const normalizedId = smtInput.employeeId!.trim().toUpperCase();
          const existingIdx = env.db.smtMaster.findIndex((s) => s.employeeId === normalizedId);
          const record: SmtMasterRecord = {
            employeeId: normalizedId,
            smtName: smtInput.smtName!.trim(),
            photoUrl: normalizePhotoUrl(smtInput.photoUrl),
            activeStatus: smtInput.activeStatus === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
            role:
              smtInput.role === 'LEAD_SMT' || smtInput.role === 'SENIOR_SMT'
                ? smtInput.role
                : 'SMT',
            specialty: smtInput.specialty?.trim() || 'Sales Marketing Team',
            whatsappNumber: normalizeWhatsappNumber(smtInput.whatsappNumber) || '',
          };

          const prevText =
            existingIdx >= 0 ? JSON.stringify(env.db.smtMaster[existingIdx]) : 'NEW';
          if (existingIdx >= 0) {
            env.db.smtMaster[existingIdx] = record;
          } else {
            env.db.smtMaster.push(record);
          }

          // Update display name in active queue entries too so 3D cards stay in sync
          for (const q of env.db.dailyQueue) {
            if (q.employeeId === record.employeeId) {
              q.smtName = record.smtName;
              q.updatedAt = wib.isoWib;
            }
          }

          if (resetPin.length >= 4) {
            env.credentials.smtPinHashes[record.employeeId] = hashPasscode(resetPin);
          }

          env.db.auditLog.unshift({
            id: `AUD-${Date.now()}`,
            timestamp: wib.isoWib,
            user: authUser.displayName ?? 'ADMIN',
            action: existingIdx >= 0 ? 'UPDATE_SMT_MASTER' : 'CREATE_SMT_MASTER',
            previousValue: prevText,
            newValue: `${record.employeeId} (${record.smtName}, ${record.activeStatus}, ${record.specialty})`,
          });
          env.db.stateVersion += 1;

          return { envelope: env, changed: true, result: record };
        });

        const latest = await readEnvelope();
        sendJson(res, 200, { ok: true, smt: out, snapshot: buildPublicSnapshot(latest.db, true) });
        return;
      }

      // Admin: Get linked Google Sheets metadata
      if (method === 'GET' && pathname === '/api/admin/sheets-info') {
        const authUser = authenticateRoles(req, res, 'ADMIN');
        if (!authUser) return;
        const spreadsheetId = getConfiguredSpreadsheetId();
        sendJson(res, 200, {
          ok: true,
          spreadsheetId,
          spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
          persistenceMode: getPersistenceMode(),
        });
        return;
      }

      // Admin: Pull live SMT_MASTER profiles (columns A to F) from Google Sheets
      if (method === 'POST' && pathname === '/api/admin/sync-smt-from-sheet') {
        const authUser = authenticateRoles(req, res, 'ADMIN');
        if (!authUser) return;

        const body = await readJsonBody(req);
        const spreadsheetUrlOrId =
          typeof body.spreadsheetUrl === 'string' ? body.spreadsheetUrl.trim() : '';
        const googleAccessToken =
          typeof body.googleAccessToken === 'string' ? body.googleAccessToken.trim() : undefined;

        const pulled = await pullSmtMasterFromGoogleSheet(
          spreadsheetUrlOrId || undefined,
          googleAccessToken,
        );
        if (!pulled.ok) {
          sendJson(res, 502, { ok: false, error: pulled.error });
          return;
        }

        const out = await mutateEnvelope(async (env) => {
          const wib = getWibParts(new Date());
          const prevCount = env.db.smtMaster.length;
          const mergedMaster = mergeSmtMasterPreserveWhatsapp(pulled.records, env.db.smtMaster);
          env.db.smtMaster = mergedMaster;
          env.db.dailyQueue = filterOrphanedDummyQueue(env.db.dailyQueue, mergedMaster);

          const nameById = new Map(mergedMaster.map((r) => [r.employeeId, r.smtName]));

          // Sync names for existing queue entries today
          for (const q of env.db.dailyQueue) {
            const updatedName = nameById.get(q.employeeId);
            if (updatedName) {
              q.smtName = updatedName;
              q.updatedAt = wib.isoWib;
            }
          }

          // Queue stays login-driven — never auto-enqueue everyone on SMT_MASTER sync
          env.db.auditLog.unshift({
            id: `AUD-${Date.now()}`,
            timestamp: wib.isoWib,
            user: authUser.displayName ?? 'ADMIN',
            action: 'SYNC_SMT_MASTER_A_TO_G',
            previousValue: `${prevCount} SMT`,
            newValue: `${pulled.records.length} SMT via ${pulled.source} (${pulled.spreadsheetId})`,
          });
          env.db.stateVersion += 1;

          return { envelope: env, changed: true, result: env.db };
        });

        sendJson(res, 200, {
          ok: true,
          source: pulled.source,
          spreadsheetId: pulled.spreadsheetId,
          count: pulled.records.length,
          snapshot: buildPublicSnapshot(out, true),
        });
        return;
      }

      // Admin: Pull ALL 7 tabs from Google Sheets into server state
      if (method === 'POST' && pathname === '/api/admin/sync-all-from-sheet') {
        const authUser = authenticateRoles(req, res, 'ADMIN');
        if (!authUser) return;

        const body = await readJsonBody(req);
        const spreadsheetUrlOrId =
          typeof body.spreadsheetUrl === 'string' ? body.spreadsheetUrl.trim() : '';
        const tokenFromHeader = req.headers['x-google-access-token'];
        const googleAccessToken = (
          typeof tokenFromHeader === 'string'
            ? tokenFromHeader
            : typeof body.googleAccessToken === 'string'
              ? body.googleAccessToken
              : ''
        ).trim();

        const hydrated = await hydrateDatabaseFromGoogleSheet(
          spreadsheetUrlOrId || undefined,
          googleAccessToken || undefined,
        );
        if (!hydrated.ok) {
          sendJson(res, 502, { ok: false, error: hydrated.error });
          return;
        }

        const out = await mutateEnvelope(async (env) => {
          env.db = mergeRemoteAndLocalDb(env.db, hydrated.db);
          return { envelope: env, changed: true, result: env.db };
        });

        sendJson(res, 200, {
          ok: true,
          source: hydrated.source,
          spreadsheetId: hydrated.spreadsheetId,
          sessions: out.buddySessions.length,
          transactions: out.transactions.length,
          smtSalesCount: out.smtSalesMtd?.length ?? 0,
          reminderAccount: out.reminderAccount,
          snapshot: buildPublicSnapshot(out, true),
        });
        return;
      }

      // Admin: Resend WhatsApp reminder to current #1 waiting SMT
      if (method === 'POST' && pathname === '/api/admin/reminder/resend') {
        const authUser = authenticateRoles(req, res, 'ADMIN');
        if (!authUser) return;

        const env = await readEnvelope();
        const nextWaiting = getWaitingQueue(env.db)[0];
        if (!nextWaiting) {
          sendJson(res, 400, { ok: false, error: 'Tidak ada SMT yang menunggu di antrian saat ini.' });
          return;
        }
        const profile = env.db.smtMaster.find((s) => s.employeeId === nextWaiting.employeeId);
        const slot = selectNextAvailableSlot(env.db)?.slot ?? env.db.settings.slots[0];
        const message = formatNextQueueReminderMessage({
          storeName: env.db.settings.storeName,
          nextSmtName: nextWaiting.smtName,
          nextEmployeeId: nextWaiting.employeeId,
          standbySlot: slot.slotCode,
          entranceName: slot.entranceName,
        });
        const reminder = await dispatchWhatsAppReminder({
          type: 'NEXT_QUEUE',
          sender: env.db.reminderAccount,
          recipientEmployeeId: nextWaiting.employeeId,
          recipientName: nextWaiting.smtName,
          recipientWhatsapp: profile?.whatsappNumber ?? '',
          standbySlot: slot.slotCode,
          message,
        });
        const updatedDb = await mutateEnvelope(async (curr) => {
          if (!Array.isArray(curr.db.reminderLogs)) curr.db.reminderLogs = [];
          curr.db.reminderLogs.unshift(reminder);
          if (curr.db.reminderLogs.length > 100) curr.db.reminderLogs.length = 100;
          curr.db.stateVersion += 1;
          return { envelope: curr, changed: true, result: curr.db };
        });
        broadcastSnapshotUpdate(buildPublicSnapshot(updatedDb, false));
        sendJson(res, 200, { ok: true, reminder, snapshot: buildPublicSnapshot(updatedDb, true) });
        return;
      }

      // Admin: Push live 7-sheet snapshot to Google Sheets via client-supplied OAuth token
      if (method === 'POST' && pathname === '/api/admin/push-snapshot-to-sheet') {
        const authUser = authenticateRoles(req, res, 'ADMIN');
        if (!authUser) return;

        const body = await readJsonBody(req);
        const spreadsheetUrlOrId =
          typeof body.spreadsheetUrl === 'string' ? body.spreadsheetUrl.trim() : '';
        const tokenFromHeader = req.headers['x-google-access-token'];
        const googleAccessToken = (
          typeof tokenFromHeader === 'string'
            ? tokenFromHeader
            : typeof body.googleAccessToken === 'string'
              ? body.googleAccessToken
              : ''
        ).trim();

        if (!googleAccessToken) {
          sendJson(res, 401, {
            ok: false,
            error: 'Silakan Sign in with Google terlebih dahulu untuk menulis ke Google Sheets.',
          });
          return;
        }

        try {
          const env = await readEnvelope();
          const result = await pushSnapshotWithOAuthToken(
            env.db,
            googleAccessToken,
            spreadsheetUrlOrId || undefined,
          );
          sendJson(res, 200, {
            ok: true,
            spreadsheetId: result.spreadsheetId,
            updatedTabs: result.updatedTabs,
            syncedAt: getWibParts(new Date()).isoWib,
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Gagal mengirim snapshot ke Google Sheets.';
          const isAuthErr = /401|403|invalid|expired/i.test(msg);
          sendJson(res, isAuthErr ? 401 : 502, { ok: false, error: msg });
        }
        return;
      }

      // Admin: Configure standby slots / closing time / GPS geofence
      if (method === 'POST' && pathname === '/api/admin/settings') {
        const authUser = authenticateRoles(req, res, 'ADMIN');
        if (!authUser) return;

        const body = await readJsonBody(req);
        const closingTimeWib =
          typeof body.closingTimeWib === 'string' ? body.closingTimeWib.trim() : undefined;
        const slots = Array.isArray(body.slots) ? (body.slots as StandbySlotConfig[]) : undefined;
        const storeLatitude =
          body.storeLatitude !== undefined ? Number(body.storeLatitude) : undefined;
        const storeLongitude =
          body.storeLongitude !== undefined ? Number(body.storeLongitude) : undefined;
        const checkInRadiusMeters =
          body.checkInRadiusMeters !== undefined ? Number(body.checkInRadiusMeters) : undefined;

        const out = await mutateEnvelope(async (env) => {
          const wib = getWibParts(new Date());
          const prev = `${env.db.settings.closingTimeWib} | slots=${env.db.settings.slots.filter((s) => s.active).length} | geo=${env.db.settings.storeLatitude},${env.db.settings.storeLongitude} r=${env.db.settings.checkInRadiusMeters}m`;
          if (closingTimeWib && /^\d{2}:\d{2}$/.test(closingTimeWib)) {
            env.db.settings.closingTimeWib = closingTimeWib;
          }
          if (storeLatitude !== undefined && storeLongitude !== undefined) {
            const safeCoords = sanitizeStoreCoordinates(storeLatitude, storeLongitude);
            env.db.settings.storeLatitude = Number(safeCoords.latitude.toFixed(6));
            env.db.settings.storeLongitude = Number(safeCoords.longitude.toFixed(6));
          }
          if (checkInRadiusMeters !== undefined && Number.isFinite(checkInRadiusMeters)) {
            env.db.settings.checkInRadiusMeters = sanitizeRadiusMeters(checkInRadiusMeters);
          }
          if (slots && slots.length === 3) {
            env.db.settings.slots = slots.map((s) => ({
              slotCode: s.slotCode,
              floor: s.floor === 2 ? 2 : 1,
              entranceName: s.floor === 2 ? 'Gate Entrance 2, Floor 2' : 'Gate Entrance 1, Floor 1',
              shortLabel: s.shortLabel,
              active: Boolean(s.active),
            }));
          }
          env.db.auditLog.unshift({
            id: `AUD-${Date.now()}`,
            timestamp: wib.isoWib,
            user: authUser.displayName ?? 'ADMIN',
            action: 'UPDATE_SYSTEM_SETTINGS',
            previousValue: prev,
            newValue: `${env.db.settings.closingTimeWib} | slots=${env.db.settings.slots.filter((s) => s.active).length} | geo=${env.db.settings.storeLatitude},${env.db.settings.storeLongitude} r=${env.db.settings.checkInRadiusMeters}m`,
          });
          const evaluated = evaluateClosingAndRollover(
            env.db,
            new Date(),
            authUser.displayName ?? 'ADMIN',
          );
          env.db = evaluated.db;
          env.db.stateVersion += 1;
          return { envelope: env, changed: true, result: env.db.settings };
        });

        const latest = await readEnvelope();
        sendJson(res, 200, { ok: true, settings: out, snapshot: buildPublicSnapshot(latest.db, true) });
        return;
      }

      // Admin: Manual Closing Trigger
      if (method === 'POST' && pathname === '/api/admin/close-daily') {
        const authUser = authenticateRoles(req, res, 'ADMIN');
        if (!authUser) return;

        const out = await mutateEnvelope(async (env) => {
          const now = new Date();
          const wib = getWibParts(now);
          const simulatedClosingDate = new Date(
            `${wib.date}T${env.db.settings.closingTimeWib}:05+07:00`,
          );
          const effectiveNow =
            now.getTime() >= simulatedClosingDate.getTime() ? now : simulatedClosingDate;
          const evaluated = evaluateClosingAndRollover(
            env.db,
            effectiveNow,
            authUser.displayName ?? 'ADMIN',
          );
          env.db = evaluated.db;
          return { envelope: env, changed: evaluated.changed, result: env.db };
        });

        sendJson(res, 200, { ok: true, snapshot: buildPublicSnapshot(out, true) });
        return;
      }

      // Admin: Start New Operational Day
      if (method === 'POST' && pathname === '/api/admin/new-day') {
        const authUser = authenticateRoles(req, res, 'ADMIN');
        if (!authUser) return;

        const out = await mutateEnvelope(async (env) => {
          const currentOp = env.db.settings.operationalDate;
          const nextDateObj = new Date(`${currentOp}T09:00:00+07:00`);
          nextDateObj.setUTCDate(nextDateObj.getUTCDate() + 1);
          const evaluated = evaluateClosingAndRollover(
            env.db,
            nextDateObj,
            authUser.displayName ?? 'ADMIN',
          );
          env.db = evaluated.db;
          return { envelope: env, changed: evaluated.changed, result: env.db };
        });

        broadcastSnapshotUpdate(buildPublicSnapshot(out, false));
        sendJson(res, 200, { ok: true, snapshot: buildPublicSnapshot(out, true) });
        return;
      }

      // Admin: Download live 7-worksheet Excel/Google Sheets template (.xlsx)
      if (method === 'GET' && pathname === '/api/admin/download-xlsx') {
        const authUser = authenticateRoles(req, res, 'ADMIN');
        if (!authUser) return;

        const env = await readEnvelope();
        const xlsxBuffer = generateBuddyQueueXlsx(env.db);
        res.statusCode = 200;
        res.setHeader(
          'Content-Type',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        );
        res.setHeader(
          'Content-Disposition',
          'attachment; filename="BUDDY_QUEUE_Informa_Cilegon.xlsx"',
        );
        res.end(xlsxBuffer);
        return;
      }

      // Admin: Download / read Google Apps Script Code.gs
      if (method === 'GET' && pathname === '/api/admin/download-gas-code') {
        const authUser = authenticateRoles(req, res, 'ADMIN');
        if (!authUser) return;

        const code = await resolveGasCodeText();
        if (!code) {
          sendJson(res, 404, { ok: false, error: 'File gas/Code.gs tidak ditemukan.' });
          return;
        }
        res.statusCode = 200;
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="Code.gs"');
        res.end(code);
        return;
      }

      // Admin: Test & Sync a deployed Google Apps Script Web App URL (SSRF-locked)
      if (method === 'POST' && pathname === '/api/admin/test-gas') {
        const authUser = authenticateRoles(req, res, 'ADMIN');
        if (!authUser) return;

        const body = await readJsonBody(req);
        const rawUrl = typeof body.gasUrl === 'string' ? body.gasUrl.trim() : '';
        const secret =
          typeof body.secret === 'string'
            ? body.secret.trim()
            : process.env.GAS_SHARED_SECRET ?? '';
        let parsed: URL;
        try {
          parsed = new URL(rawUrl);
        } catch {
          sendJson(res, 400, { ok: false, error: 'URL Web App GAS tidak valid.' });
          return;
        }
        if (parsed.protocol !== 'https:' || parsed.hostname !== 'script.google.com') {
          sendJson(res, 400, {
            ok: false,
            error: 'URL harus menggunakan https://script.google.com/macros/s/.../exec',
          });
          return;
        }

        try {
          const env = await readEnvelope();
          const resp = await fetch(parsed.toString(), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'SYNC_SNAPSHOT',
              secret,
              db: env.db,
            }),
          });
          const data = (await resp.json().catch(() => ({}))) as {
            ok?: boolean;
            error?: string;
            syncedAt?: string;
          };
          if (!resp.ok || !data.ok) {
            sendJson(res, 502, {
              ok: false,
              error: data.error || `GAS mengembalikan status HTTP ${resp.status}`,
            });
            return;
          }
          sendJson(res, 200, { ok: true, syncedAt: data.syncedAt });
          return;
        } catch (err) {
          sendJson(res, 502, {
            ok: false,
            error: err instanceof Error ? err.message : 'Gagal menghubungi URL GAS.',
          });
          return;
        }
      }

      // Vercel Cron Endpoint for 22:10 WIB automatic daily closing (15:10 UTC)
      if (pathname === '/api/cron/daily-closing') {
        const cronSecret = process.env.CRON_SECRET?.trim();
        if (cronSecret) {
          const authHeader = req.headers.authorization;
          const auth = Array.isArray(authHeader) ? authHeader[0] : authHeader;
          if (auth !== `Bearer ${cronSecret}`) {
            sendJson(res, 401, { ok: false, error: 'Unauthorized cron call' });
            return;
          }
        }
        const env = await readEnvelope();
        sendJson(res, 200, {
          ok: true,
          systemStatus: env.db.settings.systemStatus,
          reportStatus: env.db.settings.reportStatus,
          operationalDate: env.db.settings.operationalDate,
          serverTimeWib: getWibParts(new Date()).isoWib,
        });
        return;
      }

      sendJson(res, 404, { ok: false, error: `Endpoint tidak ditemukan: ${pathname}` });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Terjadi kesalahan internal server.';
      console.error('[BUDDY QUEUE API Error]', err);
      if (!res.headersSent) {
        sendJson(res, 500, { ok: false, error: message });
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  };
}
