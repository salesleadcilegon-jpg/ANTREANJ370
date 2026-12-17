import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateCrPercent, generateWeeklyInsights } from './weeklyInsights';
import { DEFAULT_SMT_MASTER } from '../shared/queueLogic';
import type { BuddySessionRecord, TransactionRecord } from '../types/buddyQueue';

test('calculateCrPercent computes accurate Conversion Rate from completed buddy sessions', () => {
  assert.equal(calculateCrPercent(0, 0), 0);
  assert.equal(calculateCrPercent(3, 4), 75);
  assert.equal(calculateCrPercent(1, 3), 33.3);
});

test('generateWeeklyInsights classifies SMT characteristics with casual Indonesian copy from actual sessions', () => {
  const refDate = new Date('2026-12-17T15:00:00+07:00');
  const sessions: BuddySessionRecord[] = [
    {
      sessionId: 'S-1',
      date: '2026-12-17',
      employeeId: 'SMT-101',
      smtName: 'Rizky Pratama',
      entrance: 'Gate Entrance 1, Floor 1',
      standbySlot: 'L1-A',
      startTime: '2026-12-17T10:00:00+07:00',
      endTime: '2026-12-17T10:20:00+07:00',
      durationSeconds: 1200,
      sessionStatus: 'COMPLETED',
      transactionStatus: 'SUCCESS',
      transactionValue: 18000000,
    },
    {
      sessionId: 'S-2',
      date: '2026-12-16',
      employeeId: 'SMT-101',
      smtName: 'Rizky Pratama',
      entrance: 'Gate Entrance 1, Floor 1',
      standbySlot: 'L1-B',
      startTime: '2026-12-16T14:00:00+07:00',
      endTime: '2026-12-16T14:15:00+07:00',
      durationSeconds: 900,
      sessionStatus: 'COMPLETED',
      transactionStatus: 'SUCCESS',
      transactionValue: 9000000,
    },
    {
      sessionId: 'S-3',
      date: '2026-12-17',
      employeeId: 'SMT-102',
      smtName: 'Nadia Kusuma',
      entrance: 'Gate Entrance 2, Floor 2',
      standbySlot: 'L2-A',
      startTime: '2026-12-17T11:00:00+07:00',
      endTime: '2026-12-17T11:10:00+07:00',
      durationSeconds: 600,
      sessionStatus: 'COMPLETED',
      transactionStatus: 'NO_TRANSACTION',
      transactionValue: 0,
    },
  ];
  const transactions: TransactionRecord[] = [
    {
      transactionId: 'T-1',
      sessionId: 'S-1',
      date: '2026-12-17',
      employeeId: 'SMT-101',
      smtName: 'Rizky Pratama',
      transactionValue: 18000000,
      transactionTime: '2026-12-17T10:20:00+07:00',
      entrance: 'Gate Entrance 1, Floor 1',
      standbySlot: 'L1-A',
    },
    {
      transactionId: 'T-2',
      sessionId: 'S-2',
      date: '2026-12-16',
      employeeId: 'SMT-101',
      smtName: 'Rizky Pratama',
      transactionValue: 9000000,
      transactionTime: '2026-12-16T14:15:00+07:00',
      entrance: 'Gate Entrance 1, Floor 1',
      standbySlot: 'L1-B',
    },
  ];

  const report = generateWeeklyInsights({
    smtMaster: DEFAULT_SMT_MASTER,
    sessions,
    transactions,
    referenceDate: refDate,
  });

  assert.equal(report.totalBuddy, 3);
  assert.equal(report.successCount, 2);
  assert.equal(report.failCount, 1);
  assert.equal(report.overallCrPercent, 66.7);
  assert.equal(report.smtInsights[0].employeeId, 'SMT-101');
  assert.equal(report.smtInsights[0].crPercent, 100);
  assert.equal(report.smtInsights[0].archetype, 'Paling Gacor Closing');
  assert.ok(report.smtInsights[0].casualInsight.includes('100%'));
});
