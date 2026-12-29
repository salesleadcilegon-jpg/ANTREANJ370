import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, Layers, Printer, Sparkles, TrendingUp } from 'lucide-react';
import type { PublicQueueSnapshot } from '../types/buddyQueue';
import { calculateCrPercent, generateWeeklyInsights } from '../utils/weeklyInsights';
import { formatDurationSeconds, formatIdr } from '../utils/wibTime';
import { Button3D } from '../components/Button3D';
import { SmtAvatar } from '../components/SmtAvatar';

interface AnalyticsDashboardProps {
  snapshot: PublicQueueSnapshot;
  lockedEmployeeId?: string;
  lockedEmployeeName?: string;
}

const CHART_COLORS = ['#233A2B', '#FF3B1A', '#8F7A54', '#C8230B', '#4B6B56', '#B9A787'];
const TOOLTIP_STYLE = {
  backgroundColor: '#233A2B',
  borderColor: '#FF3B1A',
  color: '#EADBBF',
  borderRadius: '12px',
  fontSize: '12px',
};

export function AnalyticsDashboard({
  snapshot,
  lockedEmployeeId,
  lockedEmployeeName,
}: AnalyticsDashboardProps) {
  const isPersonalMode = Boolean(lockedEmployeeId);
  const availableDates = useMemo(() => {
    const set = new Set<string>([snapshot.settings.operationalDate]);
    for (const s of snapshot.allSessions) set.add(s.date);
    for (const r of snapshot.dailyReports) set.add(r.date);
    return Array.from(set).sort().reverse();
  }, [snapshot]);

  const [dateFilter, setDateFilter] = useState<string>(snapshot.settings.operationalDate);
  const [smtFilter, setSmtFilter] = useState<string>(lockedEmployeeId ?? 'ALL');
  const [entranceFilter, setEntranceFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [showAllInsights, setShowAllInsights] = useState<boolean>(false);
  const effectiveSmtFilter = lockedEmployeeId ?? smtFilter;

  const smtLookup = useMemo(
    () => new Map(snapshot.smtMaster.map((s) => [s.employeeId, s])),
    [snapshot.smtMaster],
  );

  const filteredSessions = useMemo(() => {
    return snapshot.allSessions.filter((s) => {
      if (dateFilter !== 'ALL' && s.date !== dateFilter) return false;
      if (effectiveSmtFilter !== 'ALL' && s.employeeId !== effectiveSmtFilter) return false;
      if (entranceFilter !== 'ALL' && s.entrance !== entranceFilter) return false;
      if (statusFilter !== 'ALL' && s.transactionStatus !== statusFilter) return false;
      return true;
    });
  }, [snapshot.allSessions, dateFilter, effectiveSmtFilter, entranceFilter, statusFilter]);

  const filteredTransactions = useMemo(() => {
    return snapshot.allTransactions.filter((t) => {
      if (dateFilter !== 'ALL' && t.date !== dateFilter) return false;
      if (effectiveSmtFilter !== 'ALL' && t.employeeId !== effectiveSmtFilter) return false;
      if (entranceFilter !== 'ALL' && t.entrance !== entranceFilter) return false;
      if (statusFilter === 'NO_TRANSACTION') return false;
      return true;
    });
  }, [snapshot.allTransactions, dateFilter, effectiveSmtFilter, entranceFilter, statusFilter]);

  const kpis = useMemo(() => {
    const completed = filteredSessions.filter((s) => s.sessionStatus === 'COMPLETED');
    const success = completed.filter((s) => s.transactionStatus === 'SUCCESS');
    const noTx = completed.filter((s) => s.transactionStatus === 'NO_TRANSACTION');
    const crPercent = calculateCrPercent(success.length, completed.length);
    const totalSales = filteredTransactions.reduce((sum, t) => sum + t.transactionValue, 0);
    const avgDurationSec =
      completed.length > 0
        ? Math.round(completed.reduce((sum, s) => sum + s.durationSeconds, 0) / completed.length)
        : 0;

    const activeSmtsCount = snapshot.smtMaster.filter((s) => s.activeStatus === 'ACTIVE').length;

    const salesBySmt = new Map<string, { name: string; total: number }>();
    for (const t of filteredTransactions) {
      const curr = salesBySmt.get(t.employeeId) ?? { name: t.smtName, total: 0 };
      curr.total += t.transactionValue;
      salesBySmt.set(t.employeeId, curr);
    }
    let topPerformer = 'Belum ada';
    let topAmount = 0;
    for (const entry of salesBySmt.values()) {
      if (entry.total > topAmount) {
        topAmount = entry.total;
        topPerformer = `${entry.name} (${formatIdr(entry.total)})`;
      }
    }

    return {
      totalSmt: activeSmtsCount,
      totalBuddy: filteredSessions.length,
      completedBuddy: completed.length,
      successfulTransactions: success.length,
      noTransactions: noTx.length,
      crPercent,
      totalSales,
      avgDurationSec,
      topPerformer,
    };
  }, [filteredSessions, filteredTransactions, snapshot]);

  const scopedMtdSales = useMemo(() => {
    const list = snapshot.smtSalesMtd ?? [];
    if (!isPersonalMode || !lockedEmployeeId) return list;
    return list.filter(
      (r) => r.employeeId.toUpperCase() === lockedEmployeeId.toUpperCase(),
    );
  }, [snapshot.smtSalesMtd, isPersonalMode, lockedEmployeeId]);

  // Weekly Casual Insights (computed strictly from recorded data in the 7-day rolling window)
  const weeklyInsights = useMemo(
    () =>
      generateWeeklyInsights({
        smtMaster: isPersonalMode
          ? snapshot.smtMaster.filter((s) => s.employeeId === lockedEmployeeId)
          : snapshot.smtMaster,
        sessions: isPersonalMode
          ? snapshot.allSessions.filter((s) => s.employeeId === lockedEmployeeId)
          : snapshot.allSessions,
        transactions: isPersonalMode
          ? snapshot.allTransactions.filter((t) => t.employeeId === lockedEmployeeId)
          : snapshot.allTransactions,
        smtSalesMtd: scopedMtdSales,
      }),
    [
      snapshot.smtMaster,
      snapshot.allSessions,
      snapshot.allTransactions,
      scopedMtdSales,
      isPersonalMode,
      lockedEmployeeId,
    ],
  );

  // Merge Weekly Buddy vs SMT_SALES MTD (columns G-T) for grouped BarChart & table
  const mtdCompareRows = useMemo(() => {
    const weeklyByEmp = new Map(
      weeklyInsights.smtInsights.map((i) => [i.employeeId.toUpperCase(), i]),
    );
    const seen = new Set<string>();
    const rows: Array<{
      employeeId: string;
      smtName: string;
      shortName: string;
      category: string;
      targetMtd: number;
      actualMtd: number;
      gap: number;
      achievementPercent: number;
      buddySales: number;
      buddyCount: number;
      buddySharePct: number;
      targetMillion: number;
      actualMillion: number;
      buddyMillion: number;
      updatedDate: string;
      deptBreakdown: Array<{ dept: string; sales: number }>;
    }> = [];

    for (const mtd of scopedMtdSales) {
      const key = mtd.employeeId.toUpperCase();
      seen.add(key);
      const w = weeklyByEmp.get(key);
      const buddySales = w?.successSalesValue ?? 0;
      const sharePct =
        mtd.actualMtd > 0 ? Number(((buddySales / mtd.actualMtd) * 100).toFixed(1)) : 0;
      rows.push({
        employeeId: mtd.employeeId,
        smtName: mtd.smtName,
        shortName: mtd.smtName.split(' ')[0] || mtd.employeeId,
        category: mtd.category || 'AVERAGE',
        targetMtd: mtd.targetMtd,
        actualMtd: mtd.actualMtd,
        gap: mtd.gap,
        achievementPercent: mtd.achievementPercent,
        buddySales,
        buddyCount: w?.totalBuddy ?? 0,
        buddySharePct: sharePct,
        targetMillion: Number((mtd.targetMtd / 1_000_000).toFixed(2)),
        actualMillion: Number((mtd.actualMtd / 1_000_000).toFixed(2)),
        buddyMillion: Number((buddySales / 1_000_000).toFixed(2)),
        updatedDate: mtd.updatedDate,
        deptBreakdown: mtd.deptBreakdown ?? [],
      });
    }

    // Include active SMTs that already have Buddy sales even if not yet listed in SMT_SALES
    for (const w of weeklyInsights.smtInsights) {
      const key = w.employeeId.toUpperCase();
      if (seen.has(key)) continue;
      if (w.totalBuddy === 0 && scopedMtdSales.length > 0) continue;
      rows.push({
        employeeId: w.employeeId,
        smtName: w.smtName,
        shortName: w.smtName.split(' ')[0] || w.employeeId,
        category: 'BELUM SYNC',
        targetMtd: 0,
        actualMtd: 0,
        gap: 0,
        achievementPercent: 0,
        buddySales: w.successSalesValue,
        buddyCount: w.totalBuddy,
        buddySharePct: 0,
        targetMillion: 0,
        actualMillion: 0,
        buddyMillion: Number((w.successSalesValue / 1_000_000).toFixed(2)),
        updatedDate: weeklyInsights.mtdUpdatedDate,
        deptBreakdown: [],
      });
    }

    return rows.sort((a, b) => b.actualMtd - a.actualMtd || b.buddySales - a.buddySales);
  }, [scopedMtdSales, weeklyInsights]);

  // Per-SMT aggregated data for charts including CR%
  const smtChartData = useMemo(() => {
    const map = new Map<
      string,
      {
        employeeId: string;
        name: string;
        salesMillion: number;
        totalSales: number;
        sessions: number;
        completed: number;
        success: number;
        fail: number;
        crPercent: number;
        totalDurationMin: number;
        avgDurationMin: number;
      }
    >();

    for (const smt of snapshot.smtMaster.filter((s) => s.activeStatus === 'ACTIVE')) {
      if (effectiveSmtFilter !== 'ALL' && smt.employeeId !== effectiveSmtFilter) continue;
      map.set(smt.employeeId, {
        employeeId: smt.employeeId,
        name: smt.smtName.split(' ')[0],
        salesMillion: 0,
        totalSales: 0,
        sessions: 0,
        completed: 0,
        success: 0,
        fail: 0,
        crPercent: 0,
        totalDurationMin: 0,
        avgDurationMin: 0,
      });
    }

    for (const s of filteredSessions) {
      const row = map.get(s.employeeId) ?? {
        employeeId: s.employeeId,
        name: s.smtName.split(' ')[0],
        salesMillion: 0,
        totalSales: 0,
        sessions: 0,
        completed: 0,
        success: 0,
        fail: 0,
        crPercent: 0,
        totalDurationMin: 0,
        avgDurationMin: 0,
      };
      row.sessions += 1;
      if (s.sessionStatus === 'COMPLETED') {
        row.completed += 1;
        if (s.transactionStatus === 'SUCCESS') row.success += 1;
        if (s.transactionStatus === 'NO_TRANSACTION') row.fail += 1;
      }
      row.totalDurationMin += s.durationSeconds / 60;
      map.set(s.employeeId, row);
    }

    for (const t of filteredTransactions) {
      const row = map.get(t.employeeId);
      if (row) {
        row.totalSales += t.transactionValue;
        row.salesMillion = Number((row.totalSales / 1_000_000).toFixed(2));
      }
    }

    return Array.from(map.values())
      .map((r) => ({
        ...r,
        crPercent: calculateCrPercent(r.success, r.completed),
        avgDurationMin: r.sessions > 0 ? Number((r.totalDurationMin / r.sessions).toFixed(1)) : 0,
      }))
      .sort((a, b) => b.totalSales - a.totalSales || b.crPercent - a.crPercent);
  }, [snapshot.smtMaster, filteredSessions, filteredTransactions, effectiveSmtFilter]);

  const ratioData = useMemo(() => {
    const successCount = filteredSessions.filter((s) => s.transactionStatus === 'SUCCESS').length;
    const noTxCount = filteredSessions.filter((s) => s.transactionStatus === 'NO_TRANSACTION').length;
    return [
      { name: 'Berhasil Transaksi', value: successCount, color: '#233A2B' },
      { name: 'Gagal Transaksi', value: noTxCount, color: '#FF3B1A' },
    ];
  }, [filteredSessions]);

  const hourlyData = useMemo(() => {
    const hoursMap = new Map<string, { hour: string; salesMillion: number; txCount: number }>();
    for (let h = 10; h <= 22; h++) {
      const label = `${String(h).padStart(2, '0')}:00`;
      hoursMap.set(label, { hour: label, salesMillion: 0, txCount: 0 });
    }
    for (const t of filteredTransactions) {
      const hh = t.transactionTime.slice(11, 13);
      const label = `${hh}:00`;
      const bucket = hoursMap.get(label) ?? { hour: label, salesMillion: 0, txCount: 0 };
      bucket.salesMillion = Number((bucket.salesMillion + t.transactionValue / 1_000_000).toFixed(2));
      bucket.txCount += 1;
      hoursMap.set(label, bucket);
    }
    return Array.from(hoursMap.values());
  }, [filteredTransactions]);

  const handleExportCsv = () => {
    const headers = [
      'Session_ID',
      'Date',
      'Employee_ID',
      'SMT_Name',
      'Entrance',
      'Standby_Slot',
      'Start_Time',
      'End_Time',
      'Duration_Seconds',
      'Session_Status',
      'Transaction_Status',
      'Transaction_Value_IDR',
      'Fpro_Count',
      'Comser_Value',
      'Pending_Value',
      'Pending_Reason',
    ];
    const rows = filteredSessions.map((s) => [
      s.sessionId,
      s.date,
      s.employeeId,
      `"${s.smtName.replace(/"/g, '""')}"`,
      `"${s.entrance.replace(/"/g, '""')}"`,
      s.standbySlot,
      s.startTime,
      s.endTime ?? '',
      s.durationSeconds,
      s.sessionStatus,
      s.transactionStatus,
      s.transactionValue,
      s.fproCount ?? 0,
      s.comserValue ?? 0,
      s.pendingValue ?? 0,
      `"${String(s.pendingReason ?? '').replace(/"/g, '""')}"`,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `buddy-queue-report-${dateFilter}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Header + Export / Print */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#233A2B]/15">
        <div>
          <p className="text-xs font-bold text-[#FF3B1A] uppercase tracking-wider">
            {isPersonalMode
              ? `Dashboard Pribadi SMT · ${lockedEmployeeId}`
              : 'Dashboard Publik · Data Aktual Operasional'}
          </p>
          <h1 className="text-xl sm:text-3xl font-bold text-[#233A2B] tracking-tight">
            {isPersonalMode
              ? `Performa & CR Pribadi ${lockedEmployeeName ?? lockedEmployeeId}`
              : 'Performa Harian, CR Transaksi & Weekly Insight'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3 no-print">
          <Button3D variant="navy" size="sm" onClick={handleExportCsv} icon={<Download className="w-4 h-4" />}>
            Export CSV
          </Button3D>
          <Button3D variant="emerald" size="sm" onClick={() => window.print()} icon={<Printer className="w-4 h-4" />}>
            Cetak Laporan
          </Button3D>
        </div>
      </div>

      {/* Filters */}
      <div
        className={`grid grid-cols-1 sm:grid-cols-2 ${
          isPersonalMode ? 'lg:grid-cols-3' : 'lg:grid-cols-4'
        } gap-3 no-print`}
      >
        <div>
          <label htmlFor="filter-date" className="block text-xs font-semibold text-[#233A2B]/75 mb-1">
            Tanggal Operasional
          </label>
          <select
            id="filter-date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-[#FAF4E9] border border-[#233A2B]/20 text-sm text-[#233A2B] focus:outline-none focus:border-[#FF3B1A]"
          >
            <option value="ALL">Semua Tanggal</option>
            {availableDates.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>

        {!isPersonalMode && (
          <div>
            <label htmlFor="filter-smt" className="block text-xs font-semibold text-[#233A2B]/75 mb-1">
              Filter SMT
            </label>
            <select
              id="filter-smt"
              value={smtFilter}
              onChange={(e) => setSmtFilter(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#FAF4E9] border border-[#233A2B]/20 text-sm text-[#233A2B] focus:outline-none focus:border-[#FF3B1A]"
            >
              <option value="ALL">Semua SMT</option>
              {snapshot.smtMaster.map((s) => (
                <option key={s.employeeId} value={s.employeeId}>
                  {s.smtName}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label htmlFor="filter-entrance" className="block text-xs font-semibold text-[#233A2B]/75 mb-1">
            Entrance
          </label>
          <select
            id="filter-entrance"
            value={entranceFilter}
            onChange={(e) => setEntranceFilter(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-[#FAF4E9] border border-[#233A2B]/20 text-sm text-[#233A2B] focus:outline-none focus:border-[#FF3B1A]"
          >
            <option value="ALL">Semua Entrance</option>
            <option value="Gate Entrance 1, Floor 1">Gate Entrance 1, Floor 1</option>
            <option value="Gate Entrance 2, Floor 2">Gate Entrance 2, Floor 2</option>
          </select>
        </div>

        <div>
          <label htmlFor="filter-status" className="block text-xs font-semibold text-[#233A2B]/75 mb-1">
            Status Transaksi
          </label>
          <select
            id="filter-status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-[#FAF4E9] border border-[#233A2B]/20 text-sm text-[#233A2B] focus:outline-none focus:border-[#FF3B1A]"
          >
            <option value="ALL">Semua Status</option>
            <option value="SUCCESS">Berhasil Transaksi</option>
            <option value="NO_TRANSACTION">Gagal Transaksi</option>
            <option value="PENDING">Sedang Berjalan</option>
          </select>
        </div>
      </div>

      {/* 8 KPI Cards including CR Transaksi */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl glass-panel p-4">
          <div className="text-xs font-medium text-[#233A2B]/65">Total Buddy</div>
          <div className="mt-1 text-2xl font-mono-tabular font-bold text-[#233A2B]">
            {kpis.totalBuddy}
          </div>
          <div className="text-[11px] text-[#233A2B]/60 mt-0.5">
            {kpis.completedBuddy} sesi selesai ·{' '}
            {isPersonalMode ? 'Sesi pribadi' : `${kpis.totalSmt} SMT aktif`}
          </div>
        </div>

        <div className="rounded-2xl glass-panel p-4">
          <div className="text-xs font-medium text-[#233A2B]/65">Berhasil Transaksi</div>
          <div className="mt-1 text-2xl font-mono-tabular font-bold text-[#233A2B]">
            {kpis.successfulTransactions}
          </div>
          <div className="text-[11px] text-[#233A2B]/60 mt-0.5">Closing dengan nota</div>
        </div>

        <div className="rounded-2xl glass-panel p-4">
          <div className="text-xs font-medium text-[#233A2B]/65">Gagal Transaksi</div>
          <div className="mt-1 text-2xl font-mono-tabular font-bold text-[#FF3B1A]">
            {kpis.noTransactions}
          </div>
          <div className="text-[11px] text-[#233A2B]/60 mt-0.5">Tanpa transaksi / belum deal</div>
        </div>

        <div className="rounded-2xl bg-[#233A2B] border border-[#233A2B] p-4 shadow-md text-[#EADBBF]">
          <div className="flex items-center justify-between text-xs text-[#EADBBF]/85">
            <span>CR Transaksi</span>
            <TrendingUp className="w-3.5 h-3.5 text-[#FF3B1A]" />
          </div>
          <div className="mt-1 text-2xl font-mono-tabular font-bold text-[#FF3B1A]">
            {kpis.crPercent}%
          </div>
          <div className="text-[11px] text-[#EADBBF]/70 mt-0.5">
            {kpis.successfulTransactions} berhasil / {kpis.completedBuddy} selesai
          </div>
        </div>

        <div className="rounded-2xl glass-panel p-4">
          <div className="text-xs font-medium text-[#233A2B]/65">Total Nilai Penjualan</div>
          <div className="mt-1 text-xl font-mono-tabular font-bold text-[#233A2B]">
            {formatIdr(kpis.totalSales)}
          </div>
        </div>

        <div className="rounded-2xl glass-panel p-4">
          <div className="text-xs font-medium text-[#233A2B]/65">Rata-rata Durasi Buddy</div>
          <div className="mt-1 text-2xl font-mono-tabular font-bold text-[#233A2B]">
            {formatDurationSeconds(kpis.avgDurationSec)}
          </div>
        </div>

        {!isPersonalMode && (
          <div className="rounded-2xl glass-panel p-4 lg:col-span-2">
            <div className="text-xs font-medium text-[#233A2B]/65">Top Sales Performer</div>
            <div className="mt-1 text-base font-bold text-[#233A2B] truncate">{kpis.topPerformer}</div>
          </div>
        )}
      </div>

      {/* WEEKLY CASUAL INSIGHTS SECTION */}
      <section className="rounded-3xl glass-panel p-5 sm:p-6 space-y-5">
        <div className="space-y-4 pb-4 border-b border-[#233A2B]/14">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#FF3B1A]">
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>
                Weekly Insight Mingguan ({weeklyInsights.windowStartDate} s/d{' '}
                {weeklyInsights.windowEndDate})
              </span>
            </div>
            <h2 className="text-xl font-bold text-[#233A2B] mt-1">
              {isPersonalMode ? 'Rangkuman Santai Minggu Ini' : 'Rangkuman Santai Tim Minggu Ini'}
            </h2>
            <p className="text-sm text-[#233A2B]/80 mt-1.5 leading-relaxed max-w-4xl">
              {weeklyInsights.headlineSummary}
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="rounded-xl bg-white/85 border border-[#233A2B]/14 px-3 py-2.5">
              <div className="text-[11px] font-medium text-[#233A2B]/65">Total Buddy</div>
              <div className="font-mono-tabular font-bold text-lg text-[#233A2B] mt-0.5">
                {weeklyInsights.totalBuddy}
              </div>
              <div className="text-[10px] font-mono-tabular text-[#233A2B]/55">
                {weeklyInsights.successCount} deal · {weeklyInsights.failCount} pending
              </div>
            </div>

            <div className="rounded-xl bg-white/85 border border-[#233A2B]/14 px-3 py-2.5">
              <div className="text-[11px] font-medium text-[#233A2B]/65">Value Berhasil</div>
              <div className="font-mono-tabular font-bold text-base text-[#233A2B] mt-0.5 truncate">
                {formatIdr(weeklyInsights.successSalesValue)}
              </div>
              <div className="text-[10px] text-[#233A2B]/55">Buddy closing</div>
            </div>

            <div className="rounded-xl bg-white/85 border border-[#233A2B]/14 px-3 py-2.5">
              <div className="text-[11px] font-medium text-[#233A2B]/65">Value Pending</div>
              <div className="font-mono-tabular font-bold text-base text-[#FF3B1A] mt-0.5 truncate">
                {formatIdr(weeklyInsights.failedPendingValue)}
              </div>
              <div className="text-[10px] text-[#233A2B]/55">Belum / tidak deal</div>
            </div>

            <div className="rounded-xl bg-white/85 border border-[#233A2B]/14 px-3 py-2.5">
              <div className="text-[11px] font-medium text-[#233A2B]/65">Total Fpro</div>
              <div className="font-mono-tabular font-bold text-lg text-[#233A2B] mt-0.5">
                {weeklyInsights.totalFpro}
              </div>
              <div className="text-[10px] text-[#233A2B]/55">Unit terjual</div>
            </div>

            <div className="rounded-xl bg-white/85 border border-[#233A2B]/14 px-3 py-2.5">
              <div className="text-[11px] font-medium text-[#233A2B]/65">Total Comser</div>
              <div className="font-mono-tabular font-bold text-base text-[#233A2B] mt-0.5 truncate">
                {formatIdr(weeklyInsights.totalComser)}
              </div>
              <div className="text-[10px] text-[#233A2B]/55">Nilai comser</div>
            </div>

            <div className="rounded-xl bg-[#233A2B] border border-[#233A2B] px-3 py-2.5">
              <div className="text-[11px] font-medium text-[#EADBBF]/75">CR Mingguan</div>
              <div className="font-mono-tabular font-bold text-lg text-[#FF3B1A] mt-0.5">
                {weeklyInsights.overallCrPercent}%
              </div>
              <div className="text-[10px] font-mono-tabular text-[#EADBBF]/65">
                {weeklyInsights.completedBuddy} sesi selesai
              </div>
            </div>
          </div>
        </div>

        <div className={`grid grid-cols-1 ${isPersonalMode ? '' : 'md:grid-cols-2 lg:grid-cols-3'} gap-4`}>
          {(showAllInsights || isPersonalMode
            ? weeklyInsights.smtInsights
            : weeklyInsights.smtInsights.slice(0, 6)
          ).map((item) => {
            const master = smtLookup.get(item.employeeId);
            return (
              <div
                key={item.employeeId}
                className="rounded-2xl bg-white/80 border border-[#233A2B]/14 p-4 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <SmtAvatar
                      name={item.smtName}
                      photoUrl={master?.photoUrl}
                      employeeId={item.employeeId}
                      size="md"
                      highlight={item.crPercent >= 60}
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#233A2B] truncate">
                        {item.smtName}
                      </div>
                      <div className="text-xs font-bold text-[#FF3B1A]">
                        {item.archetype}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs text-[#233A2B]/60">CR Mingguan</div>
                    <div className="text-lg font-mono-tabular font-bold text-[#233A2B]">
                      {item.crPercent}%
                    </div>
                  </div>
                </div>

                <p className="text-xs sm:text-sm text-[#233A2B]/85 leading-relaxed">
                  {item.casualInsight}
                </p>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-2.5 border-t border-[#233A2B]/10 text-[11px] font-mono-tabular">
                  <div>
                    <span className="text-[#233A2B]/55 block">Buddy</span>
                    <span className="font-bold text-[#233A2B]">{item.totalBuddy}x</span>
                  </div>
                  <div>
                    <span className="text-[#233A2B]/55 block">Berhasil</span>
                    <span className="font-bold text-[#233A2B] truncate block">
                      {formatIdr(item.successSalesValue)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#233A2B]/55 block">Pending</span>
                    <span className="font-bold text-[#FF3B1A] truncate block">
                      {formatIdr(item.failedPendingValue)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#233A2B]/55 block">Fpro</span>
                    <span className="font-bold text-[#233A2B]">{item.totalFpro}</span>
                  </div>
                  <div>
                    <span className="text-[#233A2B]/55 block">Comser</span>
                    <span className="font-bold text-[#233A2B] truncate block">
                      {formatIdr(item.totalComser)}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {!isPersonalMode && weeklyInsights.smtInsights.length > 6 && (
          <div className="pt-1 flex justify-center">
            <button
              type="button"
              onClick={() => setShowAllInsights((v) => !v)}
              className="px-4 py-2 rounded-xl border border-[#233A2B]/20 bg-white/80 hover:border-[#FF3B1A] text-xs font-bold text-[#233A2B] transition-colors cursor-pointer whitespace-nowrap"
            >
              {showAllInsights
                ? 'Tampilkan Ringkas (6 SMT)'
                : `Tampilkan Semua (${weeklyInsights.smtInsights.length} SMT)`}
            </button>
          </div>
        )}
      </section>

      {/* BUDDY MINGGUAN VS PENCAPAIAN MTD (SMT_SALES KOLOM G–T) */}
      <section className="rounded-3xl glass-panel p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#233A2B]/14">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#FF3B1A]">
              <Layers className="w-4 h-4 shrink-0" />
              <span>Komparasi Buddy vs MTD · Sheet SMT_SALES (Kolom G–T)</span>
            </div>
            <h2 className="text-xl font-bold text-[#233A2B] mt-1">
              {isPersonalMode
                ? 'Kontribusi Buddy ke Pencapaian MTD Saya'
                : 'Perbandingan Buddy Mingguan & Pencapaian MTD Tim'}
            </h2>
            <p className="text-xs text-[#233A2B]/70 mt-1">
              Membandingkan value transaksi Buddy 7 hari terakhir terhadap Target, Actual MTD, Kategori (kolom G), dan rincian departemen (kolom Q–T).
              {weeklyInsights.mtdUpdatedDate ? ` · Update sheet: ${weeklyInsights.mtdUpdatedDate}` : ''}
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 shrink-0 w-full sm:w-auto">
            <div className="rounded-xl bg-white/85 border border-[#233A2B]/14 px-3 py-2">
              <div className="text-[10px] font-medium text-[#233A2B]/60">Target MTD</div>
              <div className="font-mono-tabular font-bold text-sm text-[#233A2B]">
                {formatIdr(weeklyInsights.mtdTotalTarget)}
              </div>
            </div>
            <div className="rounded-xl bg-white/85 border border-[#233A2B]/14 px-3 py-2">
              <div className="text-[10px] font-medium text-[#233A2B]/60">Actual MTD</div>
              <div className="font-mono-tabular font-bold text-sm text-[#233A2B]">
                {formatIdr(weeklyInsights.mtdTotalActual)}
              </div>
            </div>
            <div className="col-span-2 sm:col-span-1 rounded-xl bg-[#233A2B] px-3 py-2">
              <div className="text-[10px] font-medium text-[#EADBBF]/75">% Ach MTD</div>
              <div className="font-mono-tabular font-bold text-sm text-[#FF3B1A]">
                {weeklyInsights.mtdAchievementPct}%
              </div>
            </div>
          </div>
        </div>

        {scopedMtdSales.length === 0 ? (
          <div className="rounded-2xl bg-white/75 border border-[#233A2B]/12 p-6 text-center text-xs text-[#233A2B]/75">
            Data sheet <span className="font-mono-tabular font-bold">SMT_SALES (Kolom G–T)</span> belum tersedia. Buka panel Admin lalu jalankan sinkronisasi Google Sheets agar komparasi MTD tampil di sini.
          </div>
        ) : (
          <div className="space-y-5">
            {/* Grouped Comparison Chart */}
            <div className="rounded-2xl bg-white/75 border border-[#233A2B]/12 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h3 className="text-xs font-bold text-[#233A2B] uppercase tracking-wider">
                  Target MTD vs Actual MTD vs Buddy Minggu Ini (Juta Rp)
                </h3>
                <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-[#233A2B]/75">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#B9A787]" />
                    Target MTD
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#233A2B]" />
                    Actual MTD
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#FF3B1A]" />
                    Buddy 7 Hari
                  </span>
                </div>
              </div>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={mtdCompareRows.slice(0, 12)}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(35,58,43,0.14)" />
                    <XAxis dataKey="shortName" stroke="#233A2B" fontSize={11} />
                    <YAxis stroke="#233A2B" fontSize={11} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Bar
                      dataKey="targetMillion"
                      name="Target MTD (Juta Rp)"
                      fill="#B9A787"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="actualMillion"
                      name="Actual MTD (Juta Rp)"
                      fill="#233A2B"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="buddyMillion"
                      name="Buddy 7 Hari (Juta Rp)"
                      fill="#FF3B1A"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Detailed MTD Comparison Table with Dept Breakdown (Q-T) */}
            <div className="overflow-x-auto rounded-2xl border border-[#233A2B]/14 bg-white/80">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#233A2B]/14 text-[#233A2B]/75 bg-[#EADBBF]/75">
                    <th className="py-3 px-3.5 font-semibold whitespace-nowrap">SMT</th>
                    <th className="py-3 px-3 font-semibold whitespace-nowrap">Kategori (G)</th>
                    <th className="py-3 px-3 font-semibold text-right whitespace-nowrap">Target MTD</th>
                    <th className="py-3 px-3 font-semibold text-right whitespace-nowrap">Actual MTD</th>
                    <th className="py-3 px-3 font-semibold text-right whitespace-nowrap">Gap</th>
                    <th className="py-3 px-3 font-semibold text-right whitespace-nowrap">% Ach</th>
                    <th className="py-3 px-3 font-semibold text-right whitespace-nowrap">Buddy 7 Hari</th>
                    <th className="py-3 px-3 font-semibold text-right whitespace-nowrap">Share</th>
                    <th className="py-3 px-3.5 font-semibold whitespace-nowrap">Dept (Q–T)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#233A2B]/10">
                  {mtdCompareRows.map((row) => (
                    <tr key={row.employeeId} className="hover:bg-[#FAF4E9]">
                      <td className="py-2.5 px-3.5 font-semibold text-[#233A2B] whitespace-nowrap">
                        <div>{row.smtName}</div>
                        <div className="text-[10px] font-mono-tabular text-[#233A2B]/55">
                          {row.employeeId}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`font-mono-tabular text-[11px] font-bold ${
                            row.category === 'STAR'
                              ? 'text-[#FF3B1A]'
                              : 'text-[#233A2B]/75'
                          }`}
                        >
                          {row.category}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular text-[#233A2B]/80 whitespace-nowrap">
                        {formatIdr(row.targetMtd)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular font-bold text-[#233A2B] whitespace-nowrap">
                        {formatIdr(row.actualMtd)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono-tabular font-semibold whitespace-nowrap ${
                          row.gap >= 0 ? 'text-[#233A2B]' : 'text-[#B8250D]'
                        }`}
                      >
                        {formatIdr(row.gap)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular font-bold text-[#233A2B] whitespace-nowrap">
                        {row.achievementPercent}%
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular font-bold text-[#FF3B1A] whitespace-nowrap">
                        {row.buddySales > 0 ? formatIdr(row.buddySales) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular text-[#233A2B]/80 whitespace-nowrap">
                        {row.buddySharePct > 0 ? `${row.buddySharePct}%` : '—'}
                      </td>
                      <td className="py-2.5 px-3.5 text-[11px] text-[#233A2B]/80 min-w-[160px]">
                        {row.deptBreakdown.length > 0 ? (
                          <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 font-mono-tabular">
                            {row.deptBreakdown.slice(0, 3).map((d) => (
                              <span key={d.dept} className="whitespace-nowrap">
                                <strong className="text-[#233A2B]">{d.dept}</strong>{' '}
                                {formatIdr(d.sales)}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-[#233A2B]/40">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* 6 Analytics Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. Transaction Value per SMT */}
        <div className="rounded-2xl glass-panel p-5">
          <h2 className="text-sm font-bold text-[#233A2B] mb-4">
            1. Nilai Transaksi per SMT (Juta Rp)
          </h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={smtChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(35,58,43,0.14)" />
                <XAxis dataKey="name" stroke="#233A2B" fontSize={12} />
                <YAxis stroke="#233A2B" fontSize={12} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar
                  dataKey="salesMillion"
                  name="Penjualan (Juta Rp)"
                  fill="#FF3B1A"
                  radius={[6, 6, 0, 0]}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 2. CR Transaksi per SMT (%) */}
        <div className="rounded-2xl glass-panel p-5">
          <h2 className="text-sm font-bold text-[#233A2B] mb-4">
            2. Conversion Rate (CR %) per SMT
          </h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={smtChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(35,58,43,0.14)" />
                <XAxis dataKey="name" stroke="#233A2B" fontSize={12} />
                <YAxis stroke="#233A2B" fontSize={12} domain={[0, 100]} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar
                  dataKey="crPercent"
                  name="CR Transaksi (%)"
                  fill="#233A2B"
                  radius={[6, 6, 0, 0]}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 3. Sales Performance & CR Ranking */}
        <div className="rounded-2xl glass-panel p-5">
          <h2 className="text-sm font-bold text-[#233A2B] mb-4">
            {isPersonalMode
              ? '3. Ringkasan Performa & CR Pribadi'
              : '3. Peringkat Performa, CR & Value Penjualan'}
          </h2>
          <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
            {smtChartData.map((row, idx) => (
              <div
                key={row.employeeId}
                className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-white/80 border border-[#233A2B]/14"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-mono-tabular text-xs font-bold text-[#FF3B1A] w-6 shrink-0">
                    #{idx + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#233A2B] truncate">{row.name}</div>
                    <div className="text-[11px] font-mono-tabular text-[#233A2B]/65">
                      {row.sessions} buddy · {row.success} berhasil · {row.fail} gagal · CR{' '}
                      <span className="text-[#FF3B1A] font-bold">{row.crPercent}%</span>
                    </div>
                  </div>
                </div>
                <span className="font-mono-tabular text-sm font-bold text-[#233A2B] shrink-0">
                  {formatIdr(row.totalSales)}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* 4. Successful vs No-Transaction Ratio */}
        <div className="rounded-2xl glass-panel p-5">
          <h2 className="text-sm font-bold text-[#233A2B] mb-4">
            4. Rasio Berhasil vs Gagal Transaksi
          </h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={ratioData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={55}
                  outerRadius={88}
                  paddingAngle={3}
                  isAnimationActive={false}
                >
                  {ratioData.map((entry, idx) => (
                    <Cell
                      key={entry.name}
                      fill={entry.color || CHART_COLORS[idx % CHART_COLORS.length]}
                    />
                  ))}
                </Pie>
                <Tooltip contentStyle={TOOLTIP_STYLE} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 5. Hourly Transaction Performance */}
        <div className="rounded-2xl glass-panel p-5">
          <h2 className="text-sm font-bold text-[#233A2B] mb-4">
            5. Performa Transaksi per Jam (WIB)
          </h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={hourlyData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(35,58,43,0.14)" />
                <XAxis dataKey="hour" stroke="#233A2B" fontSize={12} />
                <YAxis stroke="#233A2B" fontSize={12} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Area
                  type="monotone"
                  dataKey="salesMillion"
                  name="Penjualan (Juta Rp)"
                  stroke="#FF3B1A"
                  fill="#FF3B1A"
                  fillOpacity={0.2}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 6. Buddy Duration Analysis */}
        <div className="rounded-2xl glass-panel p-5">
          <h2 className="text-sm font-bold text-[#233A2B] mb-4">
            6. Rata-Rata Durasi Layanan per SMT (Menit)
          </h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={smtChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(35,58,43,0.14)" />
                <XAxis dataKey="name" stroke="#233A2B" fontSize={12} />
                <YAxis stroke="#233A2B" fontSize={12} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar
                  dataKey="avgDurationMin"
                  name="Rata-rata (Menit)"
                  fill="#8F7A54"
                  radius={[6, 6, 0, 0]}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Detailed Transactions & Session History Table */}
      <div className="rounded-2xl glass-panel overflow-hidden">
        <div className="px-5 py-4 border-b border-[#233A2B]/14 flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#233A2B] uppercase tracking-wide">
            Riwayat Sesi &amp; Transaksi ({filteredSessions.length})
          </h2>
          <span className="text-xs font-mono-tabular font-semibold text-[#233A2B]/75">
            Total Penjualan Terfilter: {formatIdr(kpis.totalSales)}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-[#233A2B]/14 text-[#233A2B]/75 bg-[#EADBBF]/75">
                <th className="py-3 px-4 font-semibold">Tanggal</th>
                <th className="py-3 px-4 font-semibold">SMT</th>
                <th className="py-3 px-4 font-semibold">Slot / Entrance</th>
                <th className="py-3 px-4 font-semibold">Durasi</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Nilai &amp; Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#233A2B]/10">
              {filteredSessions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[#233A2B]/65">
                    Belum ada sesi buddy tercatat untuk filter ini.
                  </td>
                </tr>
              ) : (
                filteredSessions.map((s) => (
                  <tr key={s.sessionId} className="hover:bg-white/60">
                    <td className="py-3 px-4 font-mono-tabular text-[#233A2B]/80">
                      {s.date} · {s.startTime.slice(11, 16)}
                    </td>
                    <td className="py-3 px-4 font-semibold text-[#233A2B]">
                      {s.smtName}{' '}
                      <span className="text-xs font-mono-tabular text-[#233A2B]/60">
                        ({s.employeeId})
                      </span>
                    </td>
                    <td className="py-3 px-4 text-[#233A2B]/80">
                      <span className="font-mono-tabular text-[#FF3B1A] font-bold">
                        {s.standbySlot}
                      </span>{' '}
                      · {s.entrance}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-[#233A2B]/80">
                      {formatDurationSeconds(s.durationSeconds)}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={
                          s.transactionStatus === 'SUCCESS'
                            ? 'text-[#233A2B] font-bold'
                            : s.sessionStatus === 'ACTIVE'
                              ? 'text-[#233A2B]/85 font-semibold'
                              : 'text-[#FF3B1A] font-bold'
                        }
                      >
                        {s.transactionStatus === 'SUCCESS'
                          ? 'Berhasil'
                          : s.sessionStatus === 'ACTIVE'
                            ? 'Aktif'
                            : s.sessionStatus === 'CANCELLED'
                              ? 'Dibatalkan'
                              : 'Pending'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular">
                      {s.transactionStatus === 'SUCCESS' ? (
                        <div>
                          <div className="font-bold text-[#233A2B]">
                            {s.transactionValue > 0 ? formatIdr(s.transactionValue) : '—'}
                          </div>
                          {((s.fproCount ?? 0) > 0 || (s.comserValue ?? 0) > 0) && (
                            <div className="text-[11px] text-[#233A2B]/65">
                              Fpro {s.fproCount ?? 0} · Comser {formatIdr(s.comserValue ?? 0)}
                            </div>
                          )}
                        </div>
                      ) : s.transactionStatus === 'NO_TRANSACTION' ? (
                        <div>
                          <div className="font-bold text-[#FF3B1A]">
                            {(s.pendingValue ?? 0) > 0 ? formatIdr(s.pendingValue ?? 0) : 'Pending'}
                          </div>
                          {s.pendingReason && (
                            <div className="text-[11px] text-[#233A2B]/65 truncate max-w-[200px] ml-auto">
                              {s.pendingReason}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-[#233A2B]/45">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Daily Reports Archive (public/admin view only) */}
      {!isPersonalMode && snapshot.dailyReports.length > 0 && (
        <div className="rounded-2xl glass-panel overflow-hidden">
          <div className="px-5 py-4 border-b border-[#233A2B]/14">
            <h2 className="text-sm font-bold text-[#233A2B] uppercase tracking-wide">
              Arsip Laporan Closing Harian (DAILY_REPORT)
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-[#233A2B]/14 text-[#233A2B]/75 bg-[#EADBBF]/75">
                  <th className="py-3 px-4 font-semibold">Tanggal</th>
                  <th className="py-3 px-4 font-semibold">Total Buddy</th>
                  <th className="py-3 px-4 font-semibold">Berhasil</th>
                  <th className="py-3 px-4 font-semibold">Gagal</th>
                  <th className="py-3 px-4 font-semibold">CR</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Total Penjualan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#233A2B]/10">
                {snapshot.dailyReports.map((r) => {
                  const rowCr = calculateCrPercent(
                    r.successfulTransactions,
                    r.successfulTransactions + r.noTransactions,
                  );
                  return (
                    <tr key={r.date} className="hover:bg-white/60">
                      <td className="py-3 px-4 font-mono-tabular text-[#233A2B] font-semibold">
                        {r.date}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-[#233A2B]/80">
                        {r.totalBuddy}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular font-bold text-[#233A2B]">
                        {r.successfulTransactions}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular font-bold text-[#FF3B1A]">
                        {r.noTransactions}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular font-bold text-[#233A2B]">
                        {rowCr}%
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-xs text-[#233A2B]/75">
                        {r.reportStatus}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular font-bold text-[#233A2B]">
                        {formatIdr(r.totalSales)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
