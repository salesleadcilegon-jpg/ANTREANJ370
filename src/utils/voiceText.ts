/**
 * Pure text normalization helpers for natural Indonesian airport PA pronunciation.
 * Prevents TTS engines from spelling ALL-CAPS Indonesian names letter-by-letter.
 */

const ACRONYM_TOKENS = new Set(['SMT', 'VIP', 'CR', 'WIB', 'L1', 'L2', 'L1-A', 'L1-B', 'L2-A']);

/**
 * Converts ALL-CAPS or messy employee names from Google Sheets into smooth Title Case
 * while keeping normal acronyms untouched.
 */
export function toNaturalIndonesianName(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/\.{2,}/g, ' ')
    .replace(/[_/\\]+/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-zA-Z0-9\s.'-]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s-]+|[.\s-]+$/g, '')
    .trim();

  if (!cleaned) return 'petugas SMT';

  return cleaned
    .split(' ')
    .map((word) => {
      if (!word) return '';
      const upper = word.toUpperCase();
      if (ACRONYM_TOKENS.has(upper)) return upper;
      return word
        .split('-')
        .map((part) => {
          if (!part) return '';
          return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
        })
        .join('-');
    })
    .filter(Boolean)
    .join(' ');
}

/**
 * Builds the canonical Indonesian airport PA announcement string.
 */
export function buildStationAnnouncementText(smtName: string): string {
  const naturalName = toNaturalIndonesianName(smtName);
  return `Kepada ${naturalName}, agar bersiap untuk menyambut customer di entrance utama.`;
}

/**
 * Normalizes any existing announcement sentence so names inside
 * "Kepada <NAME>, agar bersiap..." are never fed in ALL CAPS to TTS.
 */
export function normalizeAnnouncementScript(raw: string): string {
  const trimmed = raw.trim().replace(/\.{2,}/g, ' ').replace(/\s+/g, ' ').trim();
  if (!trimmed) return '';

  const match = trimmed.match(/^Kepada\s+(.+?),?\s+(agar\s+bersiap.*)$/i);
  if (match) {
    const naturalName = toNaturalIndonesianName(match[1]);
    const rest = match[2].replace(/\s+/g, ' ').trim();
    const ended = /[.!?]$/.test(rest) ? rest : `${rest}.`;
    return `Kepada ${naturalName}, ${ended}`;
  }

  return trimmed;
}
