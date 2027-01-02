import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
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
  Sparkles,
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

function formatIdrCompact(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000_000) {
    return `${sign}Rp ${(abs / 1_000_000_000).toFixed(2).replace('.', ',')} M`;
  }
  if (abs >= 1_000_000) {
    return `${sign}Rp ${(abs / 1_000_000).toFixed(1).replace('.', ',')} Jt`;
  }
  return formatIdr(value);
}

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
  const [direction, setDirection] = useState<1 | -1>(1);
  const [paused, setPaused] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState(SPOTLIGHT_DURATION_SECONDS);
  const [doughnutMode, setDoughnutMode] = useState<'mtd' | 'outcome'>('mtd');
  const [barMode, setBarMode] = useState<'compare' | 'dept'>('compare');
  const [selectedMetric, setSelectedMetric] = useState<string | null>(null);
  const [failedPhotoIds, setFailedPhotoIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (profiles.length > 0 && currentIndex >= profiles.length) {
      setCurrentIndex(0);
    }
  }, [profiles.length, currentIndex]);

  // 60-second (1-minute) live countdown & automatic slide rotation
  useEffect(() => {
    if (paused || profiles.length <= 1) return;
    const id = window.setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          setDirection(1);
          setCurrentIndex((idx) => (idx + 1) % profiles.length);
          setSelectedMetric(null);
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
    setDirection(nextIdx >= currentIndex ? 1 : -1);
    setCurrentIndex(wrapped);
    setRemainingSeconds(SPOTLIGHT_DURATION_SECONDS);
    setSelectedMetric(null);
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
  const progressPct =
    ((SPOTLIGHT_DURATION_SECONDS - remainingSeconds) / SPOTLIGHT_DURATION_SECONDS) * 100;

  const activeDoughnutData =
    doughnutMode === 'mtd' ? profile.mtdDoughnutData : profile.outcomeDoughnutData;
  const activeBarData =
    barMode === 'dept' && profile.deptBarData.length > 0
      ? profile.deptBarData
      : profile.comparisonBarData;

  const ringRadius = 11;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - progressPct / 100);

  return (
    <div className="max-w-[1440px] mx-auto px-3 sm:px-5 py-3 lg:h-[100dvh] lg:overflow-hidden flex flex-col gap-2.5">
      {/* Compact Single-Row Header & Interactive Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-2 border-b border-[#233A2B]/15 shrink-0">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#233A2B]/70 leading-tight">
            <span className="inline-flex items-center gap-1 font-bold text-[#FF3B1A]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#FF3B1A] animate-pulse" />
              Detail Capaian SMT
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular font-semibold">
              {currentIndex + 1} / {profiles.length}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {profile.windowStartDate} s/d {profile.windowEndDate}
            </span>
            {profile.updatedDate && (
              <>
                <span aria-hidden="true">·</span>
                <span>MTD {profile.updatedDate}</span>
              </>
            )}
          </div>
          <h1 className="text-xl sm:text-2xl font-display font-bold text-[#233A2B] tracking-tight truncate leading-tight">
            {profile.smtName}
          </h1>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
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
            className="h-8 flex-1 sm:flex-none sm:max-w-[210px] px-2.5 rounded-lg bg-[#F6EEE0] border border-[#233A2B]/20 text-[11px] font-semibold text-[#233A2B] focus:outline-none focus:border-[#FF3B1A] cursor-pointer transition-colors"
          >
            {profiles.map((p) => (
              <option key={p.employeeId} value={p.employeeId}>
                {p.employeeId} — {p.smtName}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => goToIndex(currentIndex - 1)}
            aria-label="SMT Sebelumnya"
            className="h-8 w-8 inline-flex items-center justify-center rounded-lg bg-[#F6EEE0] border border-[#233A2B]/20 text-[#233A2B] hover:border-[#FF3B1A] hover:scale-105 active:scale-95 cursor-pointer shrink-0 transition-all"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setPaused((v) => !v)}
            aria-label={paused ? 'Lanjutkan rotasi otomatis' : 'Jeda rotasi otomatis'}
            className={`h-8 px-2.5 inline-flex items-center justify-center gap-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap cursor-pointer shrink-0 transition-all ${
              paused
                ? 'bg-[#FF3B1A] text-white'
                : 'bg-[#233A2B] text-[#EADBBF] hover:bg-[#2E4B38]'
            }`}
          >
            <svg width="26" height="26" className="-my-1 -ml-1 -rotate-90 shrink-0" aria-hidden="true">
              <circle
                cx="13"
                cy="13"
                r={ringRadius}
                fill="none"
                stroke="rgba(234,219,191,0.22)"
                strokeWidth="2.5"
              />
              <circle
                cx="13"
                cy="13"
                r={ringRadius}
                fill="none"
                stroke={paused ? '#FFFFFF' : '#FF3B1A'}
                strokeWidth="2.5"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
                strokeLinecap="round"
                style={{ transition: 'stroke-dashoffset 0.9s linear' }}
              />
            </svg>
            {paused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
            <span className="font-mono-tabular">{formatCountdown(remainingSeconds)}</span>
          </button>

          <button
            type="button"
            onClick={() => goToIndex(currentIndex + 1)}
            aria-label="SMT Berikutnya"
            className="h-8 w-8 inline-flex items-center justify-center rounded-lg bg-[#F6EEE0] border border-[#233A2B]/20 text-[#233A2B] hover:border-[#FF3B1A] hover:scale-105 active:scale-95 cursor-pointer shrink-0 transition-all"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Slim 60-second Auto-Cycle Progress Bar */}
      <div
        className="h-1 w-full rounded-full bg-[#233A2B]/12 overflow-hidden shrink-0"
        aria-label={`Sisa waktu tampilan ${remainingSeconds} detik`}
      >
        <div
          className="h-full bg-gradient-to-r from-[#FF3B1A] to-[#FF6A3D] transition-[width] duration-700 ease-linear"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Animated Locked Single-Screen 12-Column Stage */}
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={profile.employeeId}
          initial={{ opacity: 0, x: direction * 26 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: direction * -26 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="grid grid-cols-1 lg:grid-cols-12 gap-3 lg:flex-1 lg:min-h-0 items-stretch"
        >
          {/* LEFT COLUMN: Editorial Portrait + 2x2 Interactive MTD Figures */}
          <section className="lg:col-span-3 rounded-2xl bg-[#F6EEE0] border border-[#233A2B]/15 overflow-hidden flex flex-col min-h-0 shadow-xs hover:shadow-md transition-shadow">
            <div className="relative aspect-[4/5] lg:aspect-auto lg:flex-1 lg:min-h-0 bg-[#16261B] overflow-hidden group">
              {showPhoto ? (
                <motion.img
                  key={profile.employeeId}
                  src={resolvedPhoto}
                  alt={`Foto profil ${profile.smtName}`}
                  referrerPolicy="no-referrer"
                  initial={{ scale: 1.06 }}
                  animate={{ scale: 1 }}
                  transition={{ duration: 0.9, ease: 'easeOut' }}
                  onError={() =>
                    setFailedPhotoIds((prev) => ({ ...prev, [profile.employeeId]: true }))
                  }
                  className="w-full h-full object-cover object-top group-hover:scale-[1.03] transition-transform duration-700"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#233A2B] to-[#132118] text-[#EADBBF] p-4">
                  <span className="text-5xl font-display font-bold tracking-tight">
                    {getInitials(profile.smtName)}
                  </span>
                  <span className="mt-1.5 text-xs text-[#EADBBF]/70">{profile.employeeId}</span>
                </div>
              )}

              <div
                className="pointer-events-none absolute inset-x-0 bottom-0 h-2/5"
                style={{
                  background:
                    'linear-gradient(to top, rgba(18,30,22,0.92) 0%, rgba(18,30,22,0.45) 55%, rgba(18,30,22,0) 100%)',
                }}
              />

              <div className="absolute bottom-0 inset-x-0 p-3.5 text-[#EADBBF]">
                <div className="text-[10px] font-mono-tabular text-[#EADBBF]/85 truncate flex items-center gap-1.5">
                  <Sparkles className="w-3 h-3 text-[#FF3B1A] shrink-0" />
                  <span>
                    {profile.employeeId} · {profile.role} · {profile.category}
                  </span>
                </div>
                <h2 className="mt-0.5 text-lg font-display font-bold leading-tight text-white line-clamp-2">
                  {profile.smtName}
                </h2>
                <div className="text-[11px] text-[#EADBBF]/80 truncate">{profile.specialty}</div>
              </div>
            </div>

            <div className="grid grid-cols-2 divide-x divide-y divide-[#233A2B]/12 border-t border-[#233A2B]/12 text-left shrink-0">
              <div
                className="px-2.5 py-2 hover:bg-[#EADBBF]/45 transition-colors cursor-default"
                title={formatIdr(profile.targetMtd)}
              >
                <div className="text-[10px] text-[#233A2B]/65">Target MTD</div>
                <div className="text-[12px] xl:text-[13px] font-mono-tabular font-bold text-[#233A2B] whitespace-nowrap">
                  {formatIdrCompact(profile.targetMtd)}
                </div>
              </div>
              <div
                className="px-2.5 py-2 hover:bg-[#EADBBF]/45 transition-colors cursor-default"
                title={formatIdr(profile.actualMtd)}
              >
                <div className="text-[10px] text-[#233A2B]/65">Aktual MTD</div>
                <div className="text-[12px] xl:text-[13px] font-mono-tabular font-bold text-[#233A2B] whitespace-nowrap">
                  {formatIdrCompact(profile.actualMtd)}
                </div>
              </div>
              <div
                className="px-2.5 py-2 hover:bg-[#EADBBF]/45 transition-colors cursor-default"
                title={`${profile.gapMtd >= 0 ? '+' : ''}${formatIdr(profile.gapMtd)}`}
              >
                <div className="text-[10px] text-[#233A2B]/65">Gap MTD</div>
                <div
                  className={`text-[12px] xl:text-[13px] font-mono-tabular font-bold whitespace-nowrap ${
                    profile.gapMtd >= 0 ? 'text-[#1E7E4E]' : 'text-[#B8250D]'
                  }`}
                >
                  {profile.gapMtd >= 0 ? '+' : ''}
                  {formatIdrCompact(profile.gapMtd)}
                </div>
              </div>
              <div className="px-2.5 py-2 hover:bg-[#EADBBF]/45 transition-colors cursor-default">
                <div className="text-[10px] text-[#233A2B]/65">Pencapaian</div>
                <div className="text-[12px] xl:text-[13px] font-mono-tabular font-bold text-[#FF3B1A] whitespace-nowrap">
                  {profile.achievementPercent}%
                </div>
              </div>
            </div>
          </section>

          {/* RIGHT COLUMN: Interactive Animated Charts + KPI Strip + Insights & Action Plan */}
          <div className="lg:col-span-9 flex flex-col gap-3 min-w-0 lg:min-h-0">
            {/* Interactive Charts Row */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 lg:flex-[1.15] lg:min-h-0">
              {/* Interactive Doughnut Chart */}
              <section className="rounded-2xl bg-[#F6EEE0] border border-[#233A2B]/15 p-3.5 flex flex-col min-h-[250px] lg:min-h-0 hover:border-[#FF3B1A]/35 transition-colors">
                <div className="flex items-center justify-between gap-2 mb-1.5 shrink-0">
                  <h3 className="text-xs font-bold text-[#233A2B] whitespace-nowrap">
                    Grafik Proporsi
                  </h3>
                  <div className="inline-flex p-0.5 rounded-lg bg-[#EADBBF] border border-[#233A2B]/12 shrink-0">
                    <button
                      type="button"
                      onClick={() => setDoughnutMode('mtd')}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold cursor-pointer whitespace-nowrap transition-all ${
                        doughnutMode === 'mtd'
                          ? 'bg-[#233A2B] text-[#EADBBF] shadow-xs'
                          : 'text-[#233A2B]/75 hover:text-[#233A2B]'
                      }`}
                    >
                      MTD
                    </button>
                    <button
                      type="button"
                      onClick={() => setDoughnutMode('outcome')}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold cursor-pointer whitespace-nowrap transition-all ${
                        doughnutMode === 'outcome'
                          ? 'bg-[#233A2B] text-[#EADBBF] shadow-xs'
                          : 'text-[#233A2B]/75 hover:text-[#233A2B]'
                      }`}
                    >
                      Buddy
                    </button>
                  </div>
                </div>

                <div className="relative flex-1 min-h-[165px] lg:min-h-0 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={activeDoughnutData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius="64%"
                        outerRadius="86%"
                        paddingAngle={activeDoughnutData.length > 1 ? 3 : 0}
                        stroke="none"
                        isAnimationActive={true}
                        animationDuration={650}
                      >
                        {activeDoughnutData.map((entry) => (
                          <Cell
                            key={entry.name}
                            fill={entry.color}
                            className="cursor-pointer outline-none"
                            onClick={() =>
                              setSelectedMetric(`${entry.name}: ${entry.displayValue}`)
                            }
                          />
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
                    <span className="text-[16px] xl:text-[22px] font-mono-tabular font-extrabold text-[#233A2B] leading-none">
                      {doughnutMode === 'mtd'
                        ? `${profile.achievementPercent}%`
                        : `${profile.crPercent}%`}
                    </span>
                    <span className="mt-0.5 text-[10px] text-[#233A2B]/65">
                      {doughnutMode === 'mtd' ? 'Capaian MTD' : 'CR Closing'}
                    </span>
                  </div>
                </div>

                <div className="mt-1 flex flex-wrap items-center justify-center gap-x-3 gap-y-0.5 text-[10px] text-[#233A2B]/80 shrink-0">
                  {activeDoughnutData.map((d) => (
                    <button
                      type="button"
                      key={d.name}
                      onClick={() => setSelectedMetric(`${d.name}: ${d.displayValue}`)}
                      className="inline-flex items-center gap-1 cursor-pointer hover:text-[#FF3B1A] transition-colors"
                    >
                      <span
                        className="w-2 h-2 rounded-sm shrink-0"
                        style={{ backgroundColor: d.color }}
                        aria-hidden="true"
                      />
                      <span>
                        {d.name}: <strong className="font-mono-tabular">{d.displayValue}</strong>
                      </span>
                    </button>
                  ))}
                </div>
              </section>

              {/* Interactive Statistic Bar Chart */}
              <section className="rounded-2xl bg-[#F6EEE0] border border-[#233A2B]/15 p-3.5 flex flex-col min-h-[250px] lg:min-h-0 hover:border-[#FF3B1A]/35 transition-colors">
                <div className="flex items-center justify-between gap-2 mb-1.5 shrink-0">
                  <h3 className="text-xs font-bold text-[#233A2B] whitespace-nowrap">
                    Statistik Nilai (Jt Rp)
                  </h3>
                  <div className="inline-flex p-0.5 rounded-lg bg-[#EADBBF] border border-[#233A2B]/12 shrink-0">
                    <button
                      type="button"
                      onClick={() => setBarMode('compare')}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold cursor-pointer whitespace-nowrap transition-all ${
                        barMode === 'compare'
                          ? 'bg-[#233A2B] text-[#EADBBF] shadow-xs'
                          : 'text-[#233A2B]/75 hover:text-[#233A2B]'
                      }`}
                    >
                      Compare
                    </button>
                    <button
                      type="button"
                      disabled={profile.deptBarData.length === 0}
                      onClick={() => setBarMode('dept')}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold whitespace-nowrap transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
                        barMode === 'dept'
                          ? 'bg-[#233A2B] text-[#EADBBF] shadow-xs'
                          : 'text-[#233A2B]/75 hover:text-[#233A2B]'
                      }`}
                    >
                      Dept
                    </button>
                  </div>
                </div>

                <div className="flex-1 min-h-[165px] lg:min-h-0 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={activeBarData}
                      margin={{ top: 8, right: 6, left: -14, bottom: 2 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="rgba(35,58,43,0.12)"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="label"
                        interval={0}
                        tick={{ fontSize: 10, fill: '#233A2B' }}
                        axisLine={{ stroke: 'rgba(35,58,43,0.2)' }}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fontSize: 10, fill: '#233A2B' }}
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
                        maxBarSize={44}
                        isAnimationActive={true}
                        animationDuration={650}
                      >
                        {activeBarData.map((entry) => (
                          <Cell
                            key={entry.label}
                            fill={entry.color}
                            className="cursor-pointer"
                            onClick={() =>
                              setSelectedMetric(`${entry.label}: ${entry.valueLabel}`)
                            }
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="mt-1 text-center text-[10px] text-[#233A2B]/65 shrink-0 truncate">
                  {selectedMetric
                    ? `Sorotan: ${selectedMetric}`
                    : barMode === 'dept' && profile.deptBarData.length > 0
                      ? 'Kontribusi kategori produk SMT_SALES (kolom Q–T).'
                      : 'Target MTD, Aktual MTD, Buddy & Pending (7 hari).'}
                </div>
              </section>
            </div>

            {/* Flat Compact Weekly Performance Metric Strip */}
            <section className="rounded-2xl bg-[#F6EEE0] border border-[#233A2B]/15 grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#233A2B]/12 shrink-0">
              <div
                onClick={() =>
                  setSelectedMetric(`Total Buddy 7 Hari: ${profile.totalBuddy} sesi`)
                }
                className="px-3.5 py-2.5 hover:bg-[#EADBBF]/45 transition-colors cursor-pointer"
              >
                <div className="text-[10px] text-[#233A2B]/65">Total Buddy 7 Hari</div>
                <div className="text-lg font-mono-tabular font-bold text-[#233A2B] leading-tight">
                  {profile.totalBuddy}
                </div>
                <div className="text-[10px] text-[#233A2B]/60 truncate">
                  {profile.successCount} deal · {profile.failCount} pending
                </div>
              </div>
              <div
                onClick={() =>
                  setSelectedMetric(`Closing 7 Hari: ${formatIdr(profile.successSalesValue)}`)
                }
                className="px-3.5 py-2.5 hover:bg-[#EADBBF]/45 transition-colors cursor-pointer"
              >
                <div className="text-[10px] text-[#233A2B]/65">Nilai Berhasil 7 Hari</div>
                <div className="text-base font-mono-tabular font-bold text-[#1E7E4E] truncate leading-tight">
                  {formatIdr(profile.successSalesValue)}
                </div>
                <div className="text-[10px] text-[#233A2B]/60 truncate">
                  Avg {formatDurationSeconds(profile.avgDurationSeconds)}
                </div>
              </div>
              <div
                onClick={() =>
                  setSelectedMetric(`Pending 7 Hari: ${formatIdr(profile.failedPendingValue)}`)
                }
                className="px-3.5 py-2.5 hover:bg-[#EADBBF]/45 transition-colors cursor-pointer"
              >
                <div className="text-[10px] text-[#233A2B]/65">Nilai Pending 7 Hari</div>
                <div className="text-base font-mono-tabular font-bold text-[#B8250D] truncate leading-tight">
                  {formatIdr(profile.failedPendingValue)}
                </div>
                <div className="text-[10px] text-[#233A2B]/60 truncate">
                  CR Closing {profile.crPercent}%
                </div>
              </div>
              <div
                onClick={() =>
                  setSelectedMetric(
                    `Attach: ${profile.totalFpro} Fpro · Comser ${formatIdr(profile.totalComser)}`,
                  )
                }
                className="px-3.5 py-2.5 hover:bg-[#EADBBF]/45 transition-colors cursor-pointer"
              >
                <div className="text-[10px] text-[#233A2B]/65">Fpro &amp; Comser</div>
                <div className="text-base font-mono-tabular font-bold text-[#233A2B] truncate leading-tight">
                  {profile.totalFpro} Fpro
                </div>
                <div className="text-[10px] font-mono-tabular text-[#233A2B]/65 truncate">
                  Comser {formatIdr(profile.totalComser)}
                </div>
              </div>
            </section>

            {/* Compact Insight & Action Plan Mingguan */}
            <section className="rounded-2xl bg-[#F6EEE0] border border-[#233A2B]/15 p-3.5 grid grid-cols-1 md:grid-cols-2 gap-4 lg:flex-[0.95] lg:min-h-0 overflow-hidden">
              <div className="space-y-2 min-h-0 flex flex-col">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#233A2B] shrink-0">
                  <TrendingUp className="w-3.5 h-3.5 text-[#FF3B1A] shrink-0" />
                  <h3>Insight Mingguan</h3>
                </div>
                <ul className="space-y-2 text-[11.5px] text-[#233A2B]/85 leading-snug overflow-y-auto pr-1">
                  {profile.weeklyInsights.map((insight, idx) => (
                    <li key={idx} className="flex gap-2">
                      <span className="font-mono-tabular text-[11px] font-bold text-[#FF3B1A] shrink-0">
                        0{idx + 1}
                      </span>
                      <span>{insight}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="space-y-2 md:border-l md:border-[#233A2B]/12 md:pl-4 min-h-0 flex flex-col">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#233A2B] shrink-0">
                  <Target className="w-3.5 h-3.5 text-[#1E7E4E] shrink-0" />
                  <h3>Action Plan Minggu Ini</h3>
                </div>
                <div className="space-y-2 overflow-y-auto pr-1">
                  {profile.actionPlans.map((plan, idx) => (
                    <div key={idx} className="space-y-0.5">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                        <span className="text-[11.5px] font-bold text-[#233A2B] leading-tight">
                          {plan.title}
                        </span>
                        <span
                          className={`text-[10px] font-semibold whitespace-nowrap ${
                            plan.priority === 'Tinggi'
                              ? 'text-[#B8250D]'
                              : plan.priority === 'Pertahankan'
                                ? 'text-[#1E7E4E]'
                                : 'text-[#6F4804]'
                          }`}
                        >
                          {plan.priority}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#233A2B]/78 leading-snug">{plan.detail}</p>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
