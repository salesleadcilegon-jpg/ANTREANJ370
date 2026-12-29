import type {
  BuddySessionRecord,
  SmtMasterRecord,
  SmtSalesMtdRecord,
  TransactionRecord,
} from '../types/buddyQueue';
import { formatDurationSeconds, formatIdr, getWibParts } from './wibTime';

export interface WeeklySmtSummary {
  employeeId: string;
  smtName: string;
  role: string;
  totalBuddy: number;
  completedBuddy: number;
  successCount: number;
  failCount: number;
  crPercent: number;
  totalSales: number;
  successSalesValue: number;
  failedPendingValue: number;
  totalFpro: number;
  totalComser: number;
  avgTicket: number;
  avgDurationSeconds: number;
  mtdSales?: SmtSalesMtdRecord;
  buddyShareOfMtdPct: number;
  archetype: string;
  casualInsight: string;
}

export interface WeeklyTeamInsights {
  windowStartDate: string;
  windowEndDate: string;
  totalBuddy: number;
  completedBuddy: number;
  successCount: number;
  failCount: number;
  overallCrPercent: number;
  totalSales: number;
  successSalesValue: number;
  failedPendingValue: number;
  totalFpro: number;
  totalComser: number;
  mtdTotalTarget: number;
  mtdTotalActual: number;
  mtdAchievementPct: number;
  mtdUpdatedDate: string;
  headlineSummary: string;
  smtInsights: WeeklySmtSummary[];
}

export function getWeeklyWindowBounds(referenceDate: Date = new Date()): {
  startDate: string;
  endDate: string;
} {
  const end = getWibParts(referenceDate).date;
  const startObj = new Date(referenceDate.getTime() - 6 * 24 * 60 * 60 * 1000);
  const start = getWibParts(startObj).date;
  return { startDate: start, endDate: end };
}

export function calculateCrPercent(successCount: number, completedCount: number): number {
  if (completedCount <= 0) return 0;
  return Number(((successCount / completedCount) * 100).toFixed(1));
}

export function generateWeeklyInsights(params: {
  smtMaster: SmtMasterRecord[];
  sessions: BuddySessionRecord[];
  transactions: TransactionRecord[];
  smtSalesMtd?: SmtSalesMtdRecord[];
  referenceDate?: Date;
}): WeeklyTeamInsights {
  const { startDate, endDate } = getWeeklyWindowBounds(params.referenceDate);
  const mtdList = params.smtSalesMtd ?? [];
  const mtdByEmpId = new Map(mtdList.map((r) => [r.employeeId.toUpperCase(), r]));

  const weeklySessions = params.sessions.filter(
    (s) => s.date >= startDate && s.date <= endDate,
  );
  const weeklyTransactions = params.transactions.filter(
    (t) => t.date >= startDate && t.date <= endDate,
  );

  const completedAll = weeklySessions.filter((s) => s.sessionStatus === 'COMPLETED');
  const successSessionsAll = completedAll.filter((s) => s.transactionStatus === 'SUCCESS');
  const failSessionsAll = completedAll.filter((s) => s.transactionStatus === 'NO_TRANSACTION');
  const successAll = successSessionsAll.length;
  const failAll = failSessionsAll.length;
  const overallCr = calculateCrPercent(successAll, completedAll.length);
  const totalSalesAll = weeklyTransactions.reduce((sum, t) => sum + t.transactionValue, 0);
  const failedPendingAll = failSessionsAll.reduce((sum, s) => sum + (s.pendingValue ?? 0), 0);
  const totalFproAll = successSessionsAll.reduce((sum, s) => sum + (s.fproCount ?? 0), 0);
  const totalComserAll = successSessionsAll.reduce((sum, s) => sum + (s.comserValue ?? 0), 0);

  const mtdTotalTarget = mtdList.reduce((sum, r) => sum + r.targetMtd, 0);
  const mtdTotalActual = mtdList.reduce((sum, r) => sum + r.actualMtd, 0);
  const mtdAchievementPct =
    mtdTotalTarget > 0 ? Number(((mtdTotalActual / mtdTotalTarget) * 100).toFixed(1)) : 0;
  const mtdUpdatedDate = mtdList.find((r) => r.updatedDate)?.updatedDate ?? '';

  const avgBuddyTeam =
    params.smtMaster.length > 0 ? weeklySessions.length / params.smtMaster.length : 0;

  const smtInsights: WeeklySmtSummary[] = params.smtMaster
    .filter((s) => s.activeStatus === 'ACTIVE')
    .map((smt) => {
      const mySessions = weeklySessions.filter((s) => s.employeeId === smt.employeeId);
      const myCompleted = mySessions.filter((s) => s.sessionStatus === 'COMPLETED');
      const mySuccessSessions = myCompleted.filter((s) => s.transactionStatus === 'SUCCESS');
      const myFailSessions = myCompleted.filter((s) => s.transactionStatus === 'NO_TRANSACTION');
      const mySuccess = mySuccessSessions.length;
      const myFail = myFailSessions.length;
      const mySales = weeklyTransactions
        .filter((t) => t.employeeId === smt.employeeId)
        .reduce((sum, t) => sum + t.transactionValue, 0);
      const myPendingVal = myFailSessions.reduce((sum, s) => sum + (s.pendingValue ?? 0), 0);
      const myFpro = mySuccessSessions.reduce((sum, s) => sum + (s.fproCount ?? 0), 0);
      const myComser = mySuccessSessions.reduce((sum, s) => sum + (s.comserValue ?? 0), 0);

      const mtdSales = mtdByEmpId.get(smt.employeeId.toUpperCase());
      const buddyShareOfMtdPct =
        mtdSales && mtdSales.actualMtd > 0
          ? Number(((mySales / mtdSales.actualMtd) * 100).toFixed(1))
          : 0;

      const crPercent = calculateCrPercent(mySuccess, myCompleted.length);
      const avgTicket = mySuccess > 0 ? Math.round(mySales / mySuccess) : 0;
      const avgDurationSeconds =
        myCompleted.length > 0
          ? Math.round(
              myCompleted.reduce((sum, s) => sum + s.durationSeconds, 0) / myCompleted.length,
            )
          : 0;

      const firstName = smt.smtName.split(' ')[0];
      let archetype = 'Baru Pemanasan Minggu Ini';
      let casualInsight = '';

      if (mySessions.length === 0) {
        archetype = 'Belum Ada Sesi Minggu Ini';
        casualInsight = `Minggu ini ${firstName} belum kebagian sesi buddy tercatat.${
          mtdSales
            ? ` Di data SMT_SALES MTD, pencapaiannya ${formatIdr(mtdSales.actualMtd)} (${mtdSales.achievementPercent}% dari target ${formatIdr(mtdSales.targetMtd)}).`
            : ' Begitu giliran di lantai mulai jalan, performa aktif buddy, nilai transaksi, Fpro & Comser bakal langsung kebaca di sini.'
        }`;
      } else if (myCompleted.length === 0) {
        archetype = 'Lagi On-Duty di Lantai';
        casualInsight = `${firstName} sudah mulai ${mySessions.length} sesi buddy aktif di minggu ini dan lagi fokus mendampingi customer. Tinggal tunggu closing transaksinya masuk buat ngitung CR perdana minggu ini.`;
      } else if (crPercent >= 65 && mySales > 0) {
        archetype = 'Paling Gacor Closing';
        casualInsight = `Mantap nih ${firstName}! Dari ${mySessions.length} kali buddy (${myCompleted.length} selesai), closing ${mySuccess} transaksi (CR ${crPercent}%) senilai ${formatIdr(mySales)}, Fpro ${myFpro}, Comser ${formatIdr(myComser)}.`;
      } else if (mySessions.length >= Math.max(2, avgBuddyTeam) && crPercent < 40) {
        archetype = 'Rajin Jemput Bola, Tinggal Asah Closing';
        casualInsight = `${firstName} aktif ambil ${mySessions.length} sesi buddy minggu ini (${myFail} pending senilai ${formatIdr(myPendingVal)}, CR ${crPercent}%). Coba gali kebutuhan customer di 5 menit pertama biar makin banyak yang deal!`;
      } else if (mySales > 0 && avgTicket >= 10_000_000) {
        archetype = 'Spesialis High-Ticket Santai';
        casualInsight = `${firstName} mainnya rapi: ${mySuccess} closing (rata-rata ${formatIdr(avgTicket)}/nota), Fpro ${myFpro}, Comser ${formatIdr(myComser)}, durasi ${formatDurationSeconds(avgDurationSeconds)}.`;
      } else if (myFail > mySuccess) {
        archetype = 'Perlu Evaluasi Pola Penawaran';
        casualInsight = `Minggu ini ${firstName} punya ${myFail} pending (${formatIdr(myPendingVal)}) dibanding ${mySuccess} berhasil (CR ${crPercent}%). Boleh pairing bareng Lead SMT untuk evaluasi reason pending.`;
      } else {
        archetype = 'Konsisten & Stabil';
        casualInsight = `Performa ${firstName} stabil dengan ${mySessions.length} buddy, ${mySuccess} berhasil (${formatIdr(mySales)}), ${myFail} pending (${formatIdr(myPendingVal)}), Fpro ${myFpro}, dan Comser ${formatIdr(myComser)}.`;
      }

      return {
        employeeId: smt.employeeId,
        smtName: smt.smtName,
        role: smt.role,
        totalBuddy: mySessions.length,
        completedBuddy: myCompleted.length,
        successCount: mySuccess,
        failCount: myFail,
        crPercent,
        totalSales: mySales,
        successSalesValue: mySales,
        failedPendingValue: myPendingVal,
        totalFpro: myFpro,
        totalComser: myComser,
        avgTicket,
        avgDurationSeconds,
        mtdSales,
        buddyShareOfMtdPct,
        archetype,
        casualInsight,
      };
    })
    .sort((a, b) => b.totalSales - a.totalSales || b.crPercent - a.crPercent || b.totalBuddy - a.totalBuddy);

  let headlineSummary = '';
  if (weeklySessions.length === 0) {
    headlineSummary = `Periode mingguan ${startDate} s/d ${endDate} belum memiliki catatan buddy.${
      mtdTotalActual > 0
        ? ` Data MTD SMT_SALES tercatat ${formatIdr(mtdTotalActual)} (${mtdAchievementPct}% dari target ${formatIdr(mtdTotalTarget)}).`
        : ' Mulai sesi buddy dari Panel SMT agar insight performa mingguan tampil otomatis.'
    }`;
  } else {
    headlineSummary = `Periode ${startDate} s/d ${endDate}: ${weeklySessions.length} total buddy (${successAll} berhasil ${formatIdr(totalSalesAll)}, ${failAll} pending ${formatIdr(failedPendingAll)}), ${totalFproAll} Fpro, Comser ${formatIdr(totalComserAll)}, CR ${overallCr}%.`;
  }

  return {
    windowStartDate: startDate,
    windowEndDate: endDate,
    totalBuddy: weeklySessions.length,
    completedBuddy: completedAll.length,
    successCount: successAll,
    failCount: failAll,
    overallCrPercent: overallCr,
    totalSales: totalSalesAll,
    successSalesValue: totalSalesAll,
    failedPendingValue: failedPendingAll,
    totalFpro: totalFproAll,
    totalComser: totalComserAll,
    mtdTotalTarget,
    mtdTotalActual,
    mtdAchievementPct,
    mtdUpdatedDate,
    headlineSummary,
    smtInsights,
  };
}
