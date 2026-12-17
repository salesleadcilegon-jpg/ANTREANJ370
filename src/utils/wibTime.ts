export const WIB_TIMEZONE = 'Asia/Jakarta';

export interface WibParts {
  date: string; // YYYY-MM-DD
  time: string; // HH:mm:ss
  hours: number;
  minutes: number;
  seconds: number;
  minutesOfDay: number;
  isoWib: string; // YYYY-MM-DDTHH:mm:ss+07:00
}

export function getWibParts(dateInput: Date = new Date()): WibParts {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: WIB_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(dateInput);
  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = part.value;
    }
  }

  const rawHour = Number(map.hour ?? '0');
  const hours = rawHour === 24 ? 0 : rawHour;
  const minutes = Number(map.minute ?? '0');
  const seconds = Number(map.second ?? '0');
  const date = `${map.year}-${map.month}-${map.day}`;
  const hh = String(hours).padStart(2, '0');
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  const time = `${hh}:${mm}:${ss}`;

  return {
    date,
    time,
    hours,
    minutes,
    seconds,
    minutesOfDay: hours * 60 + minutes,
    isoWib: `${date}T${time}+07:00`,
  };
}

export function parseClosingMinutes(closingTimeWib: string): number {
  const [hStr, mStr] = closingTimeWib.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) {
    return 22 * 60 + 10; // Default 22:10 WIB
  }
  return h * 60 + m;
}

export function isPastClosingWib(dateInput: Date, closingTimeWib = '22:10'): boolean {
  const wib = getWibParts(dateInput);
  return wib.minutesOfDay >= parseClosingMinutes(closingTimeWib);
}

export function formatDurationSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatIdr(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount || 0);
}
