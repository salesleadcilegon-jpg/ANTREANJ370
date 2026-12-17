import fs from 'node:fs/promises';
import path from 'node:path';
import express from 'express';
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
  startBuddySession,
  togglePauseSmt,
} from '../shared/queueLogic';
import type { PublicQueueSnapshot, SmtMasterRecord, StandbySlotConfig } from '../types/buddyQueue';
import { getWibParts, isPastClosingWib } from '../utils/wibTime';
import {
  extractBearerUser,
  hashPasscode,
  requireRole,
  signAuthToken,
  verifyEnvAdminPasscode,
  verifyPasscodeHash,
  type AuthenticatedRequest,
} from './auth';
import { getPersistenceMode, mutateEnvelope, readEnvelope } from './sheetsAdapter';
import { synthesizeVoiceStudioAnnouncement } from './ttsStudio';
import { generateBuddyQueueXlsx } from './xlsxGenerator';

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

  return {
    settings: db.settings,
    smtMaster: db.smtMaster,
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
    serverTimeWib: wib.time,
    serverDateWib: wib.date,
    isClosingTimePassed: isPastClosingWib(now, db.settings.closingTimeWib),
    stateVersion: db.stateVersion,
    persistenceMode: getPersistenceMode(),
  };
}

export function createApiApp(): express.Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    const wib = getWibParts(new Date());
    res.json({
      ok: true,
      store: 'Informa Cilegon Center Mall',
      timezone: 'Asia/Jakarta',
      serverTimeWib: wib.isoWib,
      persistenceMode: getPersistenceMode(),
    });
  });

  // Natural Voice Studio TTS (Gemini 3.8 Flash Lite TTS -> WAV base64)
  app.post('/api/tts', async (req, res) => {
    const text = typeof req.body?.text === 'string' ? req.body.text : '';
    const voice = typeof req.body?.voice === 'string' ? req.body.voice : 'Kore';
    const result = await synthesizeVoiceStudioAnnouncement({ text, voice });
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    res.json({
      ok: true,
      audioBase64: result.audioBase64,
      mimeType: result.mimeType,
      cached: result.cached,
    });
  });

  // Auth status & session inspection
  app.get('/api/auth/status', async (req: AuthenticatedRequest, res) => {
    const env = await readEnvelope();
    const user = extractBearerUser(req);
    const hasEnvAdmin = Boolean(process.env.ADMIN_PASSCODE?.trim());
    const adminClaimed = hasEnvAdmin || Boolean(env.credentials.adminPasscodeHash);
    res.json({
      ok: true,
      adminClaimed,
      hasEnvAdmin,
      claimedSmtIds: Object.keys(env.credentials.smtPinHashes),
      user: user
        ? { role: user.role, displayName: user.displayName, employeeId: user.employeeId }
        : { role: 'DISPLAY', displayName: 'Public 3D Display' },
    });
  });

  // First-run Admin claim (only works when ADMIN_PASSCODE env is unset and no admin hash exists yet)
  app.post('/api/auth/claim-admin', async (req, res) => {
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (passcode.length < 4) {
      res.status(400).json({ ok: false, error: 'Passcode Admin minimal 4 karakter.' });
      return;
    }
    if (process.env.ADMIN_PASSCODE?.trim()) {
      res.status(403).json({ ok: false, error: 'Admin passcode sudah dikonfigurasi di server environment.' });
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

    if (!result.ok) {
      res.status(409).json(result);
      return;
    }
    res.json(result);
  });

  // Login for ADMIN, SMT, or DISPLAY
  app.post('/api/auth/login', async (req, res) => {
    const role = req.body?.role;
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    const employeeId = typeof req.body?.employeeId === 'string' ? req.body.employeeId.trim() : '';

    if (role === 'DISPLAY') {
      const token = signAuthToken({ role: 'DISPLAY', displayName: 'Public 3D Display' });
      res.json({ ok: true, token, user: { role: 'DISPLAY', displayName: 'Public 3D Display' } });
      return;
    }

    const env = await readEnvelope();

    if (role === 'ADMIN') {
      const hasEnv = Boolean(process.env.ADMIN_PASSCODE?.trim());
      const valid = hasEnv
        ? verifyEnvAdminPasscode(passcode)
        : Boolean(env.credentials.adminPasscodeHash && verifyPasscodeHash(passcode, env.credentials.adminPasscodeHash));

      if (!valid) {
        res.status(401).json({ ok: false, error: 'Passcode Admin tidak valid.' });
        return;
      }

      const token = signAuthToken({ role: 'ADMIN', displayName: 'Store Supervisor / Admin' });
      res.json({ ok: true, token, user: { role: 'ADMIN', displayName: 'Store Supervisor / Admin' } });
      return;
    }

    if (role === 'SMT') {
      const smt = env.db.smtMaster.find((s) => s.employeeId === employeeId && s.activeStatus === 'ACTIVE');
      if (!smt) {
        res.status(404).json({ ok: false, error: 'SMT tidak ditemukan atau tidak aktif.' });
        return;
      }
      if (passcode.length < 4) {
        res.status(400).json({ ok: false, error: 'PIN SMT minimal 4 karakter.' });
        return;
      }

      const existingHash = env.credentials.smtPinHashes[smt.employeeId];
      if (!existingHash) {
        // First-time SMT PIN claim on server
        const claimed = await mutateEnvelope(async (curr) => {
          if (!curr.credentials.smtPinHashes[smt.employeeId]) {
            curr.credentials.smtPinHashes[smt.employeeId] = hashPasscode(passcode);
            return { envelope: curr, changed: true, result: true };
          }
          return { envelope: curr, changed: false, result: false };
        });
        if (!claimed) {
          res.status(409).json({ ok: false, error: 'PIN SMT baru saja didaftarkan, silakan login ulang.' });
          return;
        }
      } else if (!verifyPasscodeHash(passcode, existingHash)) {
        res.status(401).json({ ok: false, error: 'PIN SMT tidak valid.' });
        return;
      }

      const token = signAuthToken({
        role: 'SMT',
        displayName: smt.smtName,
        employeeId: smt.employeeId,
      });
      res.json({
        ok: true,
        token,
        user: { role: 'SMT', displayName: smt.smtName, employeeId: smt.employeeId },
      });
      return;
    }

    res.status(400).json({ ok: false, error: 'Role login tidak valid.' });
  });

  // Public real-time state endpoint (polled by all connected screens)
  app.get('/api/state', async (req: AuthenticatedRequest, res) => {
    const env = await readEnvelope();
    const user = extractBearerUser(req);
    const includeAudit = user?.role === 'ADMIN';
    res.json({ ok: true, snapshot: buildPublicSnapshot(env.db, includeAudit) });
  });

  // Start Buddy Session (SEDANG BUDDY)
  app.post('/api/buddy/start', requireRole('SMT', 'ADMIN'), async (req: AuthenticatedRequest, res) => {
    const employeeId = typeof req.body?.employeeId === 'string' ? req.body.employeeId.trim() : '';
    const opId = typeof req.body?.opId === 'string' ? req.body.opId.trim() : undefined;

    if (!employeeId) {
      res.status(400).json({ ok: false, error: 'Employee ID wajib diisi.' });
      return;
    }

    // SMT role can only start their own session unless ADMIN
    if (req.authUser?.role === 'SMT' && req.authUser.employeeId !== employeeId) {
      res.status(403).json({ ok: false, error: 'SMT hanya dapat memulai sesi buddy untuk akunnya sendiri.' });
      return;
    }

    const out = await mutateEnvelope(async (env) => {
      const mutation = startBuddySession(env.db, {
        employeeId,
        actor: req.authUser?.employeeId ?? req.authUser?.displayName ?? 'OPERATOR',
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
      res.status(400).json({ ok: false, code: out.code, error: out.error, snapshot: buildPublicSnapshot(out.db, req.authUser?.role === 'ADMIN') });
      return;
    }

    res.json({
      ok: true,
      idempotentReplay: Boolean(out.idempotentReplay),
      session: out.data,
      snapshot: buildPublicSnapshot(out.db, req.authUser?.role === 'ADMIN'),
    });
  });

  // Complete Buddy Session (TRANSAKSI BERHASIL / TIDAK ADA TRANSAKSI)
  app.post('/api/buddy/complete', requireRole('SMT', 'ADMIN'), async (req: AuthenticatedRequest, res) => {
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : '';
    const outcome = req.body?.outcome;
    const transactionValue = Number(req.body?.transactionValue ?? 0);
    const opId = typeof req.body?.opId === 'string' ? req.body.opId.trim() : undefined;

    if (!sessionId || (outcome !== 'SUCCESS' && outcome !== 'NO_TRANSACTION')) {
      res.status(400).json({ ok: false, error: 'Data penyelesaian sesi tidak valid.' });
      return;
    }

    const out = await mutateEnvelope(async (env) => {
      const targetSession = env.db.buddySessions.find((s) => s.sessionId === sessionId);
      if (
        targetSession &&
        req.authUser?.role === 'SMT' &&
        req.authUser.employeeId !== targetSession.employeeId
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
        actor: req.authUser?.employeeId ?? req.authUser?.displayName ?? 'OPERATOR',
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
      res.status(out.code === 'FORBIDDEN' ? 403 : 400).json({
        ok: false,
        code: out.code,
        error: out.error,
        snapshot: buildPublicSnapshot(out.db, req.authUser?.role === 'ADMIN'),
      });
      return;
    }

    res.json({
      ok: true,
      idempotentReplay: Boolean(out.idempotentReplay),
      data: out.data,
      snapshot: buildPublicSnapshot(out.db, req.authUser?.role === 'ADMIN'),
    });
  });

  // Pause / Resume SMT
  app.post('/api/queue/pause', requireRole('SMT', 'ADMIN'), async (req: AuthenticatedRequest, res) => {
    const employeeId = typeof req.body?.employeeId === 'string' ? req.body.employeeId.trim() : '';
    const action = req.body?.action === 'RESUME' ? 'RESUME' : 'PAUSE';
    if (req.authUser?.role === 'SMT' && req.authUser.employeeId !== employeeId) {
      res.status(403).json({ ok: false, error: 'SMT hanya dapat mengubah status pause dirinya sendiri.' });
      return;
    }

    const out = await mutateEnvelope(async (env) => {
      const mutation = togglePauseSmt(env.db, {
        employeeId,
        action,
        actor: req.authUser?.employeeId ?? req.authUser?.displayName ?? 'OPERATOR',
      });
      env.db = mutation.db;
      return { envelope: env, changed: mutation.ok, result: mutation };
    });

    if (!out.ok) {
      res.status(400).json({ ok: false, error: out.error, snapshot: buildPublicSnapshot(out.db, req.authUser?.role === 'ADMIN') });
      return;
    }
    res.json({ ok: true, snapshot: buildPublicSnapshot(out.db, req.authUser?.role === 'ADMIN') });
  });

  // Cancel active buddy session (Admin / authorized)
  app.post('/api/buddy/cancel', requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : '';
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : 'Dibatalkan oleh Admin';

    const out = await mutateEnvelope(async (env) => {
      const mutation = cancelBuddySession(env.db, {
        sessionId,
        reason,
        actor: req.authUser?.displayName ?? 'ADMIN',
      });
      env.db = mutation.db;
      return { envelope: env, changed: mutation.ok, result: mutation };
    });

    if (!out.ok) {
      res.status(400).json({ ok: false, error: out.error });
      return;
    }
    res.json({ ok: true, snapshot: buildPublicSnapshot(out.db, true) });
  });

  // Manual transaction correction with audit log (Admin)
  app.post('/api/transactions/correct', requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
    const transactionId = typeof req.body?.transactionId === 'string' ? req.body.transactionId.trim() : '';
    const newValue = Number(req.body?.newValue ?? 0);
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';

    const out = await mutateEnvelope(async (env) => {
      const mutation = correctTransactionRecord(env.db, {
        transactionId,
        newValue,
        reason,
        actor: req.authUser?.displayName ?? 'ADMIN',
      });
      env.db = mutation.db;
      return { envelope: env, changed: mutation.ok, result: mutation };
    });

    if (!out.ok) {
      res.status(400).json({ ok: false, error: out.error });
      return;
    }
    res.json({ ok: true, snapshot: buildPublicSnapshot(out.db, true) });
  });

  // Admin: Queue reorder / register SMT
  app.post('/api/admin/queue/move', requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
    const employeeId = typeof req.body?.employeeId === 'string' ? req.body.employeeId.trim() : '';
    const direction = req.body?.direction;
    if (direction !== 'UP' && direction !== 'DOWN' && direction !== 'TAIL') {
      res.status(400).json({ ok: false, error: 'Arah perubahan antrian tidak valid.' });
      return;
    }

    const out = await mutateEnvelope(async (env) => {
      const mutation = moveQueueEntry(env.db, {
        employeeId,
        direction,
        actor: req.authUser?.displayName ?? 'ADMIN',
      });
      env.db = mutation.db;
      return { envelope: env, changed: mutation.ok, result: mutation };
    });

    if (!out.ok) {
      res.status(400).json({ ok: false, error: out.error });
      return;
    }
    res.json({ ok: true, snapshot: buildPublicSnapshot(out.db, true) });
  });

  app.post('/api/admin/queue/register', requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
    const employeeId = typeof req.body?.employeeId === 'string' ? req.body.employeeId.trim() : '';
    const out = await mutateEnvelope(async (env) => {
      const mutation = registerSmtToQueue(env.db, {
        employeeId,
        actor: req.authUser?.displayName ?? 'ADMIN',
      });
      env.db = mutation.db;
      return { envelope: env, changed: mutation.ok, result: mutation };
    });
    if (!out.ok) {
      res.status(400).json({ ok: false, error: out.error });
      return;
    }
    res.json({ ok: true, snapshot: buildPublicSnapshot(out.db, true) });
  });

  // Admin: SMT Master upsert & PIN reset
  app.post('/api/admin/smt', requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
    const smtInput = req.body?.smt as Partial<SmtMasterRecord> | undefined;
    const resetPin = typeof req.body?.resetPin === 'string' ? req.body.resetPin.trim() : '';
    if (!smtInput?.employeeId || !smtInput?.smtName) {
      res.status(400).json({ ok: false, error: 'Employee ID dan Nama SMT wajib diisi.' });
      return;
    }

    const out = await mutateEnvelope(async (env) => {
      const wib = getWibParts(new Date());
      const existingIdx = env.db.smtMaster.findIndex((s) => s.employeeId === smtInput.employeeId);
      const record: SmtMasterRecord = {
        employeeId: smtInput.employeeId!.trim(),
        smtName: smtInput.smtName!.trim(),
        photoUrl: smtInput.photoUrl?.trim() ?? '',
        activeStatus: smtInput.activeStatus === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
        role: smtInput.role === 'LEAD_SMT' || smtInput.role === 'SENIOR_SMT' ? smtInput.role : 'SMT',
        specialty: smtInput.specialty?.trim() ?? 'Retail Sales Advisor',
      };

      const prevText = existingIdx >= 0 ? JSON.stringify(env.db.smtMaster[existingIdx]) : 'NEW';
      if (existingIdx >= 0) {
        env.db.smtMaster[existingIdx] = record;
      } else {
        env.db.smtMaster.push(record);
      }

      if (resetPin.length >= 4) {
        env.credentials.smtPinHashes[record.employeeId] = hashPasscode(resetPin);
      }

      env.db.auditLog.unshift({
        id: `AUD-${Date.now()}`,
        timestamp: wib.isoWib,
        user: req.authUser?.displayName ?? 'ADMIN',
        action: existingIdx >= 0 ? 'UPDATE_SMT_MASTER' : 'CREATE_SMT_MASTER',
        previousValue: prevText,
        newValue: `${record.employeeId} (${record.smtName}, ${record.activeStatus})`,
      });
      env.db.stateVersion += 1;

      return { envelope: env, changed: true, result: record };
    });

    const latest = await readEnvelope();
    res.json({ ok: true, smt: out, snapshot: buildPublicSnapshot(latest.db, true) });
  });

  // Admin: Configure standby slots / closing time
  app.post('/api/admin/settings', requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
    const closingTimeWib = typeof req.body?.closingTimeWib === 'string' ? req.body.closingTimeWib.trim() : undefined;
    const slots = Array.isArray(req.body?.slots) ? (req.body.slots as StandbySlotConfig[]) : undefined;

    const out = await mutateEnvelope(async (env) => {
      const wib = getWibParts(new Date());
      const prev = `${env.db.settings.closingTimeWib} | slots=${env.db.settings.slots.filter((s) => s.active).length}`;
      if (closingTimeWib && /^\d{2}:\d{2}$/.test(closingTimeWib)) {
        env.db.settings.closingTimeWib = closingTimeWib;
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
        user: req.authUser?.displayName ?? 'ADMIN',
        action: 'UPDATE_SYSTEM_SETTINGS',
        previousValue: prev,
        newValue: `${env.db.settings.closingTimeWib} | slots=${env.db.settings.slots.filter((s) => s.active).length}`,
      });
      const evaluated = evaluateClosingAndRollover(env.db, new Date(), req.authUser?.displayName ?? 'ADMIN');
      env.db = evaluated.db;
      env.db.stateVersion += 1;
      return { envelope: env, changed: true, result: env.db.settings };
    });

    const latest = await readEnvelope();
    res.json({ ok: true, settings: out, snapshot: buildPublicSnapshot(latest.db, true) });
  });

  // Admin: Manual Closing Trigger (idempotent, respects finish-closing policy)
  app.post('/api/admin/close-daily', requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
    const out = await mutateEnvelope(async (env) => {
      const now = new Date();
      const wib = getWibParts(now);
      // Force closing evaluation at closing time even if tested before 22:10 WIB
      const simulatedClosingDate = new Date(`${wib.date}T${env.db.settings.closingTimeWib}:05+07:00`);
      const effectiveNow = now.getTime() >= simulatedClosingDate.getTime() ? now : simulatedClosingDate;
      const evaluated = evaluateClosingAndRollover(env.db, effectiveNow, req.authUser?.displayName ?? 'ADMIN');
      env.db = evaluated.db;
      return { envelope: env, changed: evaluated.changed, result: env.db };
    });
    res.json({ ok: true, snapshot: buildPublicSnapshot(out, true) });
  });

  // Admin: Start New Operational Day (for testing / manual morning reset)
  app.post('/api/admin/new-day', requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
    const out = await mutateEnvelope(async (env) => {
      const currentOp = env.db.settings.operationalDate;
      const nextDateObj = new Date(`${currentOp}T09:00:00+07:00`);
      nextDateObj.setUTCDate(nextDateObj.getUTCDate() + 1);
      const evaluated = evaluateClosingAndRollover(env.db, nextDateObj, req.authUser?.displayName ?? 'ADMIN');
      env.db = evaluated.db;
      return { envelope: env, changed: evaluated.changed, result: env.db };
    });
    res.json({ ok: true, snapshot: buildPublicSnapshot(out, true) });
  });

  // Admin: Download live 7-worksheet Excel/Google Sheets template (.xlsx)
  app.get('/api/admin/download-xlsx', requireRole('ADMIN'), async (_req: AuthenticatedRequest, res) => {
    const env = await readEnvelope();
    const xlsxBuffer = generateBuddyQueueXlsx(env.db);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="BUDDY_QUEUE_Informa_Cilegon.xlsx"',
    );
    res.send(xlsxBuffer);
  });

  // Admin: Download / read Google Apps Script Code.gs
  app.get('/api/admin/download-gas-code', requireRole('ADMIN'), async (_req: AuthenticatedRequest, res) => {
    const gasPath = path.resolve(process.cwd(), 'gas', 'Code.gs');
    try {
      const code = await fs.readFile(gasPath, 'utf8');
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="Code.gs"');
      res.send(code);
    } catch {
      res.status(404).json({ ok: false, error: 'File gas/Code.gs tidak ditemukan.' });
    }
  });

  // Admin: Test & Sync a deployed Google Apps Script Web App URL (SSRF-locked to script.google.com)
  app.post('/api/admin/test-gas', requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
    const rawUrl = typeof req.body?.gasUrl === 'string' ? req.body.gasUrl.trim() : '';
    const secret = typeof req.body?.secret === 'string' ? req.body.secret.trim() : process.env.GAS_SHARED_SECRET ?? '';
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      res.status(400).json({ ok: false, error: 'URL Web App GAS tidak valid.' });
      return;
    }
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'script.google.com') {
      res.status(400).json({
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
        res.status(502).json({
          ok: false,
          error: data.error || `GAS mengembalikan status HTTP ${resp.status}`,
        });
        return;
      }
      res.json({ ok: true, syncedAt: data.syncedAt });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Gagal menghubungi URL GAS.',
      });
    }
  });

  // Vercel Cron Endpoint for 22:10 WIB automatic daily closing (15:10 UTC)
  app.all('/api/cron/daily-closing', async (req, res) => {
    const cronSecret = process.env.CRON_SECRET?.trim();
    if (cronSecret) {
      const auth = req.headers.authorization;
      if (auth !== `Bearer ${cronSecret}`) {
        res.status(401).json({ ok: false, error: 'Unauthorized cron call' });
        return;
      }
    }
    const env = await readEnvelope();
    res.json({
      ok: true,
      systemStatus: env.db.settings.systemStatus,
      reportStatus: env.db.settings.reportStatus,
      operationalDate: env.db.settings.operationalDate,
      serverTimeWib: getWibParts(new Date()).isoWib,
    });
  });

  return app;
}
