import type { ReminderAccountConfig, SmtSalesDeptItem, SmtSalesMtdRecord } from '../types/buddyQueue';
import { normalizeWhatsappNumber } from './whatsapp';

/**
 * Parses Indonesian / international formatted numeric strings cleanly.
 * Examples:
 *  - "15.515.152" -> 15515152
 *  - "-9.706.233" -> -9706233
 *  - "37,44%" -> 37.44
 *  - "234,08%" -> 234.08
 */
export function parseLocaleNumber(raw: string | number | null | undefined): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : 0;
  }
  const str = String(raw ?? '').trim();
  if (!str) return 0;

  const isNegative = str.startsWith('-') || /^\(.*\)$/.test(str);
  const cleaned = str.replace(/[^\d.,]/g, '');
  if (!cleaned) return 0;

  let normalized = cleaned;
  if (cleaned.includes(',') && cleaned.includes('.')) {
    // Determine decimal separator by whichever comes last
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (cleaned.includes(',')) {
    // Indonesian decimal comma (e.g. "37,44%") vs thousands comma (e.g. "15,515,152")
    const parts = cleaned.split(',');
    if (parts.length === 2 && parts[1].length <= 2) {
      normalized = `${parts[0]}.${parts[1]}`;
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (cleaned.includes('.')) {
    // Indonesian thousands dot (e.g. "15.515.152") vs decimal dot (e.g. "37.44")
    const parts = cleaned.split('.');
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) {
      normalized = cleaned.replace(/\./g, '');
    }
  }

  const num = Number(normalized);
  if (!Number.isFinite(num)) return 0;
  return isNegative ? -Math.abs(num) : num;
}

/**
 * Parses REMINDER_AKUN sheet (Columns A & B: Store Name, Sender WhatsApp Number).
 */
export function parseReminderAccountRows(
  rows: string[][],
  fallback: ReminderAccountConfig = { storeName: 'INFORMA CILEGON', whatsappNumber: '62817110174' },
): ReminderAccountConfig {
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i] ?? [];
    const colA = (row[0] ?? '').trim();
    const colB = (row[1] ?? '').trim();
    if (!colA && !colB) continue;
    if (i === 0 && /store|toko|akun/i.test(colA) && /wa|whatsapp|no|hp|phone/i.test(colB)) {
      continue;
    }
    const normalizedWa = normalizeWhatsappNumber(colB);
    if (colA || normalizedWa) {
      return {
        storeName: colA || fallback.storeName,
        whatsappNumber: normalizedWa || fallback.whatsappNumber,
      };
    }
  }
  return fallback;
}

/**
 * Parses SMT_SALES sheet focusing on MTD achievement & columns G–T:
 *  - A..F: Summary table (Employee_ID, NAMA, Target, Actual MTD, Gap, % Ach)
 *  - G: KATEGORI (e.g. STAR, AVERAGE)
 *  - I1: Default Target MTD reference
 *  - J: Last updated date (e.g. 29-Des-2026)
 *  - K–L: Raw Employee_ID & MTD Sales
 *  - Q–T: Per-department breakdown (Employee_ID, Name, Dept, Dept Sales)
 */
export function parseSmtSalesRows(rows: string[][]): SmtSalesMtdRecord[] {
  if (!rows || rows.length === 0) return [];

  const byEmpId = new Map<string, SmtSalesMtdRecord>();
  const deptMap = new Map<string, Map<string, number>>();
  let globalTargetMtd = 0;
  let latestDate = '';

  const normalizeEmpId = (raw: string | undefined): string => {
    const trimmed = String(raw ?? '').trim().toUpperCase();
    if (!trimmed || /^(nik|id|employee(?:[_\s]?id)?|emp(?:[_\s]?id)?|nama|name|dept|noname|default|0)$/i.test(trimmed)) return '';
    return trimmed.replace(/\.0+$/, '');
  };

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i] ?? [];
    const colI = r[8];
    if (i === 0) {
      const refTarget = parseLocaleNumber(colI);
      if (refTarget > 0) globalTargetMtd = Math.round(refTarget);
    }

    const colJ = (r[9] ?? '').trim();
    if (colJ && /\d/.test(colJ) && !latestDate) {
      latestDate = colJ;
    }

    // 1. Capture summary rows A..G
    const sumEmpId = normalizeEmpId(r[0]);
    const sumName = (r[1] ?? '').trim();
    if (sumEmpId && sumName && !/^nama$/i.test(sumName)) {
      const target = Math.round(parseLocaleNumber(r[2])) || globalTargetMtd;
      const actual = Math.round(parseLocaleNumber(r[3]));
      const gapRaw = r[4] !== undefined && String(r[4]).trim() !== '' ? parseLocaleNumber(r[4]) : actual - target;
      const achRaw =
        r[5] !== undefined && String(r[5]).trim() !== ''
          ? parseLocaleNumber(r[5])
          : target > 0
            ? (actual / target) * 100
            : 0;
      const category = (r[6] ?? '').trim().toUpperCase() || 'AVERAGE';

      byEmpId.set(sumEmpId, {
        employeeId: sumEmpId,
        smtName: sumName,
        targetMtd: target,
        actualMtd: actual,
        gap: Math.round(gapRaw),
        achievementPercent: Number(achRaw.toFixed(2)),
        category,
        updatedDate: colJ || latestDate,
        deptBreakdown: [],
      });
    }

    // 2. Capture columns K–L (raw Employee_ID & Actual MTD) so even rows missing from A–F appear
    const rawEmpId = normalizeEmpId(r[10]);
    const rawSales = Math.round(parseLocaleNumber(r[11]));
    if (rawEmpId && (rawSales > 0 || !byEmpId.has(rawEmpId))) {
      const existing = byEmpId.get(rawEmpId);
      if (existing) {
        if (existing.actualMtd === 0 && rawSales > 0) {
          existing.actualMtd = rawSales;
          existing.gap = existing.actualMtd - existing.targetMtd;
          existing.achievementPercent =
            existing.targetMtd > 0
              ? Number(((existing.actualMtd / existing.targetMtd) * 100).toFixed(2))
              : 0;
        }
      } else {
        const target = globalTargetMtd;
        byEmpId.set(rawEmpId, {
          employeeId: rawEmpId,
          smtName: rawEmpId,
          targetMtd: target,
          actualMtd: rawSales,
          gap: rawSales - target,
          achievementPercent: target > 0 ? Number(((rawSales / target) * 100).toFixed(2)) : 0,
          category: 'AVERAGE',
          updatedDate: colJ || latestDate,
          deptBreakdown: [],
        });
      }
    }

    // 3. Capture columns Q–T (Employee_ID, NAME, DEPT, Dept Sales)
    const deptEmpId = normalizeEmpId(r[16]);
    const deptEmpName = (r[17] ?? '').trim();
    const deptCode = (r[18] ?? '').trim().toUpperCase();
    const deptSales = Math.round(parseLocaleNumber(r[19]));

    if (deptEmpId && deptCode && !/^(dept|noname|default)$/i.test(deptCode)) {
      let inner = deptMap.get(deptEmpId);
      if (!inner) {
        inner = new Map<string, number>();
        deptMap.set(deptEmpId, inner);
      }
      inner.set(deptCode, (inner.get(deptCode) ?? 0) + deptSales);

      const rec = byEmpId.get(deptEmpId);
      if (rec && rec.smtName === deptEmpId && deptEmpName && !/^(noname|default)$/i.test(deptEmpName)) {
        rec.smtName = deptEmpName;
      }
    }
  }

  const results = Array.from(byEmpId.values()).map((rec) => {
    const inner = deptMap.get(rec.employeeId);
    const deptBreakdown: SmtSalesDeptItem[] = inner
      ? Array.from(inner.entries())
          .map(([dept, sales]) => ({ dept, sales }))
          .sort((a, b) => b.sales - a.sales)
      : [];
    return {
      ...rec,
      updatedDate: rec.updatedDate || latestDate,
      deptBreakdown,
    };
  });

  return results.sort((a, b) => b.actualMtd - a.actualMtd);
}
