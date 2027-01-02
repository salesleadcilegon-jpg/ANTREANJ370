import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDatabaseFromTabRows,
  mergeRemoteAndLocalDb,
  normalizeSheetDate,
  parseWibTimestampMs,
} from './sheetsAdapter';
import {
  createInitialDatabase,
  evaluateClosingAndRollover,
  getWaitingQueue,
  registerSmtToQueue,
  startBuddySession,
} from '../shared/queueLogic';
import type { SmtMasterRecord } from '../types/buddyQueue';

const MASTER: SmtMasterRecord[] = [
  { employeeId: '101', smtName: 'ANDI', photoUrl: '', activeStatus: 'ACTIVE', role: 'SMT', specialty: 'Living' },
  { employeeId: '102', smtName: 'BUDI', photoUrl: '', activeStatus: 'ACTIVE', role: 'SMT', specialty: 'Dining' },
  { employeeId: '103', smtName: 'CITRA', photoUrl: '', activeStatus: 'ACTIVE', role: 'SMT', specialty: 'Mattress' },
];

function wib(dateStr: string, timeStr: string): Date {
  return new Date(`${dateStr}T${timeStr}+07:00`);
}

test('normalizeSheetDate converts GAS ISO dates, UTC dates, and Indonesian DD/MM/YYYY to YYYY-MM-DD', () => {
  assert.equal(normalizeSheetDate('2026-12-30'), '2026-12-30');
  assert.equal(normalizeSheetDate('2026-12-30T00:00:00+07:00'), '2026-12-30');
  assert.equal(normalizeSheetDate('2026-12-29T18:00:00.000Z'), '2026-12-30'); // +07:00 WIB = next day 01:00
  assert.equal(normalizeSheetDate('30/12/2026'), '2026-12-30');
  assert.equal(normalizeSheetDate('12/30/2026'), '2026-12-30');
  assert.equal(normalizeSheetDate('2026-12-30 09:15:00'), '2026-12-30');
  assert.equal(normalizeSheetDate(''), '');
});

test('buildDatabaseFromTabRows matches DAILY_QUEUE rows whose Date column became a full ISO timestamp in Sheets', () => {
  const base = createInitialDatabase(wib('2026-12-30', '09:30:00'), { smtMaster: MASTER });
  const db = buildDatabaseFromTabRows(
    {
      SYSTEM_SETTINGS: [
        ['Setting_Key', 'Setting_Value'],
        ['operational_date', '2026-12-30'],
        ['system_status', 'OPEN'],
      ],
      SMT_MASTER: [
        ['Employee_ID', 'SMT_Name', 'Photo_URL', 'Active_Status', 'Role', 'Specialty', 'WhatsApp_Number'],
        ['101', 'ANDI', '', 'ACTIVE', 'SMT', 'Living', '62811111111'],
        ['102', 'BUDI', '', 'ACTIVE', 'SMT', 'Dining', '62822222222'],
      ],
      DAILY_QUEUE: [
        ['Date', 'Queue_ID', 'Employee_ID', 'SMT_Name', 'Queue_Number', 'Queue_Status', 'Created_At', 'Updated_At'],
        ['2026-12-30T00:00:00+07:00', 'Q-2026-12-30-001', '101', 'ANDI', '1', 'WAITING', '2026-12-30T09:05:00+07:00', '2026-12-30T09:05:00+07:00'],
        ['30/12/2026', 'Q-2026-12-30-002', '102', 'BUDI', '2', 'WAITING', '2026-12-30T09:10:00+07:00', '2026-12-30T09:10:00+07:00'],
      ],
    },
    base,
  );
  const waiting = getWaitingQueue(db);
  assert.equal(waiting.length, 2);
  assert.deepEqual(
    waiting.map((w) => w.employeeId),
    ['101', '102'],
  );
});

test('mergeRemoteAndLocalDb union-merges concurrent SMT logins from separate serverless instances without wiping queue', () => {
  const t1 = wib('2026-12-30', '09:00:00');
  const t2 = wib('2026-12-30', '09:02:00');

  // Instance A has ANDI logged in at 09:00 as #1
  let remoteDb = createInitialDatabase(t1, { smtMaster: MASTER });
  remoteDb = registerSmtToQueue(remoteDb, { employeeId: '101', actor: 'GPS_LOGIN:101', now: t1 }).db;

  // Instance B started stale/empty and BUDI logged in at 09:02 as #1
  let localDb = createInitialDatabase(t2, { smtMaster: MASTER });
  localDb = registerSmtToQueue(localDb, { employeeId: '102', actor: 'GPS_LOGIN:102', now: t2 }).db;

  const merged = mergeRemoteAndLocalDb(localDb, remoteDb);
  const waiting = getWaitingQueue(merged);
  assert.equal(waiting.length, 2);
  // Earlier registration (101 at 09:00) stays #1, later registration (102 at 09:02) gets #2
  assert.deepEqual(
    waiting.map((w) => w.employeeId),
    ['101', '102'],
  );
  assert.ok(merged.nextQueueSequence > waiting[1].queueNumber);
});

test('mergeRemoteAndLocalDb keeps newer BUDDY status and never reverts to stale WAITING', () => {
  const t0 = wib('2026-12-30', '09:00:00');
  const t1 = wib('2026-12-30', '09:10:00');

  let base = createInitialDatabase(t0, { smtMaster: MASTER });
  base = registerSmtToQueue(base, { employeeId: '101', actor: 'GPS_LOGIN:101', now: t0 }).db;
  base = registerSmtToQueue(base, { employeeId: '102', actor: 'GPS_LOGIN:102', now: t0 }).db;

  // Remote instance recorded 101 starting Buddy at 09:10
  const remoteAfterBuddy = startBuddySession(base, { employeeId: '101', actor: '101', now: t1 }).db;

  const merged = mergeRemoteAndLocalDb(base, remoteAfterBuddy);
  const waiting = getWaitingQueue(merged);
  assert.deepEqual(
    waiting.map((w) => w.employeeId),
    ['102'],
  );
  assert.equal(merged.buddySessions.length, 1);
  assert.equal(merged.buddySessions[0].employeeId, '101');
  assert.equal(merged.buddySessions[0].sessionStatus, 'ACTIVE');
});

test('mergeRemoteAndLocalDb preserves populated local queue if remote came back temporarily empty on same day', () => {
  const t0 = wib('2026-12-30', '09:00:00');
  let localDb = createInitialDatabase(t0, { smtMaster: MASTER });
  localDb = registerSmtToQueue(localDb, { employeeId: '101', actor: 'GPS_LOGIN:101', now: t0 }).db;
  localDb = registerSmtToQueue(localDb, { employeeId: '102', actor: 'GPS_LOGIN:102', now: t0 }).db;

  const emptyRemote = createInitialDatabase(t0, { smtMaster: MASTER });
  const merged = mergeRemoteAndLocalDb(localDb, emptyRemote);
  assert.equal(getWaitingQueue(merged).length, 2);
});

test('parseWibTimestampMs treats timezone-less Sheets timestamps as +07:00 WIB (no 7-hour drift)', () => {
  const withOffset = parseWibTimestampMs('2026-12-31T10:00:00+07:00');
  const withoutOffset = parseWibTimestampMs('2026-12-31 10:00:00');
  const olderWithoutOffset = parseWibTimestampMs('2026-12-31 09:00:00');
  assert.equal(withoutOffset, withOffset);
  assert.ok(olderWithoutOffset < withOffset);
});

test('buildDatabaseFromTabRows parses formatted Queue_Number values like #1 and 2,00 without dropping rows', () => {
  const base = createInitialDatabase(wib('2026-12-31', '10:00:00'), { smtMaster: MASTER });
  const db = buildDatabaseFromTabRows(
    {
      SYSTEM_SETTINGS: [
        ['Setting_Key', 'Setting_Value'],
        ['operational_date', '2026-12-31'],
        ['system_status', 'OPEN'],
      ],
      SMT_MASTER: [
        ['Employee_ID', 'SMT_Name', 'Photo_URL', 'Active_Status', 'Role', 'Specialty', 'WhatsApp_Number'],
        ['101', 'ANDI', '', 'ACTIVE', 'SMT', 'Living', '62811111111'],
        ['102', 'BUDI', '', 'ACTIVE', 'SMT', 'Dining', '62822222222'],
      ],
      DAILY_QUEUE: [
        ['Date', 'Queue_ID', 'Employee_ID', 'SMT_Name', 'Queue_Number', 'Queue_Status', 'Created_At', 'Updated_At'],
        ['2026-12-31', 'Q-2026-12-31-001', '101', 'ANDI', '#1', 'WAITING', '2026-12-31 09:00:00', '2026-12-31 09:00:00'],
        ['2026-12-31', 'Q-2026-12-31-002', '102', 'BUDI', '2,00', 'WAITING', '2026-12-31 09:05:00', '2026-12-31 09:05:00'],
      ],
    },
    base,
  );
  const waiting = getWaitingQueue(db);
  assert.deepEqual(
    waiting.map((w) => ({ id: w.employeeId, num: w.queueNumber })),
    [
      { id: '101', num: 1 },
      { id: '102', num: 2 },
    ],
  );
});

test('mergeRemoteAndLocalDb breaks equal-timestamp ties in favor of active BUDDY status', () => {
  const t0 = wib('2026-12-31', '09:00:00');
  let localDb = createInitialDatabase(t0, { smtMaster: MASTER });
  localDb = registerSmtToQueue(localDb, { employeeId: '101', actor: 'GPS_LOGIN:101', now: t0 }).db;
  const remoteDb = structuredClone(localDb);
  // Simulate same second updatedAt: local started Buddy, remote still WAITING
  localDb.dailyQueue[0].queueStatus = 'BUDDY';
  localDb.dailyQueue[0].updatedAt = '2026-12-31T09:05:00+07:00';
  remoteDb.dailyQueue[0].queueStatus = 'WAITING';
  remoteDb.dailyQueue[0].updatedAt = '2026-12-31 09:05:00';

  const merged = mergeRemoteAndLocalDb(localDb, remoteDb);
  assert.equal(merged.dailyQueue[0].queueStatus, 'BUDDY');
});

test('Registered SMT queue persists all day until 22:09 WIB and only freezes at 22:10 WIB', () => {
  const loginTime = wib('2026-12-31', '09:15:00');
  let db = createInitialDatabase(loginTime, { smtMaster: MASTER });
  db = registerSmtToQueue(db, { employeeId: '101', actor: 'GPS_LOGIN:101', now: loginTime }).db;
  db = registerSmtToQueue(db, { employeeId: '102', actor: 'GPS_LOGIN:102', now: loginTime }).db;

  // Afternoon check & late evening before closing -> queue still intact & OPEN
  const afternoon = evaluateClosingAndRollover(db, wib('2026-12-31', '14:30:00'));
  assert.equal(afternoon.changed, false);
  assert.equal(afternoon.db.settings.systemStatus, 'OPEN');
  assert.equal(getWaitingQueue(afternoon.db).length, 2);

  const beforeClose = evaluateClosingAndRollover(afternoon.db, wib('2026-12-31', '22:09:59'));
  assert.equal(beforeClose.changed, false);
  assert.equal(beforeClose.db.settings.systemStatus, 'OPEN');
  assert.equal(getWaitingQueue(beforeClose.db).length, 2);

  // At 22:10 WIB -> frozen & closed
  const atClose = evaluateClosingAndRollover(beforeClose.db, wib('2026-12-31', '22:10:00'));
  assert.equal(atClose.changed, true);
  assert.equal(atClose.db.settings.systemStatus, 'CLOSED');
  assert.equal(getWaitingQueue(atClose.db).length, 0);
  assert.equal(atClose.db.dailyQueue.filter((q) => q.queueStatus === 'FROZEN').length, 2);
});

test('Supports 40 distinct SMTs daily with deterministic Q-YYYY-MM-DD-EMP_ID IDs and zero lost rows across concurrent instances', async () => {
  const { MAX_DAILY_SMT_CAPACITY, makeDailyQueueId } = await import('../shared/queueLogic');
  assert.equal(MAX_DAILY_SMT_CAPACITY, 40);

  const dateStr = '2027-01-01';
  const fortySmt: SmtMasterRecord[] = Array.from({ length: 40 }, (_, i) => ({
    employeeId: String(100001 + i),
    smtName: `SMT_${String(i + 1).padStart(2, '0')}`,
    photoUrl: '',
    activeStatus: 'ACTIVE',
    role: 'SMT',
    specialty: 'Living',
  }));

  let instanceA = createInitialDatabase(wib(dateStr, '08:30:00'), { smtMaster: fortySmt });
  let instanceB = createInitialDatabase(wib(dateStr, '08:30:00'), { smtMaster: fortySmt });

  for (let i = 0; i < 40; i++) {
    const mins = String(i % 60).padStart(2, '0');
    const hrs = String(9 + Math.floor(i / 60)).padStart(2, '0');
    const ts = wib(dateStr, `${hrs}:${mins}:00`);
    const emp = fortySmt[i].employeeId;
    if (i % 2 === 0) {
      instanceA = registerSmtToQueue(instanceA, { employeeId: emp, actor: `GPS_LOGIN:${emp}`, now: ts }).db;
    } else {
      instanceB = registerSmtToQueue(instanceB, { employeeId: emp, actor: `GPS_LOGIN:${emp}`, now: ts }).db;
    }
  }

  const merged = mergeRemoteAndLocalDb(instanceA, instanceB);
  const waiting = getWaitingQueue(merged);
  assert.equal(waiting.length, 40);

  const uniqueIds = new Set(waiting.map((w) => w.queueId));
  assert.equal(uniqueIds.size, 40);
  for (let i = 0; i < 40; i++) {
    const expectedEmp = fortySmt[i].employeeId;
    const expectedQueueId = makeDailyQueueId(dateStr, expectedEmp);
    assert.equal(expectedQueueId, `Q-${dateStr}-${expectedEmp}`);
    const entry = waiting.find((w) => w.employeeId === expectedEmp);
    assert.ok(entry, `Missing SMT ${expectedEmp}`);
    assert.equal(entry.queueId, expectedQueueId);
  }
  assert.deepEqual(
    waiting.map((w) => w.employeeId),
    fortySmt.map((s) => s.employeeId),
  );
  assert.ok(merged.nextQueueSequence > waiting[39].queueNumber);
});
