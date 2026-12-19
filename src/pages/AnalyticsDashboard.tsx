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
import { Download, Printer, Sparkles, TrendingUp } from 'lucide-react';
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
      }),
    [snapshot.smtMaster, snapshot.allSessions, snapshot.allTransactions, isPersonalMode, lockedEmployeeId],
  );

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
    ];
    const rows = filteredSessions.map((s) => [
      s.sessionId,
      s.date,
      s.employeeId,
      `"${s.smtName}"`,
      `"${s.entrance}"`,
      s.standbySlot,
      s.startTime,
      s.endTime ?? '',
      s.durationSeconds,
      s.sessionStatus,
      s.transactionStatus,
      s.transactionValue,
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
      <section className="rounded-3xl glass-panel p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#233A2B]/14">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#FF3B1A]">
              <Sparkles className="w-4 h-4" />
              Weekly Insight Karakteristik SMT ({weeklyInsights.windowStartDate} s/d{' '}
              {weeklyInsights.windowEndDate})
            </div>
            <h2 className="text-xl font-bold text-[#233A2B] mt-1">
              {isPersonalMode ? 'Rangkuman Santai Minggu Ini' : 'Rangkuman Santai Tim Minggu Ini'}
            </h2>
            <p className="text-sm text-[#233A2B]/80 mt-1.5 leading-relaxed max-w-4xl">
              {weeklyInsights.headlineSummary}
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 shrink-0">
            <div className="rounded-xl bg-white/85 border border-[#233A2B]/14 px-3 py-2 text-center">
              <div className="text-[11px] text-[#233A2B]/60">Buddy 7 Hari</div>
              <div className="font-mono-tabular font-bold text-base text-[#233A2B]">
                {weeklyInsights.totalBuddy}
              </div>
            </div>
            <div className="rounded-xl bg-white/85 border border-[#233A2B]/14 px-3 py-2 text-center">
              <div className="text-[11px] text-[#233A2B]/60">Berhasil</div>
              <div className="font-mono-tabular font-bold text-base text-[#233A2B]">
                {weeklyInsights.successCount}
              </div>
            </div>
            <div className="rounded-xl bg-white/85 border border-[#233A2B]/14 px-3 py-2 text-center">
              <div className="text-[11px] text-[#233A2B]/60">Gagal</div>
              <div className="font-mono-tabular font-bold text-base text-[#FF3B1A]">
                {weeklyInsights.failCount}
              </div>
            </div>
            <div className="rounded-xl bg-[#233A2B] border border-[#233A2B] px-3 py-2 text-center">
              <div className="text-[11px] text-[#EADBBF]/75">CR Mingguan</div>
              <div className="font-mono-tabular font-bold text-base text-[#FF3B1A]">
                {weeklyInsights.overallCrPercent}%
              </div>
            </div>
          </div>
        </div>

        <div className={`grid grid-cols-1 ${isPersonalMode ? '' : 'md:grid-cols-2'} gap-4`}>
          {weeklyInsights.smtInsights.map((item) => {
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

                <div className="grid grid-cols-4 gap-2 pt-2.5 border-t border-[#233A2B]/10 text-[11px] font-mono-tabular">
                  <div>
                    <span className="text-[#233A2B]/55 block">Aktif Buddy</span>
                    <span className="font-bold text-[#233A2B]">{item.totalBuddy}x</span>
                  </div>
                  <div>
                    <span className="text-[#233A2B]/55 block">Berhasil / Gagal</span>
                    <span className="font-bold text-[#233A2B]">{item.successCount}</span>
                    <span className="text-[#233A2B]/45"> / </span>
                    <span className="font-bold text-[#FF3B1A]">{item.failCount}</span>
                  </div>
                  <div className="col-span-2 text-right">
                    <span className="text-[#233A2B]/55 block">Value Transaksi</span>
                    <span className="font-bold text-[#233A2B]">{formatIdr(item.totalSales)}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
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
                <th className="py-3 px-4 font-semibold text-right">Nilai Transaksi</th>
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
                              : 'Gagal Transaksi'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular font-bold text-[#233A2B]">
                      {s.transactionValue > 0 ? formatIdr(s.transactionValue) : '—'}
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
