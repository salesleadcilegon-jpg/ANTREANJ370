import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseLocaleNumber,
  parseReminderAccountRows,
  parseSmtSalesRows,
} from './smtSales';

test('parseLocaleNumber handles Indonesian thousands dots, decimal commas, negatives, and percentages', () => {
  assert.equal(parseLocaleNumber('15.515.152'), 15515152);
  assert.equal(parseLocaleNumber('-9.706.233'), -9706233);
  assert.equal(parseLocaleNumber('37,44%'), 37.44);
  assert.equal(parseLocaleNumber('234,08%'), 234.08);
  assert.equal(parseLocaleNumber('1,234,567.89'), 1234567.89);
  assert.equal(parseLocaleNumber(''), 0);
});

test('parseReminderAccountRows reads REMINDER_AKUN columns A and B with header skipping', () => {
  const rows = [
    ['STORE', 'NO WA'],
    ['INFORMA CILEGON', '62817110174'],
  ];
  const cfg = parseReminderAccountRows(rows);
  assert.equal(cfg.storeName, 'INFORMA CILEGON');
  assert.equal(cfg.whatsappNumber, '62817110174');
});

test('parseSmtSalesRows parses A-F summary, G KATEGORI, I1 target, J date, K-L raw MTD, and Q-T dept breakdown', () => {
  const rows: string[][] = [
    ['Employee_ID', 'NAMA', 'Target', 'Actual MTD', 'Gap', '% Ach', 'KATEGORI', '', '15.515.152', '29-Des-2026', 'Employee_ID', 'MTD', '', '', '', '', 'Employee_ID', 'NAME', 'DEPT', 'Dept Sales'],
    ['E001', 'Rizky Pratama', '15.515.152', '36.318.000', '20.802.848', '234,08%', 'STAR', '', '', '', 'E001', '36.318.000', '', '', '', '', 'E001', 'Rizky Pratama', 'SOFA', '21.000.000'],
    ['E002', 'Nadia Kusuma', '15.515.152', '5.808.919', '-9.706.233', '37,44%', 'AVERAGE', '', '', '', 'E002', '5.808.919', '', '', '', '', 'E001', 'Rizky Pratama', 'BEDROOM', '15.318.000'],
    ['', '', '', '', '', '', '', '', '', '', 'E003', '10.000.000', '', '', '', '', 'E003', 'Fajar Hidayat', 'DINING', '10.000.000'],
  ];

  const parsed = parseSmtSalesRows(rows);
  assert.equal(parsed.length, 3);

  const e1 = parsed.find((r) => r.employeeId === 'E001')!;
  assert.equal(e1.category, 'STAR');
  assert.equal(e1.actualMtd, 36318000);
  assert.equal(e1.achievementPercent, 234.08);
  assert.equal(e1.updatedDate, '29-Des-2026');
  assert.equal(e1.deptBreakdown.length, 2);
  assert.equal(e1.deptBreakdown[0].dept, 'SOFA');

  const e2 = parsed.find((r) => r.employeeId === 'E002')!;
  assert.equal(e2.gap, -9706233);
  assert.equal(e2.category, 'AVERAGE');

  const e3 = parsed.find((r) => r.employeeId === 'E003')!;
  assert.equal(e3.smtName, 'Fajar Hidayat');
  assert.equal(e3.targetMtd, 15515152);
  assert.equal(e3.actualMtd, 10000000);
  assert.equal(e3.deptBreakdown[0].dept, 'DINING');
});
