import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSmtSpotlightProfiles,
  pickRandomTeaserSmts,
  shuffleArray,
  SPOTLIGHT_DURATION_SECONDS,
} from './smtSpotlight';
import type {
  BuddySessionRecord,
  SmtMasterRecord,
  SmtSalesMtdRecord,
  TransactionRecord,
} from '../types/buddyQueue';

const SAMPLE_SMTS: SmtMasterRecord[] = [
  { employeeId: '101', smtName: 'Besa Ageola', photoUrl: 'https://example.com/1.jpg', activeStatus: 'ACTIVE', role: 'SMT', specialty: 'Living' },
  { employeeId: '102', smtName: 'Rohadi Putra', photoUrl: 'https://example.com/2.jpg', activeStatus: 'ACTIVE', role: 'SENIOR_SMT', specialty: 'Dining' },
  { employeeId: '103', smtName: 'Derry Rahman', photoUrl: '', activeStatus: 'ACTIVE', role: 'SMT', specialty: 'Mattress' },
  { employeeId: '104', smtName: 'Nonaktif User', photoUrl: 'https://example.com/4.jpg', activeStatus: 'INACTIVE', role: 'SMT' },
];

test('shuffleArray returns new shuffled array preserving elements without mutation', () => {
  const input = [1, 2, 3, 4, 5];
  let seed = 0.2;
  const rng = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  const out = shuffleArray(input, rng);
  assert.equal(out.length, input.length);
  assert.deepEqual([...out].sort(), input);
  assert.deepEqual(input, [1, 2, 3, 4, 5]);
});

test('pickRandomTeaserSmts excludes inactive SMTs and prioritizes entries with photoUrl', () => {
  const picked = pickRandomTeaserSmts(SAMPLE_SMTS, 2, () => 0.42);
  assert.equal(picked.length, 2);
  assert.ok(picked.every((s) => s.activeStatus === 'ACTIVE'));
  assert.ok(picked.every((s) => Boolean(s.photoUrl)));
});

test('buildSmtSpotlightProfiles computes doughnut, bars, insights, and action plans accurately', () => {
  assert.equal(SPOTLIGHT_DURATION_SECONDS, 90);
  const refDate = new Date('2026-12-29T15:00:00+07:00');
  const sessions: BuddySessionRecord[] = [
    {
      sessionId: 'S1',
      date: '2026-12-28',
      employeeId: '102',
      smtName: 'Rohadi Putra',
      entrance: 'Gate Entrance 1, Floor 1',
      standbySlot: 'L1-A',
      startTime: '2026-12-28T10:00:00+07:00',
      endTime: '2026-12-28T10:25:00+07:00',
      durationSeconds: 1500,
      sessionStatus: 'COMPLETED',
      transactionStatus: 'SUCCESS',
      transactionValue: 12000000,
      fproCount: 0,
      comserValue: 0,
    },
    {
      sessionId: 'S2',
      date: '2026-12-29',
      employeeId: '102',
      smtName: 'Rohadi Putra',
      entrance: 'Gate Entrance 1, Floor 1',
      standbySlot: 'L1-B',
      startTime: '2026-12-29T11:00:00+07:00',
      endTime: '2026-12-29T11:15:00+07:00',
      durationSeconds: 900,
      sessionStatus: 'COMPLETED',
      transactionStatus: 'NO_TRANSACTION',
      transactionValue: 0,
      pendingValue: 4500000,
      pendingReason: 'Diskusi keluarga',
    },
  ];
  const transactions: TransactionRecord[] = [
    {
      transactionId: 'T1',
      sessionId: 'S1',
      date: '2026-12-28',
      employeeId: '102',
      smtName: 'Rohadi Putra',
      transactionValue: 12000000,
      fproCount: 0,
      comserValue: 0,
      transactionTime: '2026-12-28T10:25:00+07:00',
      entrance: 'Gate Entrance 1, Floor 1',
      standbySlot: 'L1-A',
    },
  ];
  const mtd: SmtSalesMtdRecord[] = [
    {
      employeeId: '102',
      smtName: 'Rohadi Putra',
      targetMtd: 20000000,
      actualMtd: 36000000,
      gap: 16000000,
      achievementPercent: 180,
      category: 'STAR',
      updatedDate: '29-Des-2026',
      deptBreakdown: [
        { dept: 'LIVING', sales: 22000000 },
        { dept: 'DINING', sales: 14000000 },
      ],
    },
  ];

  const profiles = buildSmtSpotlightProfiles({
    smtMaster: SAMPLE_SMTS,
    sessions,
    transactions,
    smtSalesMtd: mtd,
    referenceDate: refDate,
  });

  // Only active SMTs included, sorted by achievementPercent desc
  assert.equal(profiles.length, 3);
  const top = profiles[0];
  assert.equal(top.employeeId, '102');
  assert.equal(top.achievementPercent, 180);
  assert.equal(top.category, 'STAR');
  assert.equal(top.totalBuddy, 2);
  assert.equal(top.successCount, 1);
  assert.equal(top.failCount, 1);
  assert.equal(top.crPercent, 50);
  assert.equal(top.mtdDoughnutData[0].name, 'Target Tercapai');
  assert.equal(top.outcomeDoughnutData.length, 2);
  assert.equal(top.deptBarData.length, 2);
  assert.equal(top.weeklyInsights.length, 3);
  assert.equal(top.actionPlans.length, 3);
  assert.equal(top.actionPlans[0].priority, 'Pertahankan');
  // Since Fpro & Comser are 0 despite closing, should recommend Fpro/Comser attach
  assert.ok(top.actionPlans.some((p) => /Fpro|Comser/i.test(p.title)));
});
