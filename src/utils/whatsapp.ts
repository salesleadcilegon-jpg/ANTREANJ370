import type { StandbySlotCode } from '../types/buddyQueue';

/**
 * Normalizes an Indonesian phone number to digits-only international format (628...).
 * Returns empty string if input has fewer than 8 digits.
 */
export function normalizeWhatsappNumber(raw: string | undefined | null): string {
  const digits = String(raw ?? '').replace(/[^\d]/g, '');
  if (!digits) return '';
  let normalized = digits;
  if (normalized.startsWith('0')) {
    normalized = `62${normalized.slice(1)}`;
  } else if (normalized.startsWith('8')) {
    normalized = `62${normalized}`;
  }
  if (normalized.length < 9 || normalized.length > 16) return '';
  return normalized;
}

/**
 * Masks a WhatsApp number for safe display in login/UI screens (e.g. 62812****8901).
 */
export function maskWhatsappNumber(raw: string | undefined | null): string {
  const num = normalizeWhatsappNumber(raw);
  if (!num) return 'Belum terdaftar';
  if (num.length <= 7) return num;
  return `${num.slice(0, 5)}****${num.slice(-3)}`;
}

/**
 * Builds a clean wa.me click-to-chat URL with pre-filled message.
 */
export function buildWaMeLink(phoneRaw: string, message: string): string {
  const phone = normalizeWhatsappNumber(phoneRaw);
  if (!phone) return '';
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

/**
 * Generates a cryptographically strong or standard 6-digit OTP code string.
 */
export function formatOtpMessage(params: {
  storeName: string;
  smtName: string;
  employeeId: string;
  otpCode: string;
  expiresMinutes?: number;
}): string {
  const exp = params.expiresMinutes ?? 5;
  return [
    `*KODE LOGIN BUDDY QUEUE — ${params.storeName.toUpperCase()}*`,
    `Halo ${params.smtName} (${params.employeeId}),`,
    '',
    `Kode akses login & absen GPS Anda: *${params.otpCode}*`,
    `Berlaku selama ${exp} menit. Jangan bagikan kode ini kepada orang lain.`,
  ].join('\n');
}

/**
 * Builds the automatic WhatsApp reminder message sent to the NEXT SMT (#2 -> promoted to #1)
 * whenever the current front SMT starts a Buddy session.
 */
export function formatNextQueueReminderMessage(params: {
  storeName: string;
  nextSmtName: string;
  nextEmployeeId: string;
  standbySlot: StandbySlotCode;
  entranceName: string;
  previousSmtName?: string;
}): string {
  const triggerLine = params.previousSmtName
    ? `${params.previousSmtName} baru saja menekan tombol *BUDDY*.`
    : 'Urutan antrian Anda kini berada di posisi pertama.';
  return [
    `*REMINDER ANTRIAN BUDDY — ${params.storeName.toUpperCase()}*`,
    `Halo ${params.nextSmtName} (${params.nextEmployeeId}),`,
    '',
    triggerLine,
    `Sekarang *GILIRAN #1* adalah Anda. Silakan segera bersiap di *${params.standbySlot}* (${params.entranceName}) untuk menyambut customer berikutnya.`,
    '',
    'Semangat closing hari ini!',
  ].join('\n');
}
