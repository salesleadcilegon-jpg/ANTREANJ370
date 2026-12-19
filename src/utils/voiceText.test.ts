import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStationAnnouncementText,
  normalizeAnnouncementScript,
  toNaturalIndonesianName,
} from './voiceText.ts';

test('toNaturalIndonesianName converts ALL CAPS sheet names into smooth Title Case', () => {
  assert.equal(toNaturalIndonesianName('BESA MARSICHEMIJA AGEOLA'), 'Besa Marsichemija Ageola');
  assert.equal(toNaturalIndonesianName('  Nadia   Kusuma  '), 'Nadia Kusuma');
  assert.equal(toNaturalIndonesianName('AHMAD_GOFUR (L1)'), 'Ahmad Gofur');
  assert.equal(toNaturalIndonesianName(''), 'petugas SMT');
});

test('buildStationAnnouncementText produces consistent Indonesian airport PA text', () => {
  assert.equal(
    buildStationAnnouncementText('MUHAMAD RAMADHAN'),
    'Kepada Muhamad Ramadhan, agar bersiap untuk menyambut customer di entrance utama.',
  );
});

test('normalizeAnnouncementScript fixes ALL CAPS names and strips awkward ellipses', () => {
  assert.equal(
    normalizeAnnouncementScript(
      'Kepada DERRY ADHITYA RAHMAN, ... agar bersiap untuk menyambut customer di entrance utama.',
    ),
    'Kepada Derry Adhitya Rahman, agar bersiap untuk menyambut customer di entrance utama.',
  );
  assert.equal(
    normalizeAnnouncementScript(
      'Kepada Nadia Kusuma, agar bersiap untuk menyambut customer di entrance utama.',
    ),
    'Kepada Nadia Kusuma, agar bersiap untuk menyambut customer di entrance utama.',
  );
});
