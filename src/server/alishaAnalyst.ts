import { GoogleGenAI } from '@google/genai';
import type { BuddyQueueDatabase } from '../types/buddyQueue';
import { formatDurationSeconds, formatIdr } from '../utils/wibTime';
import { getWeeklyWindowBounds } from '../utils/weeklyInsights';

export const ALISHA_MODEL = 'gemini-helium';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('Kunci API AI belum dikonfigurasi di server (Settings > Secrets).');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function buildStoreSalesContext(db: BuddyQueueDatabase, employeeId?: string): string {
  const { startDate, endDate } = getWeeklyWindowBounds();
  const weeklySessions = db.buddySessions.filter(
    (s) => s.date >= startDate && s.date <= endDate,
  );
  const completed = weeklySessions.filter((s) => s.sessionStatus === 'COMPLETED');
  const success = completed.filter((s) => s.transactionStatus === 'SUCCESS');
  const pending = completed.filter((s) => s.transactionStatus === 'NO_TRANSACTION');
  const weeklyTx = db.transactions.filter((t) => t.date >= startDate && t.date <= endDate);

  const totalSales = weeklyTx.reduce((sum, t) => sum + t.transactionValue, 0);
  const totalPendingVal = pending.reduce((sum, s) => sum + (s.pendingValue ?? 0), 0);
  const totalFpro = success.reduce((sum, s) => sum + (s.fproCount ?? 0), 0);
  const totalComser = success.reduce((sum, s) => sum + (s.comserValue ?? 0), 0);
  const cr = completed.length > 0 ? Math.round((success.length / completed.length) * 100) : 0;
  const avgDur =
    completed.length > 0
      ? Math.round(completed.reduce((sum, s) => sum + s.durationSeconds, 0) / completed.length)
      : 0;

  // Top pending reasons
  const reasonMap = new Map<string, number>();
  for (const p of pending) {
    const r = (p.pendingReason || 'Lainnya').trim();
    reasonMap.set(r, (reasonMap.get(r) ?? 0) + 1);
  }
  const topReasons = Array.from(reasonMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([reason, count]) => `${reason} (${count}x)`)
    .join(', ');

  // Store MTD summary
  const mtdRecords = db.smtSalesMtd ?? [];
  const totalMtdTarget = mtdRecords.reduce((sum, r) => sum + r.targetMtd, 0);
  const totalMtdActual = mtdRecords.reduce((sum, r) => sum + r.actualMtd, 0);
  const storeMtdAch =
    totalMtdTarget > 0 ? ((totalMtdActual / totalMtdTarget) * 100).toFixed(1) : '0';

  const topPerformers = [...mtdRecords]
    .sort((a, b) => b.achievementPercent - a.achievementPercent)
    .slice(0, 5)
    .map(
      (r) =>
        `${r.smtName} (${r.employeeId}): ${r.achievementPercent}% [${formatIdr(r.actualMtd)} / ${formatIdr(r.targetMtd)}, kategori ${r.category}]`,
    )
    .join(' | ');

  const bottomPerformers = [...mtdRecords]
    .filter((r) => r.targetMtd > 0)
    .sort((a, b) => a.achievementPercent - b.achievementPercent)
    .slice(0, 5)
    .map(
      (r) =>
        `${r.smtName} (${r.employeeId}): ${r.achievementPercent}% (gap ${formatIdr(r.actualMtd - r.targetMtd)})`,
    )
    .join(' | ');

  let personalBlock = 'Pengguna saat ini mengakses sebagai pengunjung/umum (belum login akun SMT spesifik).';
  if (employeeId) {
    const empKey = employeeId.trim().toUpperCase();
    const smt = db.smtMaster.find((s) => s.employeeId.trim().toUpperCase() === empKey);
    const myMtd = mtdRecords.find((r) => r.employeeId.trim().toUpperCase() === empKey);
    const mySess = weeklySessions.filter((s) => s.employeeId.trim().toUpperCase() === empKey);
    const myComp = mySess.filter((s) => s.sessionStatus === 'COMPLETED');
    const mySucc = myComp.filter((s) => s.transactionStatus === 'SUCCESS');
    const myPend = myComp.filter((s) => s.transactionStatus === 'NO_TRANSACTION');
    const myTxVal = weeklyTx
      .filter((t) => t.employeeId.trim().toUpperCase() === empKey)
      .reduce((sum, t) => sum + t.transactionValue, 0);
    const myPendVal = myPend.reduce((sum, s) => sum + (s.pendingValue ?? 0), 0);
    const myFpro = mySucc.reduce((sum, s) => sum + (s.fproCount ?? 0), 0);
    const myComser = mySucc.reduce((sum, s) => sum + (s.comserValue ?? 0), 0);
    const myDept = (myMtd?.deptBreakdown ?? [])
      .map((d) => `${d.dept}: ${formatIdr(d.sales)}`)
      .join(', ');

    personalBlock = [
      `SMT yang sedang bertanya: ${smt?.smtName ?? employeeId} (Employee ID: ${employeeId}, Role: ${smt?.role ?? 'SMT'}).`,
      myMtd
        ? `Data MTD pribadi: Target ${formatIdr(myMtd.targetMtd)}, Aktual ${formatIdr(myMtd.actualMtd)}, Pencapaian ${myMtd.achievementPercent}%, Gap ${formatIdr(myMtd.gap)}, Kategori ${myMtd.category}. Dept: ${myDept || '-'}.`
        : 'Data MTD pribadi belum tercatat di SMT_SALES.',
      `Data Buddy 7 hari pribadi: ${mySess.length} sesi (${mySucc.length} berhasil senilai ${formatIdr(myTxVal)}, ${myPend.length} pending senilai ${formatIdr(myPendVal)}, Fpro ${myFpro}, Comser ${formatIdr(myComser)}).`,
    ].join('\n');
  }

  return [
    `NAMA APLIKASI / TOKO: ${db.reminderAccount.storeName || db.settings.storeName}`,
    `PERIODE DATA 7 HARI: ${startDate} s/d ${endDate} (Tanggal operasional hari ini: ${db.settings.operationalDate})`,
    `RINGKASAN TOKO 7 HARI: Total Buddy ${weeklySessions.length}, Selesai ${completed.length}, Berhasil ${success.length} (${formatIdr(totalSales)}), Pending ${pending.length} (${formatIdr(totalPendingVal)}), CR ${cr}%, Avg Durasi ${formatDurationSeconds(avgDur)}, Fpro ${totalFpro}, Comser ${formatIdr(totalComser)}.`,
    `ALASAN PENDING TERBANYAK: ${topReasons || 'Belum ada data alasan pending.'}`,
    `RINGKASAN MTD TOKO (SMT_SALES): ${mtdRecords.length} SMT tercatat, Total Aktual ${formatIdr(totalMtdActual)} / Target ${formatIdr(totalMtdTarget)} (${storeMtdAch}%).`,
    `TOP 5 PENCAPAIAN MTD: ${topPerformers || '-'}`,
    `5 SMT YANG PERLU DORONGAN MTD: ${bottomPerformers || '-'}`,
    `KONTEKS PENANYA:\n${personalBlock}`,
  ].join('\n');
}

export async function askAlishaAnalyst(params: {
  db: BuddyQueueDatabase;
  question: string;
  history?: Array<{ role: 'user' | 'assistant'; text: string }>;
  employeeId?: string;
}): Promise<{ reply: string; model: string; contextDate: string }> {
  const ai = getGeminiClient();
  const contextText = buildStoreSalesContext(params.db, params.employeeId);
  const storeBrand = params.db.reminderAccount.storeName || 'Informa Cilegon';

  const systemInstruction = [
    `Kamu adalah Alisha, AI Sales Analyst pribadi yang hangat, tajam, energik, dan praktis untuk tim SMT (Sales Marketing Team) di ${storeBrand}.`,
    'Gunakan Bahasa Indonesia yang natural, ramah, langsung ke solusi, dan tidak kaku seperti robot.',
    'Selalu jawab secara spesifik berdasarkan pertanyaan SMT yang sedang ditanyakan — jangan pernah mengulang jawaban template yang sama.',
    'Gunakan data aktual toko/pribadi di bawah ini untuk memberi angka konkret, perbandingan, dan saran taktis (teknik closing, handling objection, follow-up pending, bundling Fpro/Comser, fokus kategori dept).',
    'Jika pertanyaan bersifat umum di luar angka toko (misal skrip WA follow-up atau menghadapi customer ragu harga), tetap berikan contoh kalimat siap pakai yang bisa langsung diucapkan atau dikirim di floor.',
    'Jaga jawaban tetap rapi, mudah dibaca di HP (maksimal 2–4 poin ringkas atau paragraf pendek, gunakan bullet sederhana tanpa tabel markdown rumit).',
    '',
    '=== DATA OPERASIONAL AKTUAL ===',
    contextText,
  ].join('\n');

  const safeHistory = (params.history ?? []).slice(-10).filter((m) => m.text && m.text.trim());
  const transcriptBlocks = [
    ...safeHistory.map((m) =>
      m.role === 'user'
        ? { type: 'user_input' as const, content: [{ type: 'text' as const, text: m.text.trim() }] }
        : { type: 'model_output' as const, content: [{ type: 'text' as const, text: m.text.trim() }] },
    ),
    {
      type: 'user_input' as const,
      content: [{ type: 'text' as const, text: params.question.trim() }],
    },
  ];

  const interaction = await ai.interactions.create({
    model: ALISHA_MODEL,
    input: transcriptBlocks.length === 1 ? params.question.trim() : transcriptBlocks,
    system_instruction: systemInstruction,
    generation_config: {
      thinking_level: 'low',
    },
    store: false,
  });

  const reply = interaction.output_text?.trim();
  if (!reply) {
    throw new Error('Alisha belum menerima respons dari AI. Silakan coba tanyakan ulang.');
  }

  return {
    reply,
    model: ALISHA_MODEL,
    contextDate: params.db.settings.operationalDate,
  };
}
