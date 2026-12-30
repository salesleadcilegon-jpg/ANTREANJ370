import { useEffect, useMemo, useState } from 'react';
import {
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
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Target,
  TrendingUp,
} from 'lucide-react';
import type { PublicQueueSnapshot } from '../types/buddyQueue';
import {
  buildSmtSpotlightProfiles,
  SPOTLIGHT_DURATION_SECONDS,
} from '../utils/smtSpotlight';
import { normalizePhotoUrl } from '../utils/photoUrl';
import { formatDurationSeconds, formatIdr } from '../utils/wibTime';

interface SmtAchievementShowcaseProps {
  snapshot: PublicQueueSnapshot;
  initialEmployeeId?: string;
}

const CHART_TOOLTIP_STYLE = {
  backgroundColor: '#233A2B',
  border: '1px solid rgba(234,219,191,0.28)',
  borderRadius: '10px',
  color: '#EADBBF',
  fontSize: '12px',
  padding: '8px 12px',
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function SmtAchievementShowcase({
  snapshot,
  initialEmployeeId,
}: SmtAchievementShowcaseProps) {
  const profiles = useMemo(
    () =>
      buildSmtSpotlightProfiles({
        smtMaster: snapshot.smtMaster,
        sessions: snapshot.allSessions,
        transactions: snapshot.allTransactions,
        smtSalesMtd: snapshot.smtSalesMtd,
      }),
    [
      snapshot.smtMaster,
      snapshot.allSessions,
      snapshot.allTransactions,
      snapshot.smtSalesMtd,
    ],
  );

  const [currentIndex, setCurrentIndex] = useState<number>(() => {
    if (!initialEmployeeId) return 0;
    const idx = profiles.findIndex(
      (p) => p.employeeId.toUpperCase() === initialEmployeeId.toUpperCase(),
    );
    return idx >= 0 ? idx : 0;
  });
  const [paused, setPaused] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState(SPOTLIGHT_DURATION_SECONDS);
  const [doughnutMode, setDoughnutMode] = useState<'mtd' | 'outcome'>('mtd');
  const [barMode, setBarMode] = useState<'compare' | 'dept'>('compare');
  const [failedPhotoIds, setFailedPhotoIds] = useState<Record<string, boolean>>({});

  // Keep index valid when SMT list size changes
  useEffect(() => {
    if (profiles.length > 0 && currentIndex >= profiles.length) {
      setCurrentIndex(0);
    }
  }, [profiles.length, currentIndex]);

  // 90-second automatic countdown & slide rotation
  useEffect(() => {
    if (paused || profiles.length <= 1) return;
    const id = window.setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          setCurrentIndex((idx) => (idx + 1) % profiles.length);
          return SPOTLIGHT_DURATION_SECONDS;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [paused, profiles.length]);

  const goToIndex = (nextIdx: number) => {
    if (profiles.length === 0) return;
    const wrapped = ((nextIdx % profiles.length) + profiles.length) % profiles.length;
    setCurrentIndex(wrapped);
    setRemainingSeconds(SPOTLIGHT_DURATION_SECONDS);
  };

  if (profiles.length === 0) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-16">
        <div className="rounded-3xl bg-[#F6EEE0] border border-[#233A2B]/15 p-10 text-center space-y-2">
          <h1 className="text-2xl font-display font-bold text-[#233A2B]">
            Detail Capaian SMT
          </h1>
          <p className="text-sm text-[#233A2B]/70">
            Belum ada data SMT aktif dari Google Sheets <strong>SMT_MASTER</strong> untuk ditampilkan.
          </p>
        </div>
      </div>
    );
  }

  const profile = profiles[currentIndex] ?? profiles[0];
  const resolvedPhoto = normalizePhotoUrl(profile.photoUrl);
  const showPhoto = Boolean(resolvedPhoto && !failedPhotoIds[profile.employeeId]);
  const progressPct = ((SPOTLIGHT_DURATION_SECONDS - remainingSeconds) / SPOTLIGHT_DURATION_SECONDS) * 100;

  const activeDoughnutData =
    doughnutMode === 'mtd' ? profile.mtdDoughnutData : profile.outcomeDoughnutData;
  const activeBarData =
    barMode === 'dept' && profile.deptBarData.length > 0
      ? profile.deptBarData
      : profile.comparisonBarData;

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-5 space-y-5">
      {/* Slim Top Control Bar — strictly outside content cards so controls never overlap */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pb-4 border-b border-[#233A2B]/15">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#233A2B]/70">
            <span className="font-semibold text-[#FF3B1A]">Detail Capaian SMT</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">
              {currentIndex + 1} / {profiles.length}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Periode {profile.windowStartDate} s/d {profile.windowEndDate}
            </span>
            {profile.updatedDate && (
              <>
                <span aria-hidden="true">·</span>
                <span>MTD {profile.updatedDate}</span>
              </>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-[#233A2B] tracking-tight truncate mt-0.5">
            {profile.smtName}
          </h1>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2 shrink-0">
          <label htmlFor="spotlight-smt-select" className="sr-only">
            Pilih SMT
          </label>
          <select
            id="spotlight-smt-select"
            value={profile.employeeId}
            onChange={(e) => {
              const targetIdx = profiles.findIndex((p) => p.employeeId === e.target.value);
              if (targetIdx >= 0) goToIndex(targetIdx);
            }}
            className="h-9 w-full sm:w-auto sm:max-w-[220px] px-3 rounded-lg bg-[#F6EEE0] border border-[#233A2B]/20 text-xs font-semibold text-[#233A2B] focus:outline-none focus:border-[#FF3B1A] cursor-pointer"
          >
            {profiles.map((p) => (
              <option key={p.employeeId} value={p.employeeId}>
                {p.employeeId} — {p.smtName}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => goToIndex(currentIndex - 1)}
              aria-label="SMT Sebelumnya"
              className="h-9 w-9 inline-flex items-center justify-center rounded-lg bg-[#F6EEE0] border border-[#233A2B]/20 text-[#233A2B] hover:border-[#FF3B1A] cursor-pointer shrink-0 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setPaused((v) => !v)}
              aria-label={paused ? 'Lanjutkan rotasi otomatis' : 'Jeda rotasi otomatis'}
              className={`h-9 flex-1 sm:flex-none px-3.5 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer shrink-0 transition-colors ${
                paused
                  ? 'bg-[#FF3B1A] text-white'
                  : 'bg-[#233A2B] text-[#EADBBF] hover:bg-[#2E4B38]'
              }`}
            >
              {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              <span className="font-mono-tabular">{formatCountdown(remainingSeconds)}</span>
            </button>

            <button
              type="button"
              onClick={() => goToIndex(currentIndex + 1)}
              aria-label="SMT Berikutnya"
              className="h-9 w-9 inline-flex items-center justify-center rounded-lg bg-[#F6EEE0] border border-[#233A2B]/20 text-[#233A2B] hover:border-[#FF3B1A] cursor-pointer shrink-0 transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* 90-second linear countdown bar */}
      <div
        className="h-1 w-full bg-[#233A2B]/12 overflow-hidden rounded-full"
        aria-label={`Sisa waktu tampilan ${remainingSeconds} detik`}
      >
        <div
          className="h-full bg-[#FF3B1A] transition-[width] duration-700 ease-linear"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Main Balanced 12-Column Stage */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* LEFT COLUMN: Editorial Profile Photo + Core MTD Summary */}
        <section className="lg:col-span-4 rounded-2xl bg-[#F6EEE0] border border-[#233A2B]/15 overflow-hidden flex flex-col">
          <div className="relative aspect-[4/5] lg:aspect-auto lg:flex-1 lg:min-h-[380px] bg-[#16261B] overflow-hidden">
            {showPhoto ? (
              <img
                key={profile.employeeId}
                src={resolvedPhoto}
                alt={`Foto profil ${profile.smtName}`}
                referrerPolicy="no-referrer"
                onError={() =>
                  setFailedPhotoIds((prev) => ({ ...prev, [profile.employeeId]: true }))
                }
                className="w-full h-full object-cover object-top"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#233A2B] to-[#132118] text-[#EADBBF] p-6">
                <span className="text-6xl font-display font-bold tracking-tight">
                  {getInitials(profile.smtName)}
                </span>
                <span className="mt-2 text-xs text-[#EADBBF]/70">{profile.employeeId}</span>
              </div>
            )}

            <div
              className="pointer-events-none absolute inset-x-0 bottom-0 h-2/5"
              style={{
                background:
                  'linear-gradient(to top, rgba(18,30,22,0.92) 0%, rgba(18,30,22,0.45) 55%, rgba(18,30,22,0) 100%)',
              }}
            />

            <div className="absolute bottom-0 inset-x-0 p-5 text-[#EADBBF]">
              <div className="text-xs font-mono-tabular text-[#EADBBF]/85">
                {profile.employeeId} · {profile.role} · {profile.category}
              </div>
              <h2 className="mt-1 text-2xl font-display font-bold leading-tight text-white">
                {profile.smtName}
              </h2>
              <div className="mt-1 text-xs text-[#EADBBF]/80">{profile.specialty}</div>
            </div>
          </div>

          {/* Flat hairline-separated MTD figures below photo */}
          <div className="grid grid-cols-2 divide-x divide-y divide-[#233A2B]/12 border-t border-[#233A2B]/12 text-left">
            <div className="p-4">
              <div className="text-[11px] text-[#233A2B]/65">Target MTD</div>
              <div className="mt-0.5 text-sm sm:text-base font-mono-tabular font-bold text-[#233A2B] truncate">
                {formatIdr(profile.targetMtd)}
              </div>
            </div>
            <div className="p-4">
              <div className="text-[11px] text-[#233A2B]/65">Aktual MTD</div>
              <div className="mt-0.5 text-sm sm:text-base font-mono-tabular font-bold text-[#233A2B] truncate">
                {formatIdr(profile.actualMtd)}
              </div>
            </div>
            <div className="p-4">
              <div className="text-[11px] text-[#233A2B]/65">Gap MTD</div>
              <div
                className={`mt-0.5 text-sm sm:text-base font-mono-tabular font-bold truncate ${
                  profile.gapMtd >= 0 ? 'text-[#1E7E4E]' : 'text-[#B8250D]'
                }`}
              >
                {profile.gapMtd >= 0 ? '+' : ''}
                {formatIdr(profile.gapMtd)}
              </div>
            </div>
            <div className="p-4">
              <div className="text-[11px] text-[#233A2B]/65">Pencapaian</div>
              <div className="mt-0.5 text-sm sm:text-base font-mono-tabular font-bold text-[#FF3B1A]">
                {profile.achievementPercent}%
              </div>
            </div>
          </div>
        </section>

        {/* RIGHT COLUMN: Interactive Charts, Weekly Metrics, Insights & Action Plan */}
        <div className="lg:col-span-8 flex flex-col gap-5 min-w-0">
          {/* Interactive Doughnut & Bar Charts Row */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Interactive Doughnut Chart */}
            <section className="rounded-2xl bg-[#F6EEE0] border border-[#233A2B]/15 p-5 flex flex-col">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h3 className="text-sm font-bold text-[#233A2B] whitespace-nowrap">
                  Grafik Proporsi
                </h3>
                <div className="inline-flex p-0.5 rounded-lg bg-[#EADBBF] border border-[#233A2B]/12 shrink-0">
                  <button
                    type="button"
                    onClick={() => setDoughnutMode('mtd')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                      doughnutMode === 'mtd'
                        ? 'bg-[#233A2B] text-[#EADBBF]'
                        : 'text-[#233A2B]/75 hover:text-[#233A2B]'
                    }`}
                  >
                    MTD
                  </button>
                  <button
                    type="button"
                    onClick={() => setDoughnutMode('outcome')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                      doughnutMode === 'outcome'
                        ? 'bg-[#233A2B] text-[#EADBBF]'
                        : 'text-[#233A2B]/75 hover:text-[#233A2B]'
                    }`}
                  >
                    Buddy
                  </button>
                </div>
              </div>

              <div className="relative h-[220px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={activeDoughnutData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={62}
                      outerRadius={88}
                      paddingAngle={activeDoughnutData.length > 1 ? 3 : 0}
                      stroke="none"
                      isAnimationActive={false}
                    >
                      {activeDoughnutData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={CHART_TOOLTIP_STYLE}
                      itemStyle={{ color: '#EADBBF' }}
                      labelStyle={{ color: '#EADBBF', fontWeight: 700 }}
                      formatter={(_value, _name, item) => [
                        (item?.payload as { displayValue?: string })?.displayValue ?? '',
                        (item?.payload as { name?: string })?.name ?? '',
                      ]}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-2xl font-mono-tabular font-extrabold text-[#233A2B]">
                    {doughnutMode === 'mtd'
                      ? `${profile.achievementPercent}%`
                      : `${profile.crPercent}%`}
                  </span>
                  <span className="text-[11px] text-[#233A2B]/65">
                    {doughnutMode === 'mtd' ? 'Capaian MTD' : 'CR Closing'}
                  </span>
                </div>
              </div>

              <div className="mt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] text-[#233A2B]/80">
                {activeDoughnutData.map((d) => (
                  <div key={d.name} className="inline-flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: d.color }}
                      aria-hidden="true"
                    />
                    <span>
                      {d.name}: <strong className="font-mono-tabular">{d.displayValue}</strong>
                    </span>
                  </div>
                ))}
              </div>
            </section>

            {/* Interactive Statistic Bar Chart */}
            <section className="rounded-2xl bg-[#F6EEE0] border border-[#233A2B]/15 p-5 flex flex-col">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h3 className="text-sm font-bold text-[#233A2B] whitespace-nowrap">
                  Statistik Nilai (Jt Rp)
                </h3>
                <div className="inline-flex p-0.5 rounded-lg bg-[#EADBBF] border border-[#233A2B]/12 shrink-0">
                  <button
                    type="button"
                    onClick={() => setBarMode('compare')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                      barMode === 'compare'
                        ? 'bg-[#233A2B] text-[#EADBBF]'
                        : 'text-[#233A2B]/75 hover:text-[#233A2B]'
                    }`}
                  >
                    Compare
                  </button>
                  <button
                    type="button"
                    disabled={profile.deptBarData.length === 0}
                    onClick={() => setBarMode('dept')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
                      barMode === 'dept'
                        ? 'bg-[#233A2B] text-[#EADBBF]'
                        : 'text-[#233A2B]/75 hover:text-[#233A2B]'
                    }`}
                  >
                    Dept
                  </button>
                </div>
              </div>

              <div className="h-[220px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={activeBarData}
                    margin={{ top: 10, right: 8, left: -12, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(35,58,43,0.12)" vertical={false} />
                    <XAxis
                      dataKey="label"
                      interval={0}
                      tick={{ fontSize: 11, fill: '#233A2B' }}
                      axisLine={{ stroke: 'rgba(35,58,43,0.2)' }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#233A2B' }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => `${v}Jt`}
                    />
                    <Tooltip
                      contentStyle={CHART_TOOLTIP_STYLE}
                      itemStyle={{ color: '#EADBBF' }}
                      labelStyle={{ color: '#EADBBF', fontWeight: 700 }}
                      formatter={(_value, _name, item) => [
                        (item?.payload as { valueLabel?: string })?.valueLabel ?? '',
                        'Nilai',
                      ]}
                    />
                    <Bar
                      dataKey="value"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={48}
                      isAnimationActive={false}
                    >
                      {activeBarData.map((entry) => (
                        <Cell key={entry.label} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="mt-2 text-center text-[11px] text-[#233A2B]/65">
                {barMode === 'dept' && profile.deptBarData.length > 0
                  ? 'Breakdown kontribusi kategori produk dari SMT_SALES (kolom Q–T).'
                  : 'Perbandingan Target MTD, Aktual MTD, Closing Buddy, dan Pending 7 hari.'}
              </div>
            </section>
          </div>

          {/* Flat Weekly Performance Metric Strip */}
          <section className="rounded-2xl bg-[#F6EEE0] border border-[#233A2B]/15 grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#233A2B]/12">
            <div className="p-4">
              <div className="text-[11px] text-[#233A2B]/65">Total Buddy 7 Hari</div>
              <div className="mt-1 text-xl font-mono-tabular font-bold text-[#233A2B]">
                {profile.totalBuddy}
              </div>
              <div className="text-[11px] text-[#233A2B]/60">
                {profile.successCount} deal · {profile.failCount} pending
              </div>
            </div>
            <div className="p-4">
              <div className="text-[11px] text-[#233A2B]/65">Nilai Berhasil 7 Hari</div>
              <div className="mt-1 text-lg font-mono-tabular font-bold text-[#1E7E4E] truncate">
                {formatIdr(profile.successSalesValue)}
              </div>
              <div className="text-[11px] text-[#233A2B]/60">
                Durasi rata-rata {formatDurationSeconds(profile.avgDurationSeconds)}
              </div>
            </div>
            <div className="p-4">
              <div className="text-[11px] text-[#233A2B]/65">Nilai Pending 7 Hari</div>
              <div className="mt-1 text-lg font-mono-tabular font-bold text-[#B8250D] truncate">
                {formatIdr(profile.failedPendingValue)}
              </div>
              <div className="text-[11px] text-[#233A2B]/60">
                CR Closing {profile.crPercent}%
              </div>
            </div>
            <div className="p-4">
              <div className="text-[11px] text-[#233A2B]/65">Fpro &amp; Comser</div>
              <div className="mt-1 text-lg font-mono-tabular font-bold text-[#233A2B] truncate">
                {profile.totalFpro} Fpro
              </div>
              <div className="text-[11px] font-mono-tabular text-[#233A2B]/65 truncate">
                Comser {formatIdr(profile.totalComser)}
              </div>
            </div>
          </section>

          {/* Insight & Action Plan Mingguan */}
          <section className="rounded-2xl bg-[#F6EEE0] border border-[#233A2B]/15 p-5 grid grid-cols-1 md:grid-cols-2 gap-6 flex-1">
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-[#233A2B]">
                <TrendingUp className="w-4 h-4 text-[#FF3B1A] shrink-0" />
                <h3>Insight Mingguan</h3>
              </div>
              <ul className="space-y-2.5 text-sm text-[#233A2B]/85 leading-relaxed">
                {profile.weeklyInsights.map((insight, idx) => (
                  <li key={idx} className="flex gap-2.5">
                    <span className="font-mono-tabular text-xs font-bold text-[#FF3B1A] pt-0.5 shrink-0">
                      0{idx + 1}
                    </span>
                    <span>{insight}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-3 md:border-l md:border-[#233A2B]/12 md:pl-6">
              <div className="flex items-center gap-2 text-sm font-bold text-[#233A2B]">
                <Target className="w-4 h-4 text-[#1E7E4E] shrink-0" />
                <h3>Action Plan Minggu Ini</h3>
              </div>
              <div className="space-y-3">
                {profile.actionPlans.map((plan, idx) => (
                  <div key={idx} className="space-y-0.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                      <span className="text-sm font-bold text-[#233A2B]">{plan.title}</span>
                      <span
                        className={`text-[11px] font-semibold whitespace-nowrap ${
                          plan.priority === 'Tinggi'
                            ? 'text-[#B8250D]'
                            : plan.priority === 'Pertahankan'
                              ? 'text-[#1E7E4E]'
                              : 'text-[#6F4804]'
                        }`}
                      >
                        Prioritas {plan.priority}
                      </span>
                    </div>
                    <p className="text-xs text-[#233A2B]/78 leading-relaxed">{plan.detail}</p>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
