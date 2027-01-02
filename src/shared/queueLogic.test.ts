import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cancelBuddySession,
  completeBuddySession,
  createInitialDatabase,
  evaluateClosingAndRollover,
  getActiveSessions,
  getWaitingQueue,
  startBuddySession,
} from './queueLogic';

import type { SmtMasterRecord } from '../types/buddyQueue';

const TEST_SMT_FIXTURE: SmtMasterRecord[] = [
  { employeeId: 'SMT-101', smtName: 'Test SMT 1', photoUrl: '', activeStatus: 'ACTIVE', role: 'LEAD_SMT', specialty: 'Living' },
  { employeeId: 'SMT-102', smtName: 'Test SMT 2', photoUrl: '', activeStatus: 'ACTIVE', role: 'SENIOR_SMT', specialty: 'Dining' },
  { employeeId: 'SMT-103', smtName: 'Test SMT 3', photoUrl: '', activeStatus: 'ACTIVE', role: 'SMT', specialty: 'Mattress' },
  { employeeId: 'SMT-104', smtName: 'Test SMT 4', photoUrl: '', activeStatus: 'ACTIVE', role: 'SMT', specialty: 'Decor' },
];

// Helper to create a UTC Date matching a specific Asia/Jakarta (UTC+7) wall time
function wibDate(dateStr: string, timeStr: string): Date {
  return new Date(`${dateStr}T${timeStr}+07:00`);
}

test('Default database starts with an empty daily queue until SMT logs in with GPS', () => {
  const t0 = wibDate('2026-12-29', '09:30:00');
  const db = createInitialDatabase(t0);
  assert.equal(getWaitingQueue(db).length, 0);
  assert.equal(db.reminderAccount.storeName, 'INFORMA CILEGON');
  assert.equal(db.reminderAccount.whatsappNumber, '62817110174');
});

test('Scenario 1-3: Fixed Entrance Rotation L1-A -> L1-B -> L2-A, early finish does NOT reset rotation', () => {
  const t0 = wibDate('2026-12-17', '10:00:00');
  let db = createInitialDatabase(t0, { seedQueue: true, smtMaster: TEST_SMT_FIXTURE });
  assert.equal(db.settings.nextDispatchIndex, 0);

  // 1st SMT starts -> L1-A, pointer advances to 1 (L1-B), returns nextWaitingSmt for WA reminder
  const r1 = startBuddySession(db, { employeeId: 'SMT-101', actor: 'SMT-101', opId: 'op-1', now: t0 });
  assert.equal(r1.ok, true);
  assert.equal(r1.data?.standbySlot, 'L1-A');
  assert.equal(r1.db.settings.nextDispatchIndex, 1);
  assert.equal(r1.nextWaitingSmt?.employeeId, 'SMT-102');
  assert.equal(r1.nextTargetSlot?.slotCode, 'L1-B');

  // 2nd SMT starts -> L1-B, pointer advances to 2 (L2-A)
  const r2 = startBuddySession(r1.db, { employeeId: 'SMT-102', actor: 'SMT-102', opId: 'op-2', now: t0 });
  assert.equal(r2.ok, true);
  assert.equal(r2.data?.standbySlot, 'L1-B');
  assert.equal(r2.db.settings.nextDispatchIndex, 2);

  // 3rd SMT starts -> L2-A, pointer wraps to 0 (L1-A)
  const r3 = startBuddySession(r2.db, { employeeId: 'SMT-103', actor: 'SMT-103', opId: 'op-3', now: t0 });
  assert.equal(r3.ok, true);
  assert.equal(r3.data?.standbySlot, 'L2-A');
  assert.equal(r3.db.settings.nextDispatchIndex, 0);

  // 4th SMT cannot start while all 3 slots are occupied
  const r4Blocked = startBuddySession(r3.db, { employeeId: 'SMT-104', actor: 'SMT-104', opId: 'op-4a', now: t0 });
  assert.equal(r4Blocked.ok, false);
  assert.equal(r4Blocked.code, 'ALL_SLOTS_FULL');

  // Scenario 2: SMT-102 (in L1-B) finishes early with Fpro & Comser while L1-A and L2-A remain busy
  const t1 = wibDate('2026-12-17', '10:25:00');
  const fin = completeBuddySession(r3.db, {
    sessionId: r2.data!.sessionId,
    outcome: 'SUCCESS',
    transactionValue: 12500000,
    fproCount: 2,
    comserValue: 750000,
    actor: 'SMT-102',
    opId: 'fin-1',
    now: t1,
  });
  assert.equal(fin.ok, true);
  assert.equal(fin.data?.session.fproCount, 2);
  assert.equal(fin.data?.session.comserValue, 750000);
  // Pointer must still be 0 (L1-A), NOT reset!
  assert.equal(fin.db.settings.nextDispatchIndex, 0);

  // Scenario 3: Next SMT (SMT-104) starts -> L1-A is occupied, L1-B is free -> receives L1-B, pointer advances to 2 (L2-A)
  const r4 = startBuddySession(fin.db, { employeeId: 'SMT-104', actor: 'SMT-104', opId: 'op-4b', now: t1 });
  assert.equal(r4.ok, true);
  assert.equal(r4.data?.standbySlot, 'L1-B');
  assert.equal(r4.db.settings.nextDispatchIndex, 2);
});

test('Flexible floor mode: any waiting SMT can start Buddy directly without waiting for #1, and Admin override works', () => {
  const t0 = wibDate('2026-12-17', '10:30:00');
  const db = createInitialDatabase(t0, { seedQueue: true, smtMaster: TEST_SMT_FIXTURE });

  // Regular SMT #2 can now flexibly click Buddy directly on the floor
  const flexStart = startBuddySession(db, {
    employeeId: 'SMT-102',
    actor: 'SMT-102',
    opId: 'op-smt-flex',
    now: t0,
  });
  assert.equal(flexStart.ok, true);
  assert.equal(flexStart.data?.employeeId, 'SMT-102');
  assert.equal(flexStart.data?.standbySlot, 'L1-A');
  assert.equal(flexStart.nextWaitingSmt?.employeeId, 'SMT-101');

  // Admin override CAN also start another waiting SMT (#3)
  const overrideRes = startBuddySession(flexStart.db, {
    employeeId: 'SMT-103',
    actor: 'ADMIN',
    opId: 'op-admin-override',
    allowAdminOverride: true,
    now: t0,
  });
  assert.equal(overrideRes.ok, true);
  assert.equal(overrideRes.data?.employeeId, 'SMT-103');
  assert.equal(overrideRes.data?.standbySlot, 'L1-B');
});

test('Pending / NO_TRANSACTION requires a reason and records pendingValue', () => {
  const t0 = wibDate('2026-12-17', '10:45:00');
  const db = createInitialDatabase(t0, { seedQueue: true, smtMaster: TEST_SMT_FIXTURE });
  const s1 = startBuddySession(db, { employeeId: 'SMT-101', actor: 'SMT-101', opId: 'op-p1', now: t0 });
  assert.equal(s1.ok, true);

  const missingReason = completeBuddySession(s1.db, {
    sessionId: s1.data!.sessionId,
    outcome: 'NO_TRANSACTION',
    pendingValue: 4500000,
    pendingReason: '   ',
    actor: 'SMT-101',
    opId: 'op-p-bad',
    now: wibDate('2026-12-17', '11:00:00'),
  });
  assert.equal(missingReason.ok, false);
  assert.equal(missingReason.code, 'MISSING_PENDING_REASON');

  const okPending = completeBuddySession(s1.db, {
    sessionId: s1.data!.sessionId,
    outcome: 'NO_TRANSACTION',
    pendingValue: 4500000,
    pendingReason: 'Customer cek ukuran ruangan dulu',
    actor: 'SMT-101',
    opId: 'op-p-ok',
    now: wibDate('2026-12-17', '11:02:00'),
  });
  assert.equal(okPending.ok, true);
  assert.equal(okPending.data?.session.pendingValue, 4500000);
  assert.equal(okPending.data?.session.pendingReason, 'Customer cek ukuran ruangan dulu');
});

test('Scenario 4 & 6 & 7: Concurrent/duplicate requests, queue tail re-entry, and transaction deduplication', () => {
  const t0 = wibDate('2026-12-17', '11:00:00');
  const db = createInitialDatabase(t0, { seedQueue: true, smtMaster: TEST_SMT_FIXTURE });

  // First SMT starts with opId
  const s1 = startBuddySession(db, { employeeId: 'SMT-101', actor: 'SMT-101', opId: 'op-same', now: t0 });
  assert.equal(s1.ok, true);

  // Duplicate opId replay returns idempotent success without advancing pointer again
  const s1Replay = startBuddySession(s1.db, { employeeId: 'SMT-101', actor: 'SMT-101', opId: 'op-same', now: t0 });
  assert.equal(s1Replay.ok, true);
  assert.equal(s1Replay.idempotentReplay, true);
  assert.equal(s1Replay.db.settings.nextDispatchIndex, 1);

  // Complete transaction & verify queue tail re-entry
  const t1 = wibDate('2026-12-17', '11:30:00');
  const c1 = completeBuddySession(s1.db, {
    sessionId: s1.data!.sessionId,
    outcome: 'SUCCESS',
    transactionValue: 8750000,
    fproCount: 1,
    comserValue: 350000,
    actor: 'SMT-101',
    opId: 'tx-1',
    now: t1,
  });
  assert.equal(c1.ok, true);
  const waiting = getWaitingQueue(c1.db);
  assert.equal(waiting[waiting.length - 1].employeeId, 'SMT-101');

  // Scenario 7: Two devices submit completion for the same session -> counted only once!
  const c1Dup = completeBuddySession(c1.db, {
    sessionId: s1.data!.sessionId,
    outcome: 'SUCCESS',
    transactionValue: 8750000,
    actor: 'SMT-101-device2',
    opId: 'tx-2-diff-op',
    now: t1,
  });
  assert.equal(c1Dup.ok, true);
  assert.equal(c1Dup.idempotentReplay, true);
  assert.equal(c1Dup.db.transactions.length, 1);
});

test('Scenario 8: 22:10 WIB reached with zero active sessions -> immediate CLOSED & single final daily report', () => {
  const t0 = wibDate('2026-12-17', '14:00:00');
  const db0 = createInitialDatabase(t0, { seedQueue: true, smtMaster: TEST_SMT_FIXTURE });
  const s1 = startBuddySession(db0, { employeeId: 'SMT-101', actor: 'SMT-101', now: t0 });
  const c1 = completeBuddySession(s1.db, {
    sessionId: s1.data!.sessionId,
    outcome: 'NO_TRANSACTION',
    pendingValue: 3000000,
    pendingReason: 'Menunggu approval pasangan',
    actor: 'SMT-101',
    now: wibDate('2026-12-17', '14:20:00'),
  });

  // Trigger 22:10 WIB
  const tClose = wibDate('2026-12-17', '22:10:00');
  const res1 = evaluateClosingAndRollover(c1.db, tClose);
  assert.equal(res1.db.settings.systemStatus, 'CLOSED');
  assert.equal(res1.db.settings.reportStatus, 'FINALIZED');
  assert.equal(res1.db.dailyReports.length, 1);
  assert.equal(res1.db.dailyReports[0].noTransactions, 1);
  assert.equal(res1.db.dailyReports[0].totalPendingValue, 3000000);
  assert.equal(getWaitingQueue(res1.db).length, 0);

  // Scenario 11: Running closing again never duplicates daily report
  const res2 = evaluateClosingAndRollover(res1.db, wibDate('2026-12-17', '22:15:00'));
  assert.equal(res2.db.dailyReports.length, 1);
});

test('Scenario 9 & 10: 22:10 WIB with active sessions -> CLOSING, existing finish -> CLOSED', () => {
  const t0 = wibDate('2026-12-17', '21:55:00');
  const db0 = createInitialDatabase(t0, { seedQueue: true, smtMaster: TEST_SMT_FIXTURE });
  const s1 = startBuddySession(db0, { employeeId: 'SMT-101', actor: 'SMT-101', now: t0 });
  const s2 = startBuddySession(s1.db, { employeeId: 'SMT-102', actor: 'SMT-102', now: t0 });

  // At 22:10 WIB, 2 active sessions remain -> CLOSING & PENDING_RECONCILIATION
  const tClose = wibDate('2026-12-17', '22:10:00');
  const atClose = evaluateClosingAndRollover(s2.db, tClose);
  assert.equal(atClose.db.settings.systemStatus, 'CLOSING');
  assert.equal(atClose.db.settings.reportStatus, 'PENDING_RECONCILIATION');
  assert.equal(getActiveSessions(atClose.db).length, 2);

  // New buddy start at 22:11 WIB is blocked!
  const blocked = startBuddySession(atClose.db, {
    employeeId: 'SMT-103',
    actor: 'SMT-103',
    now: wibDate('2026-12-17', '22:11:00'),
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.code, 'STORE_CLOSING');

  // Existing session 1 completes with sale at 22:14 WIB -> still CLOSING because 1 session remains
  const c1 = completeBuddySession(atClose.db, {
    sessionId: s1.data!.sessionId,
    outcome: 'SUCCESS',
    transactionValue: 15000000,
    fproCount: 3,
    comserValue: 900000,
    actor: 'SMT-101',
    now: wibDate('2026-12-17', '22:14:00'),
  });
  assert.equal(c1.ok, true);
  assert.equal(c1.db.settings.systemStatus, 'CLOSING');

  // Existing session 2 cancels or finishes at 22:18 WIB -> auto-finalizes CLOSED!
  const c2 = cancelBuddySession(c1.db, {
    sessionId: s2.data!.sessionId,
    reason: 'Customer deferred',
    actor: 'ADMIN',
    now: wibDate('2026-12-17', '22:18:00'),
  });
  assert.equal(c2.ok, true);
  assert.equal(c2.db.settings.systemStatus, 'CLOSED');
  assert.equal(c2.db.settings.reportStatus, 'FINALIZED');
  assert.equal(c2.db.dailyReports.length, 1);
  assert.equal(c2.db.dailyReports[0].totalSales, 15000000);
  assert.equal(c2.db.dailyReports[0].totalFpro, 3);
  assert.equal(c2.db.dailyReports[0].totalComser, 900000);
});

test('Scenario 12: Next operational day clears queue (GPS login required), resets rotation to L1-A, preserves history', () => {
  const day1 = wibDate('2026-12-17', '21:00:00');
  const db0 = createInitialDatabase(day1, { seedQueue: true, smtMaster: TEST_SMT_FIXTURE });
  const s1 = startBuddySession(db0, { employeeId: 'SMT-101', actor: 'SMT-101', now: day1 });
  const c1 = completeBuddySession(s1.db, {
    sessionId: s1.data!.sessionId,
    outcome: 'SUCCESS',
    transactionValue: 5000000,
    actor: 'SMT-101',
    now: wibDate('2026-12-17', '21:30:00'),
  });

  // Next morning at 09:30 WIB
  const day2 = wibDate('2026-12-18', '09:30:00');
  const rolled = evaluateClosingAndRollover(c1.db, day2);
  assert.equal(rolled.db.settings.operationalDate, '2026-12-18');
  assert.equal(rolled.db.settings.nextDispatchIndex, 0); // L1-A reset
  assert.equal(rolled.db.settings.systemStatus, 'OPEN');
  // Historical transactions and reports preserved
  assert.equal(rolled.db.transactions.length, 1);
  assert.equal(rolled.db.dailyReports.length, 1);
  assert.equal(rolled.db.dailyReports[0].date, '2026-12-17');
  // Every new day starts with an empty queue based strictly on who logged in via GPS
  const waitingDay2 = getWaitingQueue(rolled.db);
  assert.equal(waitingDay2.length, 0);
});

test('FIFO cycle: #2 promotes to #1 on Buddy start; #1 returns to tail after SUCCESS or PENDING', () => {
  const t0 = wibDate('2026-12-30', '10:00:00');
  const db0 = createInitialDatabase(t0, { seedQueue: true, smtMaster: TEST_SMT_FIXTURE.slice(0, 3) });
  // Initial order: 101, 102, 103
  assert.deepEqual(getWaitingQueue(db0).map((q) => q.employeeId), ['SMT-101', 'SMT-102', 'SMT-103']);

  // 101 starts Buddy -> 102 moves up to #1, 103 moves to #2
  const s1 = startBuddySession(db0, { employeeId: 'SMT-101', actor: 'SMT-101', now: t0 });
  assert.equal(s1.ok, true);
  assert.deepEqual(getWaitingQueue(s1.db).map((q) => q.employeeId), ['SMT-102', 'SMT-103']);

  // 101 finishes with SUCCESS -> 101 re-enters at tail (102, 103, 101)
  const c1 = completeBuddySession(s1.db, {
    sessionId: s1.data!.sessionId,
    outcome: 'SUCCESS',
    transactionValue: 2500000,
    actor: 'SMT-101',
    now: wibDate('2026-12-30', '10:15:00'),
  });
  assert.equal(c1.ok, true);
  assert.deepEqual(getWaitingQueue(c1.db).map((q) => q.employeeId), ['SMT-102', 'SMT-103', 'SMT-101']);

  // Now 102 (promoted #1) starts Buddy -> 103 moves up to #1, 101 moves to #2
  const s2 = startBuddySession(c1.db, { employeeId: 'SMT-102', actor: 'SMT-102', now: wibDate('2026-12-30', '10:16:00') });
  assert.equal(s2.ok, true);
  assert.deepEqual(getWaitingQueue(s2.db).map((q) => q.employeeId), ['SMT-103', 'SMT-101']);

  // 102 finishes with PENDING / NO_TRANSACTION -> 102 re-enters at tail (103, 101, 102)
  const c2 = completeBuddySession(s2.db, {
    sessionId: s2.data!.sessionId,
    outcome: 'NO_TRANSACTION',
    pendingValue: 1800000,
    pendingReason: 'Diskusi dengan pasangan',
    actor: 'SMT-102',
    now: wibDate('2026-12-30', '10:30:00'),
  });
  assert.equal(c2.ok, true);
  assert.deepEqual(getWaitingQueue(c2.db).map((q) => q.employeeId), ['SMT-103', 'SMT-101', 'SMT-102']);
});

