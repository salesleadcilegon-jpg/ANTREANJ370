import type {
  BuddySessionRecord,
  SmtMasterRecord,
  SmtSalesMtdRecord,
  TransactionRecord,
} from '../types/buddyQueue';
import { calculateCrPercent, getWeeklyWindowBounds } from './weeklyInsights';
import { formatDurationSeconds, formatIdr } from './wibTime';

export const SPOTLIGHT_DURATION_SECONDS = 60;

export interface DoughnutDatum {
  name: string;
  value: number;
  displayValue: string;
  color: string;
}

export interface BarDatum {
  label: string;
  value: number;
  valueLabel: string;
  color: string;
}

export interface ActionPlanItem {
  priority: 'Tinggi' | 'Sedang' | 'Pertahankan';
  title: string;
  detail: string;
}

export interface SmtSpotlightProfile {
  employeeId: string;
  smtName: string;
  photoUrl: string;
  role: string;
  specialty: string;
  category: string;
  updatedDate: string;
  windowStartDate: string;
  windowEndDate: string;
  targetMtd: number;
  actualMtd: number;
  gapMtd: number;
  achievementPercent: number;
  totalBuddy: number;
  completedBuddy: number;
  activeBuddy: number;
  successCount: number;
  failCount: number;
  crPercent: number;
  successSalesValue: number;
  failedPendingValue: number;
  totalFpro: number;
  totalComser: number;
  avgTicket: number;
  avgDurationSeconds: number;
  mtdDoughnutData: DoughnutDatum[];
  outcomeDoughnutData: DoughnutDatum[];
  comparisonBarData: BarDatum[];
  deptBarData: BarDatum[];
  weeklyInsights: string[];
  actionPlans: ActionPlanItem[];
}

/**
 * Fisher-Yates shuffle returning a new array without mutating the input.
 */
export function shuffleArray<T>(items: readonly T[], rng: () => number = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

/**
 * Selects a randomized teaser lineup, prioritizing real SMTs that have photo URLs
 * so each playback shows varied team portraits instead of the same opening subset.
 */
export function pickRandomTeaserSmts(
  smtMaster: readonly SmtMasterRecord[],
  maxCount: number = 8,
  rng: () => number = Math.random,
): SmtMasterRecord[] {
  const active = smtMaster.filter((s) => s.activeStatus === 'ACTIVE');
  const withPhoto = shuffleArray(
    active.filter((s) => Boolean(s.photoUrl && s.photoUrl.trim())),
    rng,
  );
  const withoutPhoto = shuffleArray(
    active.filter((s) => !s.photoUrl || !s.photoUrl.trim()),
    rng,
  );
  const selected = [...withPhoto, ...withoutPhoto].slice(0, Math.max(0, maxCount));
  return shuffleArray(selected, rng);
}

function toMillion(val: number): number {
  return Number((val / 1_000_000).toFixed(2));
}

function formatMillionShort(val: number): string {
  const m = val / 1_000_000;
  if (Math.abs(m) >= 100) return `${m.toFixed(0)} Jt`;
  if (Math.abs(m) >= 10) return `${m.toFixed(1)} Jt`;
  return `${m.toFixed(2)} Jt`;
}

export function buildSmtSpotlightProfiles(params: {
  smtMaster: SmtMasterRecord[];
  sessions: BuddySessionRecord[];
  transactions: TransactionRecord[];
  smtSalesMtd?: SmtSalesMtdRecord[];
  referenceDate?: Date;
}): SmtSpotlightProfile[] {
  const { startDate, endDate } = getWeeklyWindowBounds(params.referenceDate);
  const mtdList = params.smtSalesMtd ?? [];
  const mtdByEmpId = new Map(mtdList.map((r) => [r.employeeId.toUpperCase(), r]));

  const weeklySessions = params.sessions.filter(
    (s) => s.date >= startDate && s.date <= endDate,
  );
  const weeklyTx = params.transactions.filter(
    (t) => t.date >= startDate && t.date <= endDate,
  );

  const activeSmts = params.smtMaster.filter((s) => s.activeStatus === 'ACTIVE');

  return activeSmts
    .map<SmtSpotlightProfile>((smt) => {
      const empKey = smt.employeeId.toUpperCase();
      const mtd = mtdByEmpId.get(empKey);
      const mySessions = weeklySessions.filter((s) => s.employeeId.toUpperCase() === empKey);
      const myCompleted = mySessions.filter((s) => s.sessionStatus === 'COMPLETED');
      const myActive = mySessions.filter((s) => s.sessionStatus === 'ACTIVE').length;
      const mySuccess = myCompleted.filter((s) => s.transactionStatus === 'SUCCESS');
      const myFail = myCompleted.filter((s) => s.transactionStatus === 'NO_TRANSACTION');
      const myTx = weeklyTx.filter((t) => t.employeeId.toUpperCase() === empKey);

      const successSalesValue = myTx.reduce((sum, t) => sum + t.transactionValue, 0);
      const failedPendingValue = myFail.reduce((sum, s) => sum + (s.pendingValue ?? 0), 0);
      const totalFpro = mySuccess.reduce((sum, s) => sum + (s.fproCount ?? 0), 0);
      const totalComser = mySuccess.reduce((sum, s) => sum + (s.comserValue ?? 0), 0);
      const crPercent = calculateCrPercent(mySuccess.length, myCompleted.length);
      const avgTicket = mySuccess.length > 0 ? Math.round(successSalesValue / mySuccess.length) : 0;
      const avgDurationSeconds =
        myCompleted.length > 0
          ? Math.round(
              myCompleted.reduce((sum, s) => sum + s.durationSeconds, 0) / myCompleted.length,
            )
          : 0;

      const targetMtd = mtd?.targetMtd ?? 0;
      const actualMtd = mtd?.actualMtd ?? 0;
      const gapMtd = mtd?.gap ?? actualMtd - targetMtd;
      const achievementPercent =
        mtd?.achievementPercent ??
        (targetMtd > 0 ? Number(((actualMtd / targetMtd) * 100).toFixed(1)) : 0);

      const remainingTarget = Math.max(0, targetMtd - actualMtd);
      const exceededTarget = Math.max(0, actualMtd - targetMtd);

      const mtdDoughnutData: DoughnutDatum[] =
        targetMtd > 0
          ? remainingTarget > 0
            ? [
                {
                  name: 'Aktual MTD',
                  value: actualMtd,
                  displayValue: formatIdr(actualMtd),
                  color: '#233A2B',
                },
                {
                  name: 'Sisa Target',
                  value: remainingTarget,
                  displayValue: formatIdr(remainingTarget),
                  color: '#FF3B1A',
                },
              ]
            : [
                {
                  name: 'Target Tercapai',
                  value: targetMtd,
                  displayValue: formatIdr(targetMtd),
                  color: '#233A2B',
                },
                {
                  name: 'Surplus MTD',
                  value: Math.max(1, exceededTarget),
                  displayValue: formatIdr(exceededTarget),
                  color: '#1E7E4E',
                },
              ]
          : [
              {
                name: 'Aktual MTD',
                value: actualMtd > 0 ? actualMtd : 1,
                displayValue: formatIdr(actualMtd),
                color: actualMtd > 0 ? '#233A2B' : '#CFC2A7',
              },
            ];

      const outcomeDoughnutData: DoughnutDatum[] =
        mySessions.length > 0
          ? [
              ...(mySuccess.length > 0
                ? [
                    {
                      name: 'Berhasil',
                      value: mySuccess.length,
                      displayValue: `${mySuccess.length} sesi`,
                      color: '#1E7E4E',
                    },
                  ]
                : []),
              ...(myFail.length > 0
                ? [
                    {
                      name: 'Pending',
                      value: myFail.length,
                      displayValue: `${myFail.length} sesi`,
                      color: '#FF3B1A',
                    },
                  ]
                : []),
              ...(myActive > 0
                ? [
                    {
                      name: 'Aktif',
                      value: myActive,
                      displayValue: `${myActive} sesi`,
                      color: '#8F7A54',
                    },
                  ]
                : []),
            ]
          : [
              {
                name: 'Belum Ada Sesi',
                value: 1,
                displayValue: '0 sesi',
                color: '#CFC2A7',
              },
            ];

      const comparisonBarData: BarDatum[] = [
        {
          label: 'Target',
          value: toMillion(targetMtd),
          valueLabel: formatMillionShort(targetMtd),
          color: '#8F7A54',
        },
        {
          label: 'Aktual',
          value: toMillion(actualMtd),
          valueLabel: formatMillionShort(actualMtd),
          color: '#233A2B',
        },
        {
          label: 'Buddy',
          value: toMillion(successSalesValue),
          valueLabel: formatMillionShort(successSalesValue),
          color: '#FF3B1A',
        },
        {
          label: 'Pending',
          value: toMillion(failedPendingValue),
          valueLabel: formatMillionShort(failedPendingValue),
          color: '#C9880D',
        },
      ];

      const deptPalette = ['#233A2B', '#FF3B1A', '#8F7A54', '#4B6B56'];
      const deptBarData: BarDatum[] = (mtd?.deptBreakdown ?? []).slice(0, 4).map((d, idx) => ({
        label: d.dept,
        value: toMillion(d.sales),
        valueLabel: formatMillionShort(d.sales),
        color: deptPalette[idx % deptPalette.length],
      }));

      // Data-driven Weekly Insights (concise & grounded in real sheet/session metrics)
      const firstName = smt.smtName.split(' ')[0] || smt.smtName;
      const weeklyInsights: string[] = [];
      if (targetMtd > 0) {
        if (achievementPercent >= 100) {
          weeklyInsights.push(
            `Pencapaian MTD ${firstName} sudah tembus ${achievementPercent}% (${formatIdr(actualMtd)} dari target ${formatIdr(targetMtd)}), surplus ${formatIdr(exceededTarget)}.`,
          );
        } else {
          weeklyInsights.push(
            `Pencapaian MTD berada di ${achievementPercent}% (${formatIdr(actualMtd)} / ${formatIdr(targetMtd)}), masih perlu ${formatIdr(remainingTarget)} untuk menyentuh target.`,
          );
        }
      } else {
        weeklyInsights.push(
          `Data target MTD belum tercatat di SMT_SALES untuk ${firstName} (${smt.employeeId}).`,
        );
      }

      if (mySessions.length === 0) {
        weeklyInsights.push(
          `Belum ada catatan sesi Buddy selama periode 7 hari (${startDate} s/d ${endDate}).`,
        );
      } else {
        weeklyInsights.push(
          `Minggu ini ${firstName} menjalankan ${mySessions.length} sesi Buddy (${mySuccess.length} closing senilai ${formatIdr(successSalesValue)}, ${myFail.length} pending ${formatIdr(failedPendingValue)}, CR ${crPercent}%).`,
        );
      }

      if (deptBarData.length > 0) {
        const sortedDept = [...deptBarData].sort((a, b) => b.value - a.value);
        weeklyInsights.push(
          `Kontribusi terbesar MTD datang dari kategori ${sortedDept[0].label} (${sortedDept[0].valueLabel}).`,
        );
      } else if (mySuccess.length > 0) {
        weeklyInsights.push(
          `Rata-rata nilai nota ${formatIdr(avgTicket)} dengan durasi pelayanan ${formatDurationSeconds(avgDurationSeconds)} serta attach ${totalFpro} Fpro & Comser ${formatIdr(totalComser)}.`,
        );
      } else {
        weeklyInsights.push(
          `Pastikan setiap pendampingan customer tercatat lewat tombol Sedang Buddy agar CR, Fpro, dan Comser terukur mingguan.`,
        );
      }

      // Data-driven Weekly Action Plans (3 crisp actionable items)
      const actionPlans: ActionPlanItem[] = [];

      // 1. Target / Closing pace plan
      if (targetMtd > 0 && remainingTarget > 0) {
        actionPlans.push({
          priority: achievementPercent < 70 ? 'Tinggi' : 'Sedang',
          title: 'Kejar Gap Target MTD',
          detail: `Fokus follow-up prospek bernilai tinggi untuk menutup selisih ${formatIdr(remainingTarget)} secara bertahap di sisa bulan ini.`,
        });
      } else if (achievementPercent >= 100) {
        actionPlans.push({
          priority: 'Pertahankan',
          title: 'Jaga Momentum & Bagikan Best Practice',
          detail: `Pertahankan ritme closing di atas target dan bantu mentoring teknik penawaran bagi rekan yang masih mengejar gap.`,
        });
      } else {
        actionPlans.push({
          priority: 'Sedang',
          title: 'Aktifkan Rotasi Buddy Harian',
          detail: `Lakukan login GPS tepat waktu agar masuk urutan FIFO harian dan mulai mencatat performa mingguan.`,
        });
      }

      // 2. Conversion / Pending plan
      if (myFail.length > mySuccess.length && myFail.length > 0) {
        actionPlans.push({
          priority: 'Tinggi',
          title: 'Konversi Prospek Pending',
          detail: `Lakukan follow-up WA untuk ${myFail.length} sesi pending senilai ${formatIdr(failedPendingValue)} dan evaluasi alasan penundaan utama.`,
        });
      } else if (mySessions.length === 0) {
        actionPlans.push({
          priority: 'Sedang',
          title: 'Mulai Pencatatan Sesi Minggu Ini',
          detail: `Pastikan setiap giliran jaga lantai dimulai dari Panel SMT agar data closing dan pending masuk ke evaluasi mingguan.`,
        });
      } else {
        actionPlans.push({
          priority: crPercent >= 65 ? 'Pertahankan' : 'Sedang',
          title: 'Optimalkan Kualitas Closing',
          detail: `Gali kebutuhan utama customer di 5 menit awal agar CR (${crPercent}%) meningkat atau tetap stabil di atas 65%.`,
        });
      }

      // 3. Fpro / Comser attach plan
      if (mySuccess.length > 0 && (totalFpro === 0 || totalComser === 0)) {
        actionPlans.push({
          priority: 'Sedang',
          title: 'Tingkatkan Attach Fpro & Comser',
          detail: `Selipkan penawaran perlindungan Fpro dan layanan Comser pada setiap transaksi berhasil untuk menaikkan nilai nota rata-rata.`,
        });
      } else if (mySuccess.length > 0) {
        actionPlans.push({
          priority: 'Pertahankan',
          title: 'Perkuat Cross-Sell Fpro & Comser',
          detail: `Pertahankan pencapaian ${totalFpro} Fpro dan Comser ${formatIdr(totalComser)} dengan paket penawaran di setiap closing.`,
        });
      } else if (deptBarData.length > 0) {
        const topDept = [...deptBarData].sort((a, b) => b.value - a.value)[0];
        actionPlans.push({
          priority: 'Sedang',
          title: `Maksimalkan Kategori ${topDept.label}`,
          detail: `Manfaatkan kekuatan di ${topDept.label} (${topDept.valueLabel}) untuk bundling produk pelengkap, Fpro, dan Comser.`,
        });
      } else {
        actionPlans.push({
          priority: 'Sedang',
          title: 'Siapkan Penawaran Fpro & Comser',
          detail: `Tawarkan opsi Fpro dan layanan pemasangan Comser sebagai nilai tambah setiap kali mendampingi customer.`,
        });
      }

      return {
        employeeId: smt.employeeId,
        smtName: smt.smtName,
        photoUrl: smt.photoUrl || '',
        role: smt.role.replace('_', ' '),
        specialty: smt.specialty || 'Sales Marketing Team',
        category: mtd?.category || 'AVERAGE',
        updatedDate: mtd?.updatedDate || '',
        windowStartDate: startDate,
        windowEndDate: endDate,
        targetMtd,
        actualMtd,
        gapMtd,
        achievementPercent,
        totalBuddy: mySessions.length,
        completedBuddy: myCompleted.length,
        activeBuddy: myActive,
        successCount: mySuccess.length,
        failCount: myFail.length,
        crPercent,
        successSalesValue,
        failedPendingValue,
        totalFpro,
        totalComser,
        avgTicket,
        avgDurationSeconds,
        mtdDoughnutData,
        outcomeDoughnutData,
        comparisonBarData,
        deptBarData,
        weeklyInsights: weeklyInsights.slice(0, 3),
        actionPlans: actionPlans.slice(0, 3),
      };
    })
    .sort(
      (a, b) =>
        b.achievementPercent - a.achievementPercent ||
        b.actualMtd - a.actualMtd ||
        a.smtName.localeCompare(b.smtName),
    );
}
