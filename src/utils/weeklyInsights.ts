import type { BuddySessionRecord, SmtMasterRecord, TransactionRecord } from '../types/buddyQueue';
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
  avgTicket: number;
  avgDurationSeconds: number;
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
  referenceDate?: Date;
}): WeeklyTeamInsights {
  const { startDate, endDate } = getWeeklyWindowBounds(params.referenceDate);

  const weeklySessions = params.sessions.filter(
    (s) => s.date >= startDate && s.date <= endDate,
  );
  const weeklyTransactions = params.transactions.filter(
    (t) => t.date >= startDate && t.date <= endDate,
  );

  const completedAll = weeklySessions.filter((s) => s.sessionStatus === 'COMPLETED');
  const successAll = completedAll.filter((s) => s.transactionStatus === 'SUCCESS').length;
  const failAll = completedAll.filter((s) => s.transactionStatus === 'NO_TRANSACTION').length;
  const overallCr = calculateCrPercent(successAll, completedAll.length);
  const totalSalesAll = weeklyTransactions.reduce((sum, t) => sum + t.transactionValue, 0);

  const avgBuddyTeam =
    params.smtMaster.length > 0 ? weeklySessions.length / params.smtMaster.length : 0;

  const smtInsights: WeeklySmtSummary[] = params.smtMaster
    .filter((s) => s.activeStatus === 'ACTIVE')
    .map((smt) => {
      const mySessions = weeklySessions.filter((s) => s.employeeId === smt.employeeId);
      const myCompleted = mySessions.filter((s) => s.sessionStatus === 'COMPLETED');
      const mySuccess = myCompleted.filter((s) => s.transactionStatus === 'SUCCESS').length;
      const myFail = myCompleted.filter((s) => s.transactionStatus === 'NO_TRANSACTION').length;
      const mySales = weeklyTransactions
        .filter((t) => t.employeeId === smt.employeeId)
        .reduce((sum, t) => sum + t.transactionValue, 0);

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
        casualInsight = `Minggu ini ${firstName} belum kebagian sesi buddy tercatat. Begitu giliran di lantai mulai jalan, performa aktif buddy, nilai transaksi, dan CR bakal langsung kebaca di sini.`;
      } else if (myCompleted.length === 0) {
        archetype = 'Lagi On-Duty di Lantai';
        casualInsight = `${firstName} sudah mulai ${mySessions.length} sesi buddy aktif di minggu ini dan lagi fokus mendampingi customer. Tinggal tunggu closing transaksinya masuk buat ngitung CR perdana minggu ini.`;
      } else if (crPercent >= 65 && mySales > 0) {
        archetype = 'Paling Gacor Closing';
        casualInsight = `Mantap nih ${firstName}! Dari ${mySessions.length} kali buddy (${myCompleted.length} selesai), berhasil closing ${mySuccess} transaksi dengan CR tembus ${crPercent}% dan total omzet ${formatIdr(mySales)} (rata-rata ${formatIdr(avgTicket)}/nota). Ritme follow-up dan durasi ${formatDurationSeconds(avgDurationSeconds)} udah pas banget, tinggal dipertahanin!`;
      } else if (mySessions.length >= Math.max(2, avgBuddyTeam) && crPercent < 40) {
        archetype = 'Rajin Jemput Bola, Tinggal Asah Closing';
        casualInsight = `Secara keaktifan, ${firstName} rajin banget ambil ${mySessions.length} sesi buddy minggu ini. Tapi dari ${myCompleted.length} sesi selesai, masih ada ${myFail} yang belum jadi transaksi sehingga CR ada di ${crPercent}% (omzet ${formatIdr(mySales)}). Coba gali kebutuhan customer lebih awal di 5 menit pertama biar makin banyak yang deal!`;
      } else if (mySales > 0 && avgTicket >= 10_000_000) {
        archetype = 'Spesialis High-Ticket Santai';
        casualInsight = `${firstName} mainnya rapi: total ${mySessions.length} buddy dengan ${mySuccess} closing dan ${myFail} gagal (CR ${crPercent}%), tapi sekalinya pecah telur nilainya gede, tembus ${formatIdr(mySales)} (rata-rata ${formatIdr(avgTicket)}/transaksi). Durasi rata-rata ${formatDurationSeconds(avgDurationSeconds)} nunjukin pendekatan konsultatifnya jalan.`;
      } else if (myFail > mySuccess) {
        archetype = 'Perlu Evaluasi Pola Penawaran';
        casualInsight = `Minggu ini ${firstName} ngalamin ${myFail} sesi tanpa transaksi dibanding ${mySuccess} yang berhasil dari ${myCompleted.length} sesi selesai (CR ${crPercent}%, nilai ${formatIdr(mySales)}). Boleh banget pairing sebentar bareng Lead SMT buat cari celah promo atau opsi cicilan yang lebih klik ke customer.`;
      } else {
        archetype = 'Konsisten & Stabil';
        casualInsight = `Performa ${firstName} minggu ini cukup stabil dengan ${mySessions.length} buddy aktif, ${mySuccess} transaksi sukses dan ${myFail} belum closing (CR ${crPercent}%), ngumpulin omzet ${formatIdr(mySales)} dengan durasi rata-rata ${formatDurationSeconds(avgDurationSeconds)}. Tinggal naikin dikit volume buddy biar kontribusi mingguan makin kerasa.`;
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
        avgTicket,
        avgDurationSeconds,
        archetype,
        casualInsight,
      };
    })
    .sort((a, b) => b.totalSales - a.totalSales || b.crPercent - a.crPercent || b.totalBuddy - a.totalBuddy);

  let headlineSummary = '';
  if (weeklySessions.length === 0) {
    headlineSummary = `Periode mingguan ${startDate} s/d ${endDate} belum memiliki catatan buddy. Mulai sesi buddy dari Panel SMT agar insight karakteristik tim muncul otomatis.`;
  } else {
    const topCr = [...smtInsights].sort((a, b) => b.crPercent - a.crPercent)[0];
    headlineSummary = `Selama periode ${startDate} s/d ${endDate}, tim ngumpulin ${weeklySessions.length} total buddy (${successAll} berhasil transaksi, ${failAll} tanpa transaksi) dengan CR tim ${overallCr}% dan total penjualan ${formatIdr(totalSalesAll)}.${
      topCr && topCr.completedBuddy > 0
        ? ` CR tertinggi sementara dipegang ${topCr.smtName.split(' ')[0]} (${topCr.crPercent}%).`
        : ''
    }`;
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
    headlineSummary,
    smtInsights,
  };
}
