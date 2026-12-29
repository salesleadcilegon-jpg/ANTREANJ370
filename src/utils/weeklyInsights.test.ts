import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateCrPercent, generateWeeklyInsights } from './weeklyInsights';
import type {
  BuddySessionRecord,
  SmtMasterRecord,
  SmtSalesMtdRecord,
  TransactionRecord,
} from '../types/buddyQueue';

const TEST_SMT_MASTER: SmtMasterRecord[] = [
  { employeeId: 'SMT-101', smtName: 'Rizky Pratama', photoUrl: '', activeStatus: 'ACTIVE', role: 'LEAD_SMT', specialty: 'Living' },
  { employeeId: 'SMT-102', smtName: 'Nadia Kusuma', photoUrl: '', activeStatus: 'ACTIVE', role: 'SENIOR_SMT', specialty: 'Dining' },
];

test('calculateCrPercent computes accurate Conversion Rate from completed buddy sessions', () => {
  assert.equal(calculateCrPercent(0, 0), 0);
  assert.equal(calculateCrPercent(3, 4), 75);
  assert.equal(calculateCrPercent(1, 3), 33.3);
});

test('generateWeeklyInsights computes Fpro, Comser, Pending value, and compares with SMT_SALES MTD', () => {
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
      fproCount: 2,
      comserValue: 650000,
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
      fproCount: 1,
      comserValue: 350000,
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
      pendingValue: 4200000,
      pendingReason: 'Banding harga dulu',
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
      fproCount: 2,
      comserValue: 650000,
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
      fproCount: 1,
      comserValue: 350000,
      transactionTime: '2026-12-16T14:15:00+07:00',
      entrance: 'Gate Entrance 1, Floor 1',
      standbySlot: 'L1-B',
    },
  ];
  const smtSalesMtd: SmtSalesMtdRecord[] = [
    {
      employeeId: 'SMT-101',
      smtName: 'Rizky Pratama',
      targetMtd: 40000000,
      actualMtd: 54000000,
      gap: 14000000,
      achievementPercent: 135,
      category: 'STAR',
      updatedDate: '17-Des-2026',
      deptBreakdown: [{ dept: 'LIVING', sales: 32000000 }],
    },
  ];

  const report = generateWeeklyInsights({
    smtMaster: TEST_SMT_MASTER,
    sessions,
    transactions,
    smtSalesMtd,
    referenceDate: refDate,
  });

  assert.equal(report.totalBuddy, 3);
  assert.equal(report.successCount, 2);
  assert.equal(report.failCount, 1);
  assert.equal(report.overallCrPercent, 66.7);
  assert.equal(report.successSalesValue, 27000000);
  assert.equal(report.failedPendingValue, 4200000);
  assert.equal(report.totalFpro, 3);
  assert.equal(report.totalComser, 1000000);
  assert.equal(report.mtdTotalTarget, 40000000);
  assert.equal(report.mtdTotalActual, 54000000);
  assert.equal(report.mtdAchievementPct, 135);
  assert.equal(report.mtdUpdatedDate, '17-Des-2026');
  assert.equal(report.smtInsights[0].employeeId, 'SMT-101');
  assert.equal(report.smtInsights[0].crPercent, 100);
  assert.equal(report.smtInsights[0].buddyShareOfMtdPct, 50);
  assert.equal(report.smtInsights[0].archetype, 'Paling Gacor Closing');
});
