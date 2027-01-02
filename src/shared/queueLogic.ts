import type {
  AnnouncementEvent,
  AuditLogEntry,
  BuddyQueueDatabase,
  BuddySessionRecord,
  DailyQueueEntry,
  DailyReportRecord,
  ReminderAccountConfig,
  SmtMasterRecord,
  StandbySlotCode,
  StandbySlotConfig,
  TransactionRecord,
} from '../types/buddyQueue';
import {
  DEFAULT_CHECKIN_RADIUS_METERS,
  DEFAULT_STORE_LATITUDE,
  DEFAULT_STORE_LONGITUDE,
} from '../utils/geofence';
import { buildStationAnnouncementText } from '../utils/voiceText';
import { getWibParts, parseClosingMinutes } from '../utils/wibTime';

export const ROTATION_ORDER: StandbySlotCode[] = ['L1-A', 'L1-B', 'L2-A'];
export const MAX_DAILY_SMT_CAPACITY = 40;

export function makeDailyQueueId(date: string, employeeId: string): string {
  const cleanEmp = String(employeeId ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '');
  return `Q-${date}-${cleanEmp || 'SMT'}`;
}

export const DEFAULT_STANDBY_SLOTS: StandbySlotConfig[] = [
  {
    slotCode: 'L1-A',
    floor: 1,
    entranceName: 'Gate Entrance 1, Floor 1',
    shortLabel: 'Lantai 1 · Pos A',
    active: true,
  },
  {
    slotCode: 'L1-B',
    floor: 1,
    entranceName: 'Gate Entrance 1, Floor 1',
    shortLabel: 'Lantai 1 · Pos B',
    active: true,
  },
  {
    slotCode: 'L2-A',
    floor: 2,
    entranceName: 'Gate Entrance 2, Floor 2',
    shortLabel: 'Lantai 2 · Pos A',
    active: true,
  },
];

export const DEFAULT_REMINDER_ACCOUNT: ReminderAccountConfig = {
  storeName: 'INFORMA CILEGON',
  whatsappNumber: '62817110174',
};

export const DEFAULT_SMT_MASTER: SmtMasterRecord[] = [];

function makeId(prefix: string, seq: number | string, now: Date): string {
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  const ts = now.getTime().toString(36).toUpperCase();
  return `${prefix}-${ts}-${seq}-${rand}`;
}

export function cloneDb(db: BuddyQueueDatabase): BuddyQueueDatabase {
  return JSON.parse(JSON.stringify(db)) as BuddyQueueDatabase;
}

export function createInitialDatabase(
  now: Date = new Date(),
  options?: { seedQueue?: boolean; smtMaster?: SmtMasterRecord[] },
): BuddyQueueDatabase {
  const wib = getWibParts(now);
  const seedQueue = Boolean(options?.seedQueue);
  const sourceMaster = options?.smtMaster ?? DEFAULT_SMT_MASTER;
  const activeSmts = sourceMaster.filter((s) => s.activeStatus === 'ACTIVE');

  const dailyQueue: DailyQueueEntry[] = seedQueue
    ? activeSmts.map((smt, idx) => ({
        queueId: makeDailyQueueId(wib.date, smt.employeeId),
        date: wib.date,
        employeeId: smt.employeeId.trim().toUpperCase(),
        smtName: smt.smtName,
        queueNumber: idx + 1,
        queueStatus: 'WAITING',
        createdAt: wib.isoWib,
        updatedAt: wib.isoWib,
      }))
    : [];

  const firstSmt = dailyQueue[0];
  const initialAnnouncement: AnnouncementEvent[] = firstSmt
    ? [
        {
          eventId: `ANN-${wib.date}-001`,
          sequence: 1,
          employeeId: firstSmt.employeeId,
          smtName: firstSmt.smtName,
          entrance: 'Gate Entrance 1, Floor 1',
          floor: 1,
          standbySlot: 'L1-A',
          message: buildStationAnnouncementText(firstSmt.smtName),
          createdAt: wib.isoWib,
        },
      ]
    : [];

  return {
    settings: {
      storeName: 'Informa Cilegon Center Mall',
      closingTimeWib: '22:10',
      nextDispatchIndex: 0,
      systemStatus: 'OPEN',
      reportStatus: 'IN_PROGRESS',
      operationalDate: wib.date,
      lastClosingTimestamp: null,
      storeLatitude: DEFAULT_STORE_LATITUDE,
      storeLongitude: DEFAULT_STORE_LONGITUDE,
      checkInRadiusMeters: DEFAULT_CHECKIN_RADIUS_METERS,
      slots: cloneDbSlots(DEFAULT_STANDBY_SLOTS),
    },
    smtMaster: JSON.parse(JSON.stringify(sourceMaster)) as SmtMasterRecord[],
    reminderAccount: { ...DEFAULT_REMINDER_ACCOUNT },
    reminderLogs: [],
    smtSalesMtd: [],
    dailyQueue,
    buddySessions: [],
    transactions: [],
    dailyReports: [],
    auditLog: [
      {
        id: makeId('AUD', 1, now),
        timestamp: wib.isoWib,
        user: 'SYSTEM',
        action: 'INITIALIZE_DAILY_QUEUE',
        previousValue: 'NONE',
        newValue: `Date=${wib.date}, SMT=${dailyQueue.length}, Rotation=L1-A`,
      },
    ],
    announcements: initialAnnouncement,
    processedOpIds: [],
    nextQueueSequence: dailyQueue.length + 1,
    announcementSequence: initialAnnouncement.length + 1,
    stateVersion: 1,
  };
}

function cloneDbSlots(slots: StandbySlotConfig[]): StandbySlotConfig[] {
  return slots.map((s) => ({ ...s }));
}

export function getWaitingQueue(db: BuddyQueueDatabase): DailyQueueEntry[] {
  return db.dailyQueue
    .filter((q) => q.date === db.settings.operationalDate && q.queueStatus === 'WAITING')
    .sort((a, b) => a.queueNumber - b.queueNumber || a.createdAt.localeCompare(b.createdAt));
}

export function getActiveSessions(db: BuddyQueueDatabase, date?: string): BuddySessionRecord[] {
  const targetDate = date ?? db.settings.operationalDate;
  return db.buddySessions.filter(
    (s) => s.date === targetDate && s.sessionStatus === 'ACTIVE',
  );
}

/**
 * Finds the next available standby slot using the persistent next_dispatch_index pointer
 * in strict fixed rotation: L1-A -> L1-B -> L2-A -> L1-A.
 */
export function selectNextAvailableSlot(
  db: BuddyQueueDatabase,
): { slot: StandbySlotConfig; slotIndex: number; nextIndex: number } | null {
  const activeSessions = getActiveSessions(db);
  const occupiedSlots = new Set(activeSessions.map((s) => s.standbySlot));
  const enabledSlots = db.settings.slots.filter((s) => s.active);

  if (enabledSlots.length === 0) return null;

  const totalOrder = ROTATION_ORDER.length;
  const startIdx = ((db.settings.nextDispatchIndex % totalOrder) + totalOrder) % totalOrder;

  for (let offset = 0; offset < totalOrder; offset++) {
    const idx = (startIdx + offset) % totalOrder;
    const slotCode = ROTATION_ORDER[idx];
    const slotConfig = enabledSlots.find((s) => s.slotCode === slotCode);
    if (!slotConfig) continue;
    if (!occupiedSlots.has(slotCode)) {
      return {
        slot: slotConfig,
        slotIndex: idx,
        nextIndex: (idx + 1) % totalOrder,
      };
    }
  }

  return null;
}

export function previewNextSlotCode(db: BuddyQueueDatabase): StandbySlotCode | null {
  const found = selectNextAvailableSlot(db);
  return found ? found.slot.slotCode : null;
}

function appendAudit(
  db: BuddyQueueDatabase,
  user: string,
  action: string,
  previousValue: string,
  newValue: string,
  now: Date,
): void {
  const wib = getWibParts(now);
  const entry: AuditLogEntry = {
    id: makeId('AUD', db.auditLog.length + 1, now),
    timestamp: wib.isoWib,
    user,
    action,
    previousValue,
    newValue,
  };
  db.auditLog.unshift(entry);
  if (db.auditLog.length > 500) {
    db.auditLog.length = 500;
  }
}

function createPromotionAnnouncement(
  db: BuddyQueueDatabase,
  nextWaiting: DailyQueueEntry | undefined,
  now: Date,
): void {
  if (!nextWaiting) return;
  const preview = selectNextAvailableSlot(db);
  const targetSlot = preview?.slot ?? db.settings.slots[db.settings.nextDispatchIndex % 3] ?? DEFAULT_STANDBY_SLOTS[0];
  const wib = getWibParts(now);
  const seq = db.announcementSequence++;
  const event: AnnouncementEvent = {
    eventId: `ANN-${wib.date}-${String(seq).padStart(4, '0')}`,
    sequence: seq,
    employeeId: nextWaiting.employeeId,
    smtName: nextWaiting.smtName,
    entrance: targetSlot.entranceName,
    floor: targetSlot.floor,
    standbySlot: targetSlot.slotCode,
    message: buildStationAnnouncementText(nextWaiting.smtName),
    createdAt: wib.isoWib,
  };
  db.announcements.unshift(event);
  if (db.announcements.length > 50) {
    db.announcements.length = 50;
  }
}

export function buildDailyReportForDate(
  db: BuddyQueueDatabase,
  date: string,
  closingTimestamp: string,
  finalStatus: 'PENDING_RECONCILIATION' | 'FINALIZED',
): DailyReportRecord {
  const sessions = db.buddySessions.filter((s) => s.date === date);
  const completedSessions = sessions.filter((s) => s.sessionStatus === 'COMPLETED');
  const unfinishedSessions = sessions.filter(
    (s) => s.sessionStatus === 'ACTIVE' || s.sessionStatus === 'UNFINISHED',
  );
  const successSessions = completedSessions.filter((s) => s.transactionStatus === 'SUCCESS');
  const noTxSessions = completedSessions.filter((s) => s.transactionStatus === 'NO_TRANSACTION');
  const dayTxs = db.transactions.filter((t) => t.date === date);
  const totalSales = dayTxs.reduce((sum, t) => sum + t.transactionValue, 0);
  const totalFpro = successSessions.reduce((sum, s) => sum + (s.fproCount ?? 0), 0);
  const totalComser = successSessions.reduce((sum, s) => sum + (s.comserValue ?? 0), 0);
  const totalPendingValue = noTxSessions.reduce((sum, s) => sum + (s.pendingValue ?? 0), 0);
  const avgDuration =
    completedSessions.length > 0
      ? Math.round(
          completedSessions.reduce((sum, s) => sum + s.durationSeconds, 0) /
            completedSessions.length,
        )
      : 0;
  const distinctSmts = new Set(
    db.dailyQueue.filter((q) => q.date === date).map((q) => q.employeeId),
  );

  return {
    date,
    totalSmt: distinctSmts.size,
    totalBuddy: completedSessions.length,
    successfulTransactions: successSessions.length,
    noTransactions: noTxSessions.length,
    unfinishedSessions: unfinishedSessions.length,
    totalSales,
    totalFpro,
    totalComser,
    totalPendingValue,
    averageDurationSeconds: avgDuration,
    closingTime: closingTimestamp,
    reportStatus: finalStatus,
  };
}

function upsertDailyReport(db: BuddyQueueDatabase, report: DailyReportRecord): void {
  const idx = db.dailyReports.findIndex((r) => r.date === report.date);
  if (idx >= 0) {
    db.dailyReports[idx] = report;
  } else {
    db.dailyReports.unshift(report);
  }
}

export interface MutationResult<T = unknown> {
  ok: boolean;
  db: BuddyQueueDatabase;
  error?: string;
  code?: string;
  idempotentReplay?: boolean;
  data?: T;
}

function recordOpId(db: BuddyQueueDatabase, opId?: string): void {
  if (!opId) return;
  db.processedOpIds.push(opId);
  if (db.processedOpIds.length > 1000) {
    db.processedOpIds = db.processedOpIds.slice(-500);
  }
}

/**
 * Evaluates 22:10 WIB closing policy & operational day rollover.
 * Safe and idempotent to call before every read/write and via Vercel Cron.
 */
export function evaluateClosingAndRollover(
  inputDb: BuddyQueueDatabase,
  now: Date = new Date(),
  actor = 'SYSTEM_CLOCK',
): { db: BuddyQueueDatabase; changed: boolean } {
  const db = cloneDb(inputDb);
  const wib = getWibParts(now);
  let changed = false;

  // 1. Operational Day Rollover (new calendar day in Asia/Jakarta)
  if (wib.date > db.settings.operationalDate) {
    const prevDate = db.settings.operationalDate;
    // Mark any leftover active sessions from previous day as UNFINISHED so history is preserved
    for (const session of db.buddySessions) {
      if (session.date === prevDate && session.sessionStatus === 'ACTIVE') {
        session.sessionStatus = 'UNFINISHED';
        session.endTime = wib.isoWib;
        session.notes = (session.notes ? `${session.notes} | ` : '') + 'Auto-marked UNFINISHED on day rollover';
      }
    }

    // Finalize previous day's report if not finalized yet
    const prevExisting = db.dailyReports.find((r) => r.date === prevDate);
    if (!prevExisting || prevExisting.reportStatus !== 'FINALIZED') {
      const hasUnfinished = db.buddySessions.some(
        (s) => s.date === prevDate && s.sessionStatus === 'UNFINISHED',
      );
      const report = buildDailyReportForDate(
        db,
        prevDate,
        db.settings.lastClosingTimestamp ?? wib.isoWib,
        hasUnfinished ? 'PENDING_RECONCILIATION' : 'FINALIZED',
      );
      upsertDailyReport(db, report);
    }

    // Freeze old day's waiting/paused queue entries without deleting history
    for (const q of db.dailyQueue) {
      if (q.date === prevDate && (q.queueStatus === 'WAITING' || q.queueStatus === 'PAUSED')) {
        q.queueStatus = 'FROZEN';
        q.updatedAt = wib.isoWib;
      }
    }

    // Every new day starts with an empty queue — populated strictly as SMTs log in with GPS & Password
    db.nextQueueSequence = 1;
    db.settings.operationalDate = wib.date;
    db.settings.nextDispatchIndex = 0; // Reset rotation to L1-A
    db.settings.systemStatus = 'OPEN';
    db.settings.reportStatus = 'IN_PROGRESS';
    db.settings.lastClosingTimestamp = null;

    appendAudit(
      db,
      actor,
      'DAILY_ROLLOVER_NEW_DAY',
      prevDate,
      `${wib.date} (Rotation reset to L1-A, queue starts empty awaiting GPS+Password login)`,
      now,
    );
    db.stateVersion += 1;
    changed = true;
  }

  // 2. Same-Day 22:10 WIB Finish Closing Policy
  const closingMins = parseClosingMinutes(db.settings.closingTimeWib);
  if (wib.minutesOfDay >= closingMins && db.settings.operationalDate === wib.date) {
    // Freeze any waiting or paused queue entries
    for (const q of db.dailyQueue) {
      if (q.date === wib.date && (q.queueStatus === 'WAITING' || q.queueStatus === 'PAUSED')) {
        q.queueStatus = 'FROZEN';
        q.updatedAt = wib.isoWib;
        changed = true;
      }
    }

    const activeNow = getActiveSessions(db, wib.date);
    if (activeNow.length > 0) {
      if (db.settings.systemStatus !== 'CLOSING') {
        const prev = db.settings.systemStatus;
        db.settings.systemStatus = 'CLOSING';
        db.settings.reportStatus = 'PENDING_RECONCILIATION';
        db.settings.lastClosingTimestamp = db.settings.lastClosingTimestamp ?? wib.isoWib;
        appendAudit(
          db,
          actor,
          'DAILY_CLOSING_INITIATED',
          prev,
          `CLOSING (${activeNow.length} active buddy sessions still running)`,
          now,
        );
        changed = true;
      }
    } else {
      // Zero active sessions remaining -> Finalize Daily Report once and set CLOSED
      const alreadyFinalized = db.dailyReports.some(
        (r) => r.date === wib.date && r.reportStatus === 'FINALIZED',
      );
      if (db.settings.systemStatus !== 'CLOSED' || !alreadyFinalized) {
        const prev = db.settings.systemStatus;
        const closeTs = db.settings.lastClosingTimestamp ?? wib.isoWib;
        db.settings.systemStatus = 'CLOSED';
        db.settings.reportStatus = 'FINALIZED';
        db.settings.lastClosingTimestamp = closeTs;
        const finalReport = buildDailyReportForDate(db, wib.date, closeTs, 'FINALIZED');
        upsertDailyReport(db, finalReport);
        appendAudit(
          db,
          actor,
          'DAILY_CLOSING_FINALIZED',
          prev,
          `CLOSED (Total Buddy=${finalReport.totalBuddy}, Sales=${finalReport.totalSales})`,
          now,
        );
        changed = true;
      }
    }
  }

  if (changed) {
    db.stateVersion += 1;
  }
  return { db, changed };
}

/**
 * Starts a buddy session for the front eligible SMT in the global FIFO queue.
 * Enforces: 22:10 WIB cutoff, front-of-queue FIFO, no duplicate active session,
 * fixed L1-A -> L1-B -> L2-A rotation, and atomic opId idempotency.
 */
export function startBuddySession(
  inputDb: BuddyQueueDatabase,
  params: {
    employeeId: string;
    actor: string;
    opId?: string;
    allowAdminOverride?: boolean;
    now?: Date;
  },
): MutationResult<BuddySessionRecord> & {
  nextWaitingSmt?: DailyQueueEntry;
  nextTargetSlot?: StandbySlotConfig;
} {
  const now = params.now ?? new Date();
  const { db } = evaluateClosingAndRollover(inputDb, now, params.actor);
  const wib = getWibParts(now);

  if (params.opId && db.processedOpIds.includes(params.opId)) {
    const existing = db.buddySessions.find(
      (s) => s.date === db.settings.operationalDate && s.employeeId === params.employeeId && s.sessionStatus === 'ACTIVE',
    );
    return { ok: true, db, idempotentReplay: true, data: existing };
  }

  // Backend WIB closing enforcement
  const closingMins = parseClosingMinutes(db.settings.closingTimeWib);
  if (db.settings.systemStatus !== 'OPEN' || wib.minutesOfDay >= closingMins) {
    return {
      ok: false,
      db,
      code: 'STORE_CLOSING',
      error: `Pendaftaran buddy ditutup setelah pukul ${db.settings.closingTimeWib} WIB.`,
    };
  }

  // Prevent SMT with active buddy session from starting another
  const activeSessions = getActiveSessions(db);
  if (activeSessions.some((s) => s.employeeId === params.employeeId)) {
    return {
      ok: false,
      db,
      code: 'ALREADY_IN_BUDDY',
      error: 'SMT sedang memiliki sesi buddy aktif dan tidak dapat memulai sesi ganda.',
    };
  }

  // Flexible floor mode: any ACTIVE logged-in SMT may press Buddy without waiting for #1.
  // If they reopened the link via persistent 1x login and aren't in today's dailyQueue yet, auto-register them.
  const normalizedEmpId = params.employeeId.trim().toUpperCase();
  const waiting = getWaitingQueue(db);
  let targetEntry = waiting.find((w) => w.employeeId.trim().toUpperCase() === normalizedEmpId);
  let isOverride = false;

  if (!targetEntry) {
    const pausedOrFrozen = db.dailyQueue.find(
      (q) =>
        q.date === db.settings.operationalDate &&
        q.employeeId.trim().toUpperCase() === normalizedEmpId &&
        q.queueStatus !== 'OFFLINE',
    );
    if (pausedOrFrozen && pausedOrFrozen.queueStatus === 'PAUSED') {
      pausedOrFrozen.queueStatus = 'WAITING';
      pausedOrFrozen.updatedAt = wib.isoWib;
      targetEntry = pausedOrFrozen;
    } else if (pausedOrFrozen && pausedOrFrozen.queueStatus === 'FROZEN') {
      return {
        ok: false,
        db,
        code: 'STORE_CLOSING',
        error: `Antrian sedang dibekukan setelah pukul ${db.settings.closingTimeWib} WIB.`,
      };
    } else if (!pausedOrFrozen) {
      const smtRecord = db.smtMaster.find(
        (s) => s.employeeId.trim().toUpperCase() === normalizedEmpId && s.activeStatus === 'ACTIVE',
      );
      if (!smtRecord) {
        return {
          ok: false,
          db,
          code: 'SMT_NOT_FOUND',
          error: 'SMT aktif tidak ditemukan di SMT_MASTER.',
        };
      }
      const maxQueueNum = db.dailyQueue
        .filter((q) => q.date === db.settings.operationalDate)
        .reduce((max, q) => Math.max(max, q.queueNumber), 0);
      if (db.nextQueueSequence <= maxQueueNum) {
        db.nextQueueSequence = maxQueueNum + 1;
      }
      const seq = db.nextQueueSequence++;
      const newEntry: DailyQueueEntry = {
        queueId: makeDailyQueueId(db.settings.operationalDate, smtRecord.employeeId),
        date: db.settings.operationalDate,
        employeeId: smtRecord.employeeId.trim().toUpperCase(),
        smtName: smtRecord.smtName,
        queueNumber: seq,
        queueStatus: 'WAITING',
        createdAt: wib.isoWib,
        updatedAt: wib.isoWib,
      };
      db.dailyQueue.push(newEntry);
      targetEntry = newEntry;
    } else {
      return {
        ok: false,
        db,
        code: 'NOT_IN_QUEUE',
        error: 'SMT tidak ditemukan dalam daftar antrian WAITING hari ini.',
      };
    }
  }

  if (waiting[0] && waiting[0].employeeId !== targetEntry.employeeId && params.allowAdminOverride) {
    isOverride = true;
  }

  // Select next standby slot in fixed rotation: L1-A -> L1-B -> L2-A -> L1-A
  const assignment = selectNextAvailableSlot(db);
  if (!assignment) {
    return {
      ok: false,
      db,
      code: 'ALL_SLOTS_FULL',
      error: 'Semua 3 posisi standby (L1-A, L1-B, L2-A) sedang terisi.',
    };
  }

  const prevDispatchIdx = db.settings.nextDispatchIndex;
  targetEntry.queueStatus = 'BUDDY';
  targetEntry.updatedAt = wib.isoWib;

  const session: BuddySessionRecord = {
    sessionId: makeId('SES', db.buddySessions.length + 1, now),
    date: db.settings.operationalDate,
    employeeId: targetEntry.employeeId,
    smtName: targetEntry.smtName,
    entrance: assignment.slot.entranceName,
    standbySlot: assignment.slot.slotCode,
    startTime: wib.isoWib,
    endTime: null,
    durationSeconds: 0,
    sessionStatus: 'ACTIVE',
    transactionStatus: 'PENDING',
    transactionValue: 0,
    fproCount: 0,
    comserValue: 0,
    pendingValue: 0,
  };

  db.buddySessions.unshift(session);
  db.settings.nextDispatchIndex = assignment.nextIndex;

  // Promote next waiting SMT & compute target slot for automatic WhatsApp reminder
  const updatedWaiting = getWaitingQueue(db);
  const nextWaitingSmt = updatedWaiting[0];
  const nextSlotPreview = selectNextAvailableSlot(db);
  const nextTargetSlot =
    nextSlotPreview?.slot ??
    db.settings.slots[db.settings.nextDispatchIndex % 3] ??
    DEFAULT_STANDBY_SLOTS[0];
  createPromotionAnnouncement(db, nextWaitingSmt, now);

  recordOpId(db, params.opId);
  appendAudit(
    db,
    params.actor,
    isOverride ? 'ADMIN_OVERRIDE_START_BUDDY' : 'START_BUDDY_SESSION',
    `Queue#${targetEntry.queueNumber}, nextIdx=${prevDispatchIdx}`,
    `Slot=${assignment.slot.slotCode}, Session=${session.sessionId}, nextIdx=${assignment.nextIndex}${isOverride ? ' (ADMIN_OVERRIDE)' : ''}`,
    now,
  );
  db.stateVersion += 1;

  return { ok: true, db, data: session, nextWaitingSmt, nextTargetSlot };
}

/**
 * Completes an active buddy session with either TRANSAKSI BERHASIL or TIDAK ADA TRANSAKSI.
 * Returns SMT to the tail of the waiting queue (if system is OPEN), or triggers final closing if CLOSING and 0 active remain.
 */
export function completeBuddySession(
  inputDb: BuddyQueueDatabase,
  params: {
    sessionId: string;
    outcome: 'SUCCESS' | 'NO_TRANSACTION';
    transactionValue?: number;
    fproCount?: number;
    comserValue?: number;
    pendingValue?: number;
    pendingReason?: string;
    actor: string;
    opId?: string;
    now?: Date;
  },
): MutationResult<{ session: BuddySessionRecord; transaction?: TransactionRecord }> {
  const now = params.now ?? new Date();
  const db = cloneDb(inputDb);
  const wib = getWibParts(now);

  if (params.opId && db.processedOpIds.includes(params.opId)) {
    const existingSession = db.buddySessions.find((s) => s.sessionId === params.sessionId);
    const existingTx = db.transactions.find((t) => t.sessionId === params.sessionId);
    if (existingSession) {
      return {
        ok: true,
        db,
        idempotentReplay: true,
        data: { session: existingSession, transaction: existingTx },
      };
    }
  }

  const session = db.buddySessions.find((s) => s.sessionId === params.sessionId);
  if (!session) {
    return { ok: false, db, code: 'SESSION_NOT_FOUND', error: 'Sesi buddy tidak ditemukan.' };
  }

  // Idempotent guard against duplicate submission across devices
  if (session.sessionStatus !== 'ACTIVE' && session.sessionStatus !== 'UNFINISHED') {
    const existingTx = db.transactions.find((t) => t.sessionId === session.sessionId);
    return {
      ok: true,
      db,
      idempotentReplay: true,
      data: { session, transaction: existingTx },
    };
  }

  const txVal = Number(params.transactionValue ?? 0);
  const fproCount = Math.max(0, Math.round(Number(params.fproCount ?? 0) || 0));
  const comserValue = Math.max(0, Math.round(Number(params.comserValue ?? 0) || 0));
  const pendingValue = Math.max(0, Math.round(Number(params.pendingValue ?? 0) || 0));
  const pendingReason = String(params.pendingReason ?? '').trim();

  if (params.outcome === 'SUCCESS' && (!Number.isFinite(txVal) || txVal <= 0)) {
    return {
      ok: false,
      db,
      code: 'INVALID_TRANSACTION_AMOUNT',
      error: 'Value transaksi harus lebih besar dari Rp 0 untuk Transaksi Berhasil.',
    };
  }

  if (params.outcome === 'NO_TRANSACTION' && !pendingReason) {
    return {
      ok: false,
      db,
      code: 'MISSING_PENDING_REASON',
      error: 'Reason / alasan wajib diisi untuk status Pending / Tidak Transaksi.',
    };
  }

  const startMs = Date.parse(session.startTime);
  const endMs = now.getTime();
  const durationSeconds = Number.isFinite(startMs)
    ? Math.max(1, Math.round((endMs - startMs) / 1000))
    : 0;

  session.endTime = wib.isoWib;
  session.durationSeconds = durationSeconds;
  session.sessionStatus = 'COMPLETED';
  session.transactionStatus = params.outcome;
  if (params.outcome === 'SUCCESS') {
    session.transactionValue = Math.round(txVal);
    session.fproCount = fproCount;
    session.comserValue = comserValue;
    session.pendingValue = 0;
    session.pendingReason = undefined;
  } else {
    session.transactionValue = 0;
    session.fproCount = 0;
    session.comserValue = 0;
    session.pendingValue = pendingValue;
    session.pendingReason = pendingReason;
    session.notes = pendingReason;
  }

  let createdTx: TransactionRecord | undefined;
  if (params.outcome === 'SUCCESS') {
    // Prevent duplicate transaction record for the same sessionId
    const alreadyHasTx = db.transactions.some((t) => t.sessionId === session.sessionId);
    if (!alreadyHasTx) {
      createdTx = {
        transactionId: makeId('TRX', db.transactions.length + 1, now),
        sessionId: session.sessionId,
        date: session.date,
        employeeId: session.employeeId,
        smtName: session.smtName,
        transactionValue: session.transactionValue,
        fproCount: session.fproCount,
        comserValue: session.comserValue,
        transactionTime: wib.isoWib,
        entrance: session.entrance,
        standbySlot: session.standbySlot,
      };
      db.transactions.unshift(createdTx);
    }
  }

  // Re-enter SMT to tail of daily queue if operational status is OPEN and before closing time
  const closingMins = parseClosingMinutes(db.settings.closingTimeWib);
  const isSameDayAndOpen =
    session.date === db.settings.operationalDate &&
    db.settings.systemStatus === 'OPEN' &&
    wib.minutesOfDay < closingMins;

  const existingQueueRow = db.dailyQueue.find(
    (q) => q.date === db.settings.operationalDate && q.employeeId === session.employeeId,
  );

  if (isSameDayAndOpen) {
    const maxQueueNum = db.dailyQueue
      .filter((q) => q.date === db.settings.operationalDate)
      .reduce((max, q) => Math.max(max, q.queueNumber), 0);
    if (db.nextQueueSequence <= maxQueueNum) {
      db.nextQueueSequence = maxQueueNum + 1;
    }
    const newSeq = db.nextQueueSequence++;
    if (existingQueueRow) {
      existingQueueRow.queueId = makeDailyQueueId(db.settings.operationalDate, session.employeeId);
      existingQueueRow.queueNumber = newSeq;
      existingQueueRow.queueStatus = 'WAITING';
      existingQueueRow.updatedAt = wib.isoWib;
    } else {
      db.dailyQueue.push({
        queueId: makeDailyQueueId(db.settings.operationalDate, session.employeeId),
        date: db.settings.operationalDate,
        employeeId: session.employeeId.trim().toUpperCase(),
        smtName: session.smtName,
        queueNumber: newSeq,
        queueStatus: 'WAITING',
        createdAt: wib.isoWib,
        updatedAt: wib.isoWib,
      });
    }
  } else if (existingQueueRow) {
    existingQueueRow.queueStatus = 'FROZEN';
    existingQueueRow.updatedAt = wib.isoWib;
  }

  recordOpId(db, params.opId);
  appendAudit(
    db,
    params.actor,
    params.outcome === 'SUCCESS' ? 'COMPLETE_BUDDY_SALE' : 'COMPLETE_BUDDY_NO_SALE',
    `Session=${session.sessionId} ACTIVE`,
    params.outcome === 'SUCCESS'
      ? `Status=COMPLETED, Outcome=SUCCESS, Value=${session.transactionValue}, Fpro=${fproCount}, Comser=${comserValue}, Duration=${durationSeconds}s`
      : `Status=COMPLETED, Outcome=NO_TRANSACTION, PendingValue=${pendingValue}, Reason=${pendingReason}, Duration=${durationSeconds}s`,
    now,
  );

  // Re-evaluate closing policy in case this was the last active session during CLOSING!
  const evaluated = evaluateClosingAndRollover(db, now, params.actor);
  evaluated.db.stateVersion += 1;

  return {
    ok: true,
    db: evaluated.db,
    data: { session, transaction: createdTx },
  };
}

export function togglePauseSmt(
  inputDb: BuddyQueueDatabase,
  params: {
    employeeId: string;
    action: 'PAUSE' | 'RESUME';
    actor: string;
    now?: Date;
  },
): MutationResult<DailyQueueEntry> {
  const now = params.now ?? new Date();
  const { db } = evaluateClosingAndRollover(inputDb, now, params.actor);
  const wib = getWibParts(now);

  if (db.settings.systemStatus !== 'OPEN') {
    return {
      ok: false,
      db,
      code: 'STORE_CLOSING',
      error: 'Antrian sedang dibekukan karena status operasional CLOSING/CLOSED.',
    };
  }

  const row = db.dailyQueue.find(
    (q) => q.date === db.settings.operationalDate && q.employeeId === params.employeeId,
  );
  if (!row) {
    return { ok: false, db, code: 'NOT_IN_QUEUE', error: 'SMT tidak ditemukan di antrian hari ini.' };
  }

  if (row.queueStatus === 'BUDDY') {
    return {
      ok: false,
      db,
      code: 'ACTIVE_BUDDY',
      error: 'Tidak dapat pause/resume saat SMT sedang dalam sesi buddy aktif.',
    };
  }

  const prev = row.queueStatus;
  if (params.action === 'PAUSE') {
    if (row.queueStatus === 'PAUSED') return { ok: true, db, data: row };
    row.queueStatus = 'PAUSED';
    row.updatedAt = wib.isoWib;
    const waiting = getWaitingQueue(db);
    if (waiting[0]) {
      createPromotionAnnouncement(db, waiting[0], now);
    }
  } else {
    if (row.queueStatus === 'WAITING') return { ok: true, db, data: row };
    row.queueStatus = 'WAITING';
    row.updatedAt = wib.isoWib;
  }

  appendAudit(db, params.actor, `SMT_${params.action}`, `${row.employeeId}:${prev}`, `${row.employeeId}:${row.queueStatus}`, now);
  db.stateVersion += 1;
  return { ok: true, db, data: row };
}

export function cancelBuddySession(
  inputDb: BuddyQueueDatabase,
  params: {
    sessionId: string;
    reason: string;
    actor: string;
    now?: Date;
  },
): MutationResult<BuddySessionRecord> {
  const now = params.now ?? new Date();
  const db = cloneDb(inputDb);
  const wib = getWibParts(now);

  const session = db.buddySessions.find((s) => s.sessionId === params.sessionId);
  if (!session) {
    return { ok: false, db, code: 'SESSION_NOT_FOUND', error: 'Sesi buddy tidak ditemukan.' };
  }
  if (session.sessionStatus !== 'ACTIVE' && session.sessionStatus !== 'UNFINISHED') {
    return { ok: false, db, code: 'ALREADY_CLOSED', error: 'Sesi sudah selesai atau dibatalkan.' };
  }

  const startMs = Date.parse(session.startTime);
  session.endTime = wib.isoWib;
  session.durationSeconds = Number.isFinite(startMs) ? Math.max(0, Math.round((now.getTime() - startMs) / 1000)) : 0;
  session.sessionStatus = 'CANCELLED';
  session.transactionStatus = 'NO_TRANSACTION';
  session.notes = params.reason || 'Dibatalkan oleh Supervisor/Admin';

  // Return SMT to queue if OPEN (preserving original priority or tail based on policy -> return to front/waiting if cancelled immediately? Let's restore WAITING at their existing queueNumber if still open)
  const queueRow = db.dailyQueue.find(
    (q) => q.date === db.settings.operationalDate && q.employeeId === session.employeeId,
  );
  if (queueRow) {
    queueRow.queueStatus = db.settings.systemStatus === 'OPEN' ? 'WAITING' : 'FROZEN';
    queueRow.updatedAt = wib.isoWib;
  }

  appendAudit(
    db,
    params.actor,
    'CANCEL_BUDDY_SESSION',
    `Session=${session.sessionId} ACTIVE`,
    `CANCELLED (${session.notes})`,
    now,
  );
  const evaluated = evaluateClosingAndRollover(db, now, params.actor);
  evaluated.db.stateVersion += 1;
  return { ok: true, db: evaluated.db, data: session };
}

export function correctTransactionRecord(
  inputDb: BuddyQueueDatabase,
  params: {
    transactionId: string;
    newValue: number;
    reason: string;
    actor: string;
    now?: Date;
  },
): MutationResult<TransactionRecord> {
  const now = params.now ?? new Date();
  const db = cloneDb(inputDb);
  const tx = db.transactions.find((t) => t.transactionId === params.transactionId);
  if (!tx) {
    return { ok: false, db, code: 'TX_NOT_FOUND', error: 'Transaksi tidak ditemukan.' };
  }
  if (!Number.isFinite(params.newValue) || params.newValue <= 0) {
    return { ok: false, db, code: 'INVALID_AMOUNT', error: 'Nilai transaksi koreksi harus lebih dari 0.' };
  }

  const prevVal = tx.transactionValue;
  tx.transactionValue = Math.round(params.newValue);
  const session = db.buddySessions.find((s) => s.sessionId === tx.sessionId);
  if (session) {
    session.transactionValue = tx.transactionValue;
  }

  // Update daily report if one already exists for that date
  const existingReport = db.dailyReports.find((r) => r.date === tx.date);
  if (existingReport) {
    const updated = buildDailyReportForDate(db, tx.date, existingReport.closingTime, existingReport.reportStatus === 'FINALIZED' ? 'FINALIZED' : 'PENDING_RECONCILIATION');
    upsertDailyReport(db, updated);
  }

  appendAudit(
    db,
    params.actor,
    'MANUAL_TRANSACTION_CORRECTION',
    `${tx.transactionId}:${prevVal}`,
    `${tx.transactionId}:${tx.transactionValue} (${params.reason || 'Koreksi Admin'})`,
    now,
  );
  db.stateVersion += 1;
  return { ok: true, db, data: tx };
}

export function registerSmtToQueue(
  inputDb: BuddyQueueDatabase,
  params: {
    employeeId: string;
    actor: string;
    now?: Date;
  },
): MutationResult<DailyQueueEntry> {
  const now = params.now ?? new Date();
  const { db } = evaluateClosingAndRollover(inputDb, now, params.actor);
  const wib = getWibParts(now);

  if (db.settings.systemStatus !== 'OPEN') {
    return { ok: false, db, code: 'STORE_CLOSING', error: 'Tidak dapat menambah antrian saat status operasional CLOSING/CLOSED.' };
  }

  const normalizedEmpId = params.employeeId.trim().toUpperCase();
  const smt = db.smtMaster.find(
    (s) => s.employeeId.trim().toUpperCase() === normalizedEmpId && s.activeStatus === 'ACTIVE',
  );
  if (!smt) {
    return { ok: false, db, code: 'SMT_NOT_FOUND', error: 'SMT aktif tidak ditemukan di SMT_MASTER.' };
  }

  const canonicalEmpId = smt.employeeId.trim().toUpperCase();
  const alreadyQueued = db.dailyQueue.find(
    (q) =>
      q.date === db.settings.operationalDate &&
      q.employeeId.trim().toUpperCase() === canonicalEmpId &&
      q.queueStatus !== 'OFFLINE',
  );
  if (alreadyQueued) {
    return { ok: false, db, code: 'DUPLICATE_QUEUE', error: `${smt.smtName} sudah terdaftar di antrian hari ini.` };
  }

  const maxQueueNum = db.dailyQueue
    .filter((q) => q.date === db.settings.operationalDate)
    .reduce((max, q) => Math.max(max, q.queueNumber), 0);
  if (db.nextQueueSequence <= maxQueueNum) {
    db.nextQueueSequence = maxQueueNum + 1;
  }
  const seq = db.nextQueueSequence++;
  const entry: DailyQueueEntry = {
    queueId: makeDailyQueueId(db.settings.operationalDate, canonicalEmpId),
    date: db.settings.operationalDate,
    employeeId: canonicalEmpId,
    smtName: smt.smtName,
    queueNumber: seq,
    queueStatus: 'WAITING',
    createdAt: wib.isoWib,
    updatedAt: wib.isoWib,
  };
  db.dailyQueue.push(entry);
  appendAudit(db, params.actor, 'REGISTER_SMT_TO_QUEUE', 'NONE', `${entry.employeeId}#${seq}`, now);
  db.stateVersion += 1;
  return { ok: true, db, data: entry };
}

export function moveQueueEntry(
  inputDb: BuddyQueueDatabase,
  params: {
    employeeId: string;
    direction: 'UP' | 'DOWN' | 'TAIL';
    actor: string;
    now?: Date;
  },
): MutationResult<DailyQueueEntry[]> {
  const now = params.now ?? new Date();
  const db = cloneDb(inputDb);
  const wib = getWibParts(now);
  const waiting = getWaitingQueue(db);
  const idx = waiting.findIndex((q) => q.employeeId === params.employeeId);
  if (idx < 0) {
    return { ok: false, db, code: 'NOT_WAITING', error: 'Hanya SMT dengan status WAITING yang dapat diubah urutannya.' };
  }

  if (params.direction === 'TAIL') {
    const target = waiting[idx];
    const oldNum = target.queueNumber;
    target.queueNumber = db.nextQueueSequence++;
    target.updatedAt = wib.isoWib;
    appendAudit(db, params.actor, 'QUEUE_MOVE_TAIL', `${target.employeeId}#${oldNum}`, `${target.employeeId}#${target.queueNumber}`, now);
  } else {
    const swapIdx = params.direction === 'UP' ? idx - 1 : idx + 1;
    if (swapIdx >= 0 && swapIdx < waiting.length) {
      const a = waiting[idx];
      const b = waiting[swapIdx];
      const tempNum = a.queueNumber;
      a.queueNumber = b.queueNumber;
      b.queueNumber = tempNum;
      a.updatedAt = wib.isoWib;
      b.updatedAt = wib.isoWib;
      appendAudit(db, params.actor, `QUEUE_SWAP_${params.direction}`, `${a.employeeId}<->${b.employeeId}`, `${a.employeeId}#${a.queueNumber}`, now);
    }
  }

  const updatedWaiting = getWaitingQueue(db);
  if (updatedWaiting[0]) {
    createPromotionAnnouncement(db, updatedWaiting[0], now);
  }
  db.stateVersion += 1;
  return { ok: true, db, data: updatedWaiting };
}
