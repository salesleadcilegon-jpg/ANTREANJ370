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

// Helper to create a UTC Date matching a specific Asia/Jakarta (UTC+7) wall time
function wibDate(dateStr: string, timeStr: string): Date {
  return new Date(`${dateStr}T${timeStr}+07:00`);
}

test('Scenario 1-3: Fixed Entrance Rotation L1-A -> L1-B -> L2-A, early finish does NOT reset rotation', () => {
  const t0 = wibDate('2026-12-17', '10:00:00');
  let db = createInitialDatabase(t0);
  assert.equal(db.settings.nextDispatchIndex, 0);

  // 1st SMT starts -> L1-A, pointer advances to 1 (L1-B), next SMT gets concise VO announcement
  const r1 = startBuddySession(db, { employeeId: 'SMT-101', actor: 'SMT-101', opId: 'op-1', now: t0 });
  assert.equal(r1.ok, true);
  assert.equal(r1.data?.standbySlot, 'L1-A');
  assert.equal(r1.db.settings.nextDispatchIndex, 1);
  assert.equal(
    r1.db.announcements[0]?.message,
    'Kepada Nadia Kusuma, agar bersiap untuk menyambut customer di entrance utama.',
  );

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

  // Scenario 2: SMT-102 (in L1-B) finishes early while L1-A and L2-A remain busy
  const t1 = wibDate('2026-12-17', '10:25:00');
  const fin = completeBuddySession(r3.db, {
    sessionId: r2.data!.sessionId,
    outcome: 'SUCCESS',
    transactionValue: 12500000,
    actor: 'SMT-102',
    opId: 'fin-1',
    now: t1,
  });
  assert.equal(fin.ok, true);
  // Pointer must still be 0 (L1-A), NOT reset!
  assert.equal(fin.db.settings.nextDispatchIndex, 0);

  // Scenario 3: Next SMT (SMT-104) starts -> L1-A is occupied, L1-B is free -> receives L1-B, pointer advances to 2 (L2-A)
  const r4 = startBuddySession(fin.db, { employeeId: 'SMT-104', actor: 'SMT-104', opId: 'op-4b', now: t1 });
  assert.equal(r4.ok, true);
  assert.equal(r4.data?.standbySlot, 'L1-B');
  assert.equal(r4.db.settings.nextDispatchIndex, 2);
});

test('Scenario 4 & 6 & 7: Concurrent/duplicate requests, queue tail re-entry, and transaction deduplication', () => {
  const t0 = wibDate('2026-12-17', '11:00:00');
  const db = createInitialDatabase(t0);

  // Non-first SMT trying to claim simultaneously is rejected
  const wrongOrder = startBuddySession(db, { employeeId: 'SMT-102', actor: 'SMT-102', opId: 'op-wrong', now: t0 });
  assert.equal(wrongOrder.ok, false);
  assert.equal(wrongOrder.code, 'NOT_FIRST_IN_QUEUE');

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
  const db0 = createInitialDatabase(t0);
  const s1 = startBuddySession(db0, { employeeId: 'SMT-101', actor: 'SMT-101', now: t0 });
  const c1 = completeBuddySession(s1.db, {
    sessionId: s1.data!.sessionId,
    outcome: 'NO_TRANSACTION',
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
  assert.equal(getWaitingQueue(res1.db).length, 0);

  // Scenario 11: Running closing again never duplicates daily report
  const res2 = evaluateClosingAndRollover(res1.db, wibDate('2026-12-17', '22:15:00'));
  assert.equal(res2.db.dailyReports.length, 1);
});

test('Scenario 9 & 10: 22:10 WIB with active sessions -> CLOSING, existing finish -> CLOSED', () => {
  const t0 = wibDate('2026-12-17', '21:55:00');
  const db0 = createInitialDatabase(t0);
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
});

test('Scenario 12: Next operational day starts fresh queue, resets rotation to L1-A, preserves history', () => {
  const day1 = wibDate('2026-12-17', '21:00:00');
  const db0 = createInitialDatabase(day1);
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
  // Fresh queue starts at #1
  const waitingDay2 = getWaitingQueue(rolled.db);
  assert.equal(waitingDay2[0].queueNumber, 1);
  assert.equal(waitingDay2[0].date, '2026-12-18');
});
