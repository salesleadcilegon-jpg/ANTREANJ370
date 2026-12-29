import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWaMeLink,
  formatNextQueueReminderMessage,
  formatOtpMessage,
  maskWhatsappNumber,
  normalizeWhatsappNumber,
} from './whatsapp';

test('normalizeWhatsappNumber handles Indonesian 08, 8, +62, and invalid values', () => {
  assert.equal(normalizeWhatsappNumber('0817-110-174'), '62817110174');
  assert.equal(normalizeWhatsappNumber('+62 812 3456 7890'), '6281234567890');
  assert.equal(normalizeWhatsappNumber('81234567890'), '6281234567890');
  assert.equal(normalizeWhatsappNumber('12345'), '');
  assert.equal(normalizeWhatsappNumber(''), '');
});

test('maskWhatsappNumber protects raw WA numbers in public UI', () => {
  assert.equal(maskWhatsappNumber('081234567890'), '62812****890');
  assert.equal(maskWhatsappNumber(''), 'Belum terdaftar');
});

test('buildWaMeLink encodes OTP and next-queue reminder messages safely', () => {
  const otpMsg = formatOtpMessage({
    storeName: 'Informa Cilegon',
    smtName: 'Rizky Pratama',
    employeeId: 'SMT-101',
    otpCode: '482910',
  });
  assert.ok(otpMsg.includes('482910'));
  assert.ok(otpMsg.includes('SMT-101'));

  const remMsg = formatNextQueueReminderMessage({
    storeName: 'Informa Cilegon',
    nextSmtName: 'Nadia Kusuma',
    nextEmployeeId: 'SMT-102',
    standbySlot: 'L1-B',
    entranceName: 'Gate Entrance 1, Floor 1',
    previousSmtName: 'Rizky Pratama',
  });
  assert.ok(remMsg.includes('GILIRAN #1'));
  assert.ok(remMsg.includes('L1-B'));

  const url = buildWaMeLink('081234567890', remMsg);
  assert.ok(url.startsWith('https://wa.me/6281234567890?text='));
});
