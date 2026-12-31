import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDatabaseFromTabRows,
  mergeRemoteAndLocalDb,
  normalizeSheetDate,
} from './sheetsAdapter';
import {
  createInitialDatabase,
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
