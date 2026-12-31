import { useEffect, useMemo, useState } from 'react';
import {
  Clock,
  Maximize2,
  Minimize2,
  PauseCircle,
  RefreshCw,
  Sparkles,
  Users,
} from 'lucide-react';
import type { PublicQueueSnapshot, StandbySlotCode } from '../types/buddyQueue';
import { ROTATION_ORDER } from '../shared/queueLogic';
import { formatDurationSeconds, getWibParts } from '../utils/wibTime';
import { SmtAvatar } from '../components/SmtAvatar';

interface PublicQueueDisplayProps {
  snapshot: PublicQueueSnapshot;
  onReplayTeaser: () => void;
  onRefresh: () => Promise<void> | void;
}

function formatWibClockShort(iso: string | undefined): string {
  if (!iso) return '—';
  const match = iso.match(/T(\d{2}:\d{2})/);
  if (match) return `${match[1]} WIB`;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '—';
  return `${getWibParts(parsed).time.slice(0, 5)} WIB`;
}

export function PublicQueueDisplay({
  snapshot,
  onReplayTeaser,
  onRefresh,
}: PublicQueueDisplayProps) {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [clockWib, setClockWib] = useState(() => getWibParts(new Date()));

  useEffect(() => {
    const id = window.setInterval(() => {
      setClockWib(getWibParts(new Date()));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const smtLookup = useMemo(
    () => new Map(snapshot.smtMaster.map((s) => [s.employeeId, s])),
    [snapshot.smtMaster],
  );

  const occupiedSlotMap = useMemo(() => {
    const map = new Map<StandbySlotCode, (typeof snapshot.activeSessions)[number]>();
    for (const s of snapshot.activeSessions) {
      map.set(s.standbySlot, s);
    }
    return map;
  }, [snapshot.activeSessions]);

  const nextSlot = useMemo<StandbySlotCode | null>(() => {
    const startIdx = ((snapshot.settings.nextDispatchIndex % 3) + 3) % 3;
    for (let offset = 0; offset < 3; offset++) {
      const code = ROTATION_ORDER[(startIdx + offset) % 3];
      const cfg = snapshot.settings.slots.find((s) => s.slotCode === code && s.active);
      if (cfg && !occupiedSlotMap.has(code)) return code;
    }
    return null;
  }, [snapshot.settings.nextDispatchIndex, snapshot.settings.slots, occupiedSlotMap]);

  const nextSlotConfig = useMemo(
    () => snapshot.settings.slots.find((s) => s.slotCode === nextSlot) ?? snapshot.settings.slots[0],
    [snapshot.settings.slots, nextSlot],
  );

  const isQueueEmpty =
    snapshot.waitingQueue.length === 0 &&
    snapshot.activeSessions.length === 0 &&
    snapshot.pausedQueue.length === 0;

  const handleToggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore iframe restriction
    }
  };

  const handleManualRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      window.setTimeout(() => setRefreshing(false), 300);
    }
  };

  const nowMs = Date.now();

  return (
    <div className="w-full max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-8 space-y-6">
      {/* Top Header */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#233A2B]/14 pb-5">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-medium text-[#233A2B]/70">
            <span className="font-semibold text-[#FF3B1A]">{snapshot.settings.storeName}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">{clockWib.date}</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1 font-mono-tabular text-[#233A2B] font-semibold">
              <Clock className="w-3.5 h-3.5 text-[#FF3B1A]" />
              {clockWib.time} WIB
            </span>
            <span aria-hidden="true">·</span>
            <span>Tutup {snapshot.settings.closingTimeWib} WIB</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-display font-extrabold tracking-tight text-[#233A2B]">
            Daftar Antrian Layanan
          </h1>
          <p className="text-xs sm:text-sm text-[#233A2B]/75">
            Urutan FIFO mengikuti waktu absen login SMT. Saat #1 mulai Buddy, urutan #2 naik ke #1; setelah selesai (berhasil atau pending), SMT kembali ke urutan terakhir.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleManualRefresh()}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/90 border border-[#233A2B]/18 text-xs font-semibold text-[#233A2B] hover:border-[#233A2B]/45 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
            aria-label="Muat ulang daftar antrian"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#233A2B] ${refreshing ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={onReplayTeaser}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/90 border border-[#233A2B]/18 text-xs font-semibold text-[#233A2B] hover:border-[#FF3B1A]/70 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            aria-label="Putar Teaser Pembuka"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#FF3B1A]" />
            <span>Teaser</span>
          </button>

          <button
            type="button"
            onClick={handleToggleFullscreen}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#233A2B] text-[#EADBBF] text-xs font-semibold hover:bg-[#1A2D21] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            aria-label={isFullscreen ? 'Keluar Fullscreen' : 'Mode Fullscreen'}
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            <span>{isFullscreen ? 'Keluar' : 'Fullscreen'}</span>
          </button>
        </div>
      </header>

      {/* Active Buddy / Standby Slots Row (L1-A -> L1-B -> L2-A) */}
      <section aria-label="Posisi Pos Standby" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#233A2B]">
            Posisi Standby &amp; Buddy Aktif
          </h2>
          <div className="text-xs text-[#233A2B]/70 font-mono-tabular">
            <span>{snapshot.activeSessions.length} / 3 Slot Terisi</span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span>Rotasi Berikutnya: <strong className="text-[#233A2B]">{nextSlot ?? 'Penuh'}</strong></span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {ROTATION_ORDER.map((slotCode) => {
            const active = occupiedSlotMap.get(slotCode);
            const activeMaster = active ? smtLookup.get(active.employeeId) : undefined;
            const isNext = nextSlot === slotCode && !active;
            const slotCfg = snapshot.settings.slots.find((s) => s.slotCode === slotCode);
            const elapsedSec = active
              ? Math.max(0, Math.floor((nowMs - Date.parse(active.startTime)) / 1000))
              : 0;

            return (
              <div
                key={slotCode}
                className={`rounded-2xl border p-4 transition-colors min-w-0 flex flex-col justify-between gap-3 ${
                  active
                    ? 'bg-[#FFE8E3] border-[#FF3B1A]/50 text-[#233A2B]'
                    : isNext
                      ? 'bg-[#233A2B] border-[#233A2B] text-[#EADBBF]'
                      : 'bg-white/85 border-[#233A2B]/14 text-[#233A2B]'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-tabular text-base font-extrabold">
                        {slotCode}
                      </span>
                      <span
                        className={`text-[11px] font-semibold ${
                          active
                            ? 'text-[#B8250D]'
                            : isNext
                              ? 'text-[#FF8A75]'
                              : 'text-[#233A2B]/60'
                        }`}
                      >
                        {active ? 'Sedang Buddy' : isNext ? 'Giliran Berikutnya' : 'Standby'}
                      </span>
                    </div>
                    <p
                      className={`text-xs truncate mt-0.5 ${
                        isNext ? 'text-[#EADBBF]/75' : 'text-[#233A2B]/65'
                      }`}
                    >
                      {slotCfg?.entranceName ??
                        (slotCode === 'L2-A' ? 'Gate Entrance 2, Floor 2' : 'Gate Entrance 1, Floor 1')}
                    </p>
                  </div>
                  {active && (
                    <span className="font-mono-tabular text-sm font-bold text-[#B8250D] shrink-0">
                      {formatDurationSeconds(elapsedSec)}
                    </span>
                  )}
                </div>

                {active ? (
                  <div className="flex items-center gap-3 pt-2.5 border-t border-[#FF3B1A]/20 min-w-0">
                    <SmtAvatar
                      name={active.smtName}
                      photoUrl={activeMaster?.photoUrl}
                      employeeId={active.employeeId}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#233A2B] truncate">
                        {active.smtName}
                      </div>
                      <div className="text-[11px] font-mono-tabular text-[#233A2B]/70">
                        {active.employeeId} · Mulai {formatWibClockShort(active.startTime)}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div
                    className={`pt-2.5 border-t text-xs truncate ${
                      isNext
                        ? 'border-[#EADBBF]/18 text-[#EADBBF]/80'
                        : 'border-[#233A2B]/10 text-[#233A2B]/65'
                    }`}
                  >
                    {slotCfg?.shortLabel || `Pos ${slotCode}`} · Siap menerima giliran
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Primary Clean FIFO Queue List */}
      <section
        aria-label="Daftar Urutan Antrian FIFO"
        className="rounded-2xl bg-white/88 border border-[#233A2B]/14 overflow-hidden"
      >
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#233A2B]/12 flex flex-wrap items-center justify-between gap-2 bg-[#FAF4E9]/80">
          <div className="flex items-center gap-2 min-w-0">
            <Users className="w-4 h-4 text-[#FF3B1A] shrink-0" />
            <h2 className="text-sm sm:text-base font-bold text-[#233A2B]">
              Antrian Menunggu
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#233A2B]/70 font-mono-tabular">
            <span>Menunggu: <strong className="text-[#233A2B]">{snapshot.waitingQueue.length}</strong></span>
            <span aria-hidden="true">·</span>
            <span>Buddy: <strong className="text-[#233A2B]">{snapshot.activeSessions.length}</strong></span>
            {snapshot.pausedQueue.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>Dijeda: <strong className="text-[#233A2B]">{snapshot.pausedQueue.length}</strong></span>
              </>
            )}
          </div>
        </div>

        {snapshot.waitingQueue.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-2">
            <div className="text-sm font-bold text-[#233A2B]">
              {snapshot.settings.systemStatus !== 'OPEN'
                ? `Operasional ${snapshot.settings.systemStatus}`
                : isQueueEmpty
                  ? 'Belum Ada SMT di Antrian Hari Ini'
                  : 'Semua SMT Sedang Melayani / Dijeda'}
            </div>
            <p className="text-xs sm:text-sm text-[#233A2B]/65 max-w-md mx-auto">
              {snapshot.settings.systemStatus !== 'OPEN'
                ? `Antrian layanan sudah ditutup sesuai batas waktu operasional ${snapshot.settings.closingTimeWib} WIB.`
                : isQueueEmpty
                  ? 'Daftar antrian otomatis terisi sesuai urutan saat SMT melakukan login dan absensi GPS di area toko.'
                  : 'SMT yang menyelesaikan sesi Buddy akan otomatis kembali ke urutan terakhir daftar ini.'}
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Clean List Rows (zero horizontal overflow on 390px phones) */}
            <ul className="md:hidden divide-y divide-[#233A2B]/10">
              {snapshot.waitingQueue.map((entry, idx) => {
                const rank = idx + 1;
                const isFirst = rank === 1;
                const master = smtLookup.get(entry.employeeId);
                return (
                  <li
                    key={entry.queueId}
                    className={`px-4 py-3 flex items-center justify-between gap-3 ${
                      isFirst ? 'bg-[#FFEFE9]' : 'bg-white'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`font-mono-tabular text-base font-extrabold w-7 shrink-0 ${
                          isFirst ? 'text-[#FF3B1A]' : 'text-[#233A2B]/80'
                        }`}
                      >
                        #{rank}
                      </span>
                      <SmtAvatar
                        name={entry.smtName}
                        photoUrl={master?.photoUrl}
                        employeeId={entry.employeeId}
                        size="sm"
                        highlight={isFirst}
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#233A2B] truncate">
                          {entry.smtName}
                        </div>
                        <div className="text-[11px] font-mono-tabular text-[#233A2B]/65 truncate">
                          {entry.employeeId}
                          <span className="mx-1" aria-hidden="true">·</span>
                          <span>Tiket #{entry.queueNumber}</span>
                          {isFirst && (
                            <>
                              <span className="mx-1" aria-hidden="true">·</span>
                              <span className="text-[#C82A0E] font-bold">
                                {nextSlot ?? 'Tunggu Slot'}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      {isFirst ? (
                        <span className="text-[11px] font-bold text-[#C82A0E] whitespace-nowrap">
                          Berikutnya
                        </span>
                      ) : (
                        <span className="text-[11px] font-mono-tabular text-[#233A2B]/60 whitespace-nowrap">
                          {formatWibClockShort(entry.updatedAt || entry.createdAt).replace(' WIB', '')}
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>

            {/* Desktop Full Queue Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#233A2B]/12 text-[11px] font-semibold text-[#233A2B]/65 bg-[#FAF4E9]/45">
                    <th className="py-2.5 pl-5 pr-2 w-16">Urutan</th>
                    <th className="py-2.5 px-3">Nama SMT</th>
                    <th className="py-2.5 px-3">Divisi</th>
                    <th className="py-2.5 px-3">Masuk / Kembali</th>
                    <th className="py-2.5 pl-3 pr-5 text-right">Status &amp; Pos</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#233A2B]/10">
                  {snapshot.waitingQueue.map((entry, idx) => {
                    const rank = idx + 1;
                    const isFirst = rank === 1;
                    const master = smtLookup.get(entry.employeeId);
                    return (
                      <tr
                        key={entry.queueId}
                        className={`transition-colors ${
                          isFirst
                            ? 'bg-[#FFEFE9] hover:bg-[#FFE6DC]'
                            : 'hover:bg-[#FAF4E9]/70'
                        }`}
                      >
                        <td className="py-3 pl-5 pr-2 align-middle">
                          <span
                            className={`font-mono-tabular text-lg font-extrabold ${
                              isFirst ? 'text-[#FF3B1A]' : 'text-[#233A2B]/80'
                            }`}
                          >
                            #{rank}
                          </span>
                        </td>
                        <td className="py-3 px-3 align-middle">
                          <div className="flex items-center gap-3 min-w-0">
                            <SmtAvatar
                              name={entry.smtName}
                              photoUrl={master?.photoUrl}
                              employeeId={entry.employeeId}
                              size="sm"
                              highlight={isFirst}
                            />
                            <div className="min-w-0">
                              <div className="text-sm font-bold text-[#233A2B] truncate">
                                {entry.smtName}
                              </div>
                              <div className="text-[11px] font-mono-tabular text-[#233A2B]/65">
                                {entry.employeeId}
                                <span className="mx-1" aria-hidden="true">·</span>
                                <span>Tiket #{entry.queueNumber}</span>
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 align-middle text-xs text-[#233A2B]/75 truncate max-w-[200px]">
                          {master?.specialty || 'Sales Marketing Team'}
                        </td>
                        <td className="py-3 px-3 align-middle text-xs font-mono-tabular text-[#233A2B]/70 whitespace-nowrap">
                          {formatWibClockShort(entry.updatedAt || entry.createdAt)}
                        </td>
                        <td className="py-3 pl-3 pr-5 align-middle text-right whitespace-nowrap">
                          {isFirst ? (
                            <div className="inline-flex flex-col items-end">
                              <span className="text-xs font-bold text-[#C82A0E]">
                                Giliran Berikutnya
                              </span>
                              <span className="text-[11px] font-mono-tabular text-[#233A2B]/75">
                                {nextSlot ? `${nextSlot} · ${nextSlotConfig?.shortLabel || ''}` : 'Menunggu slot kosong'}
                              </span>
                            </div>
                          ) : (
                            <span className="text-xs font-medium text-[#233A2B]/65">
                              Menunggu (#{rank})
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Paused SMT Subsection (shown only when at least one SMT is paused) */}
      {snapshot.pausedQueue.length > 0 && (
        <section
          aria-label="SMT Sedang Istirahat atau Dijeda"
          className="rounded-2xl bg-[#FAF4E9]/85 border border-[#233A2B]/14 overflow-hidden"
        >
          <div className="px-4 sm:px-5 py-3 border-b border-[#233A2B]/12 flex items-center gap-2">
            <PauseCircle className="w-4 h-4 text-[#233A2B]/70 shrink-0" />
            <h2 className="text-sm font-bold text-[#233A2B]">
              Sedang Dijeda / Istirahat ({snapshot.pausedQueue.length})
            </h2>
          </div>
          <ul className="divide-y divide-[#233A2B]/10">
            {snapshot.pausedQueue.map((entry) => {
              const master = smtLookup.get(entry.employeeId);
              return (
                <li
                  key={entry.queueId}
                  className="px-4 sm:px-5 py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <SmtAvatar
                      name={entry.smtName}
                      photoUrl={master?.photoUrl}
                      employeeId={entry.employeeId}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#233A2B] truncate">
                        {entry.smtName}
                      </div>
                      <div className="text-[11px] font-mono-tabular text-[#233A2B]/60">
                        {entry.employeeId} · Tiket #{entry.queueNumber}
                      </div>
                    </div>
                  </div>
                  <span className="text-xs font-medium text-[#233A2B]/65 whitespace-nowrap">
                    Dijeda
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
