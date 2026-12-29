import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Maximize2,
  MessageCircle,
  Minimize2,
  Move3d,
  Sparkles,
  X,
} from 'lucide-react';
import type { PublicQueueSnapshot, StandbySlotCode } from '../types/buddyQueue';
import { ROTATION_ORDER } from '../shared/queueLogic';
import { maskWhatsappNumber } from '../utils/whatsapp';
import { formatDurationSeconds, getWibParts } from '../utils/wibTime';
import { QueueStage3D, type Card3DSmtData } from '../components/QueueStage3D';
import { SmtAvatar } from '../components/SmtAvatar';

interface PublicQueueDisplayProps {
  snapshot: PublicQueueSnapshot;
  onReplayTeaser: () => void;
}

export function PublicQueueDisplay({
  snapshot,
  onReplayTeaser,
}: PublicQueueDisplayProps) {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [reminderOpen, setReminderOpen] = useState(false);
  const [inspectedId, setInspectedId] = useState<string | null>(null);
  const [clockWib, setClockWib] = useState(() => getWibParts(new Date()));
  const popoverRef = useRef<HTMLDivElement | null>(null);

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

  useEffect(() => {
    if (!reminderOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setReminderOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [reminderOpen]);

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

  const cards3d = useMemo<Card3DSmtData[]>(() => {
    return snapshot.waitingQueue.slice(0, 6).map((q, idx) => {
      const m = smtLookup.get(q.employeeId);
      return {
        employeeId: q.employeeId,
        smtName: q.smtName,
        photoUrl: m?.photoUrl ?? '',
        queueRank: idx + 1,
        queueNumber: q.queueNumber,
        specialty: m?.specialty ?? 'Sales Marketing Team',
        assignedSlot: idx === 0 && nextSlot ? nextSlot : 'FIFO',
        isFront: idx === 0,
      };
    });
  }, [snapshot.waitingQueue, smtLookup, nextSlot]);

  const spotlightSmt = useMemo(() => {
    if (inspectedId) {
      const match = snapshot.waitingQueue.find((q) => q.employeeId === inspectedId);
      if (match) return match;
    }
    return snapshot.waitingQueue[0] ?? null;
  }, [snapshot.waitingQueue, inspectedId]);

  const spotlightMaster = spotlightSmt ? smtLookup.get(spotlightSmt.employeeId) : undefined;
  const spotlightRank = spotlightSmt
    ? snapshot.waitingQueue.findIndex((q) => q.employeeId === spotlightSmt.employeeId) + 1
    : 0;
  const upcomingQueue = snapshot.waitingQueue.slice(1, 9);
  const latestReminder = snapshot.latestReminder ?? null;
  const senderAccount = snapshot.reminderAccount;
  const waAutoActive = Boolean(snapshot.waGatewayConfigured);
  const isQueueCompletelyEmpty =
    snapshot.waitingQueue.length === 0 && snapshot.activeSessions.length === 0;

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

  return (
    <div className="relative min-h-screen w-full overflow-hidden flex flex-col justify-between px-4 sm:px-7 pt-4 sm:pt-5 pb-4 sm:pb-5 pointer-events-none">
      {/* Interactive 3D Moving SMT Photo Cards Stage */}
      <QueueStage3D
        cards={cards3d}
        selectedEmployeeId={inspectedId}
        occupiedSlots={snapshot.activeSessions.map((s) => s.standbySlot)}
        nextSlot={nextSlot}
        onSelectCard={(id) => setInspectedId((prev) => (prev === id ? null : id))}
      />

      {/* Top Display Info & WhatsApp Reminder Bar */}
      <div className="relative z-20 flex flex-wrap items-center justify-between gap-4">
        <div className="pointer-events-auto rounded-2xl glass-panel px-4 py-2.5">
          <p className="text-[11px] font-bold tracking-wider text-[#FF3B1A] uppercase">
            {snapshot.settings.storeName} · Antrian FIFO 3D
          </p>
          <div className="flex items-center gap-3">
            <h1 className="text-lg sm:text-xl font-bold text-[#233A2B] tracking-tight">
              Tampilan Antrian Langsung
            </h1>
            <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-medium text-[#233A2B]/70">
              <Move3d className="w-3.5 h-3.5 text-[#FF3B1A]" />
              Geser atau klik kartu 3D
            </span>
          </div>
        </div>

        <div className="pointer-events-auto flex flex-wrap items-center gap-2 max-w-full">
          {/* WhatsApp Reminder Status Button + Popover */}
          <div ref={popoverRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setReminderOpen((prev) => !prev)}
              className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold shadow-sm cursor-pointer whitespace-nowrap transition-colors ${
                reminderOpen
                  ? 'bg-[#233A2B] border-[#233A2B] text-[#EADBBF]'
                  : 'bg-[#FAF4E9]/95 border-[#233A2B]/18 text-[#233A2B] hover:border-[#FF3B1A]/70'
              }`}
              aria-expanded={reminderOpen}
              aria-label="Status Reminder WhatsApp"
            >
              <MessageCircle
                className={`w-3.5 h-3.5 shrink-0 ${
                  waAutoActive ? 'text-[#25D366]' : 'text-[#FF3B1A]'
                }`}
              />
              <span>Reminder WA</span>
              <span
                className={`hidden sm:inline font-mono-tabular text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
                  reminderOpen
                    ? 'bg-[#EADBBF]/15 text-[#EADBBF]'
                    : waAutoActive
                      ? 'bg-[#233A2B]/10 text-[#233A2B]'
                      : 'bg-[#FF3B1A]/12 text-[#B8250D]'
                }`}
              >
                {waAutoActive ? 'OTOMATIS' : 'MANUAL'}
              </span>
            </button>

            {reminderOpen && (
              <div
                className="absolute right-0 mt-2 w-[300px] sm:w-[340px] max-w-[calc(100vw-2rem)] rounded-2xl bg-[#FAF4E9] border border-[#233A2B]/20 shadow-2xl p-4 space-y-3 z-40"
                role="dialog"
                aria-label="Detail Reminder WhatsApp"
              >
                <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-[#233A2B]/12">
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#FF3B1A]">
                      Pengingat Antrian WhatsApp
                    </div>
                    <div className="text-xs font-bold text-[#233A2B] truncate mt-0.5">
                      {senderAccount?.storeName || 'INFORMA CILEGON'}
                    </div>
                    <div className="text-[11px] font-mono-tabular text-[#233A2B]/65">
                      Pengirim: {maskWhatsappNumber(senderAccount?.whatsappNumber)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReminderOpen(false)}
                    className="p-1 rounded-lg text-[#233A2B]/60 hover:bg-[#233A2B]/10 hover:text-[#233A2B] cursor-pointer"
                    aria-label="Tutup status reminder"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center gap-2 text-xs text-[#233A2B]/85">
                  <CheckCircle2
                    className={`w-4 h-4 shrink-0 ${
                      waAutoActive ? 'text-[#233A2B]' : 'text-[#FF3B1A]'
                    }`}
                  />
                  <span>
                    {waAutoActive
                      ? 'Gateway WA aktif: otomatis kirim ke giliran #1 saat Buddy ditekan.'
                      : 'Mode tautan manual (wa.me): gateway server belum disetel.'}
                  </span>
                </div>

                {latestReminder ? (
                  <div className="rounded-xl bg-white/85 border border-[#233A2B]/12 p-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-bold text-[#233A2B] uppercase tracking-wide">
                        Reminder Terakhir
                      </span>
                      <span
                        className={`font-mono-tabular font-bold ${
                          latestReminder.status === 'SENT'
                            ? 'text-[#233A2B]'
                            : 'text-[#B8250D]'
                        }`}
                      >
                        {latestReminder.status}
                      </span>
                    </div>
                    <div className="text-xs font-bold text-[#233A2B] truncate">
                      {latestReminder.recipientName} ({latestReminder.recipientEmployeeId})
                    </div>
                    <div className="text-[11px] font-mono-tabular text-[#233A2B]/65">
                      Tujuan: {maskWhatsappNumber(latestReminder.recipientWhatsapp)} ·{' '}
                      {latestReminder.createdAt.slice(11, 16)} WIB
                    </div>
                    {latestReminder.waLink && (
                      <a
                        href={latestReminder.waLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1 inline-flex items-center gap-1.5 text-xs font-bold text-[#FF3B1A] hover:underline"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Buka wa.me</span>
                      </a>
                    )}
                  </div>
                ) : (
                  <div className="rounded-xl bg-white/65 border border-[#233A2B]/10 p-3 text-[11px] text-[#233A2B]/70">
                    Belum ada reminder terkirim hari ini. Pesan otomatis terpicu setiap kali giliran #1 menekan tombol Buddy.
                  </div>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onReplayTeaser}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#FAF4E9]/95 border border-[#233A2B]/18 text-xs font-semibold text-[#233A2B] hover:border-[#FF3B1A]/70 shadow-sm cursor-pointer whitespace-nowrap shrink-0"
            aria-label="Putar Teaser Pembuka"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#FF3B1A]" />
            <span>Teaser</span>
          </button>

          <button
            type="button"
            onClick={handleToggleFullscreen}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#FAF4E9]/95 border border-[#233A2B]/18 text-xs font-semibold text-[#233A2B] hover:border-[#FF3B1A]/70 shadow-sm cursor-pointer whitespace-nowrap shrink-0"
            aria-label={isFullscreen ? 'Keluar Fullscreen' : 'Mode Fullscreen'}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            <span>{isFullscreen ? 'Keluar' : 'Fullscreen'}</span>
          </button>
        </div>
      </div>

      {/* Mobile Unobstructed 3D Stage Window so moving 3D SMT photo cards remain visible above cards */}
      <div className="lg:hidden min-h-[160px] sm:min-h-[220px] pointer-events-none" aria-hidden="true" />

      {/* Middle Zone: Keep Center 3D Photo Cards Unobstructed + Compact Right Queue Rail */}
      <div className="relative z-10 my-3 sm:my-4 flex flex-col lg:flex-row items-end lg:items-center justify-between gap-4 sm:gap-5 flex-1">
        {/* Bottom-Left Compact Spotlight Readout */}
        <div className="pointer-events-auto w-full lg:w-80 self-end">
          {spotlightSmt ? (
            <div className="rounded-2xl glass-panel p-4">
              <div className="flex items-center justify-between text-[11px] mb-2.5">
                <span className="font-bold tracking-wider text-[#FF3B1A] uppercase">
                  {spotlightRank === 1 ? 'Giliran #1 · Siap Tugas' : `Inspeksi Posisi #${spotlightRank}`}
                </span>
                <span className="font-mono-tabular font-semibold text-[#233A2B]/70">
                  {spotlightSmt.employeeId}
                </span>
              </div>
              <div className="flex items-center gap-3.5">
                <SmtAvatar
                  name={spotlightSmt.smtName}
                  photoUrl={spotlightMaster?.photoUrl}
                  employeeId={spotlightSmt.employeeId}
                  size="md"
                  highlight={spotlightRank === 1}
                />
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-[#233A2B] truncate">
                    {spotlightSmt.smtName}
                  </h2>
                  <p className="text-xs text-[#233A2B]/70 truncate">
                    {spotlightMaster?.specialty || 'Sales Marketing Team'}
                  </p>
                  <p className="mt-1 text-xs font-bold text-[#FF3B1A]">
                    {spotlightRank === 1
                      ? nextSlot
                        ? `${nextSlot} · ${nextSlotConfig?.entranceName}`
                        : 'Menunggu Slot Tersedia'
                      : `Urutan FIFO #${spotlightSmt.queueNumber}`}
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl glass-panel p-4 space-y-1">
              <div className="text-[11px] font-bold tracking-wider text-[#FF3B1A] uppercase">
                {snapshot.settings.systemStatus === 'OPEN'
                  ? 'Antrian Harian Kosong'
                  : `Status Operasional: ${snapshot.settings.systemStatus}`}
              </div>
              <p className="text-xs font-medium text-[#233A2B]/80 leading-relaxed">
                {snapshot.settings.systemStatus === 'OPEN'
                  ? isQueueCompletelyEmpty
                    ? 'Belum ada SMT login & absen GPS hari ini.'
                    : 'Semua SMT yang sudah login sedang melayani customer.'
                  : `Tutup operasional ${snapshot.settings.closingTimeWib} WIB.`}
              </p>
            </div>
          )}
        </div>

        {/* Right Side: Next 5-10 SMT Queue Cards */}
        <div className="pointer-events-auto w-full lg:w-80 rounded-2xl glass-panel p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-bold tracking-wider text-[#233A2B] uppercase">
              Antrian Berikutnya ({upcomingQueue.length})
            </h3>
            <span className="text-[11px] font-mono-tabular font-semibold text-[#233A2B]/65">
              Total: {snapshot.waitingQueue.length}
            </span>
          </div>

          {upcomingQueue.length === 0 ? (
            <div className="py-5 text-center text-xs text-[#233A2B]/65">
              {isQueueCompletelyEmpty
                ? 'Belum ada SMT login & absen GPS hari ini.'
                : 'Belum ada SMT tambahan di daftar tunggu.'}
            </div>
          ) : (
            <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
              {upcomingQueue.map((item, idx) => {
                const m = smtLookup.get(item.employeeId);
                const isSelected = inspectedId === item.employeeId;
                return (
                  <button
                    key={item.queueId}
                    type="button"
                    onClick={() =>
                      setInspectedId((prev) => (prev === item.employeeId ? null : item.employeeId))
                    }
                    className={`w-full text-left flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#233A2B] border-[#FF3B1A] text-[#EADBBF]'
                        : 'bg-white/80 border-[#233A2B]/12 hover:border-[#233A2B]/35 text-[#233A2B]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-5 text-xs font-mono-tabular font-bold text-[#FF3B1A] shrink-0">
                        #{idx + 2}
                      </span>
                      <SmtAvatar
                        name={item.smtName}
                        photoUrl={m?.photoUrl}
                        employeeId={item.employeeId}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className={`text-xs font-bold truncate ${isSelected ? 'text-[#EADBBF]' : 'text-[#233A2B]'}`}>
                          {item.smtName}
                        </div>
                        <div className={`text-[11px] font-mono-tabular ${isSelected ? 'text-[#EADBBF]/75' : 'text-[#233A2B]/60'}`}>
                          {item.employeeId} · Seq #{item.queueNumber}
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* BOTTOM: Entrance 1 (2 slots), Entrance 2 (1 slot), Active Buddy Count, WIB Clock */}
      <div className="relative z-10 pointer-events-auto grid grid-cols-1 xl:grid-cols-12 gap-3.5 items-stretch">
        <div className="xl:col-span-8 grid grid-cols-1 sm:grid-cols-3 gap-3.5 min-w-0">
          {ROTATION_ORDER.map((slotCode) => {
            const active = occupiedSlotMap.get(slotCode);
            const isNext = nextSlot === slotCode;
            const slotCfg = snapshot.settings.slots.find((s) => s.slotCode === slotCode);
            const elapsedSec = active
              ? Math.max(0, Math.floor((Date.now() - Date.parse(active.startTime)) / 1000))
              : 0;

            return (
              <div
                key={slotCode}
                className={`rounded-2xl border p-3.5 transition-colors backdrop-blur-md shadow-sm min-w-0 ${
                  active
                    ? 'bg-[#FFE4DE]/95 border-[#FF3B1A]/75'
                    : isNext
                      ? 'bg-[#233A2B] border-[#233A2B] text-[#EADBBF]'
                      : 'bg-[#FAF4E9]/92 border-[#233A2B]/15'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs mb-1">
                  <span
                    className={`font-mono-tabular font-bold shrink-0 ${
                      isNext && !active ? 'text-[#EADBBF]' : 'text-[#233A2B]'
                    }`}
                  >
                    {slotCode}
                  </span>
                  <span
                    className={`text-[11px] truncate ${
                      active
                        ? 'text-[#B8250D] font-bold'
                        : isNext
                          ? 'text-[#FF3B1A] font-bold'
                          : 'text-[#233A2B]/55 font-semibold'
                    }`}
                  >
                    {active ? 'SEDANG BUDDY' : isNext ? 'ROTASI NEXT' : 'STANDBY'}
                  </span>
                </div>
                <div
                  className={`text-[11px] mb-1.5 truncate ${
                    isNext && !active ? 'text-[#EADBBF]/75' : 'text-[#233A2B]/65'
                  }`}
                >
                  {slotCfg?.entranceName ??
                    (slotCode === 'L2-A' ? 'Gate Entrance 2, Floor 2' : 'Gate Entrance 1, Floor 1')}
                </div>
                {active ? (
                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#FF3B1A]/25">
                    <span className="text-xs font-bold text-[#233A2B] truncate">
                      {active.smtName}
                    </span>
                    <span className="text-xs font-mono-tabular font-bold text-[#B8250D] shrink-0">
                      {formatDurationSeconds(elapsedSec)}
                    </span>
                  </div>
                ) : (
                  <div
                    className={`pt-1.5 border-t text-[11px] truncate ${
                      isNext
                        ? 'border-[#EADBBF]/20 text-[#EADBBF]/85'
                        : 'border-[#233A2B]/10 text-[#233A2B]/70'
                    }`}
                  >
                    {slotCfg?.shortLabel} · Siap Menerima SMT
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="xl:col-span-4 rounded-2xl glass-panel p-3.5 flex flex-col justify-between min-w-0">
          <div className="flex items-center justify-between gap-2 text-xs text-[#233A2B]/75">
            <span className="font-medium">Buddy Aktif</span>
            <span className="font-mono-tabular font-bold text-[#FF3B1A] shrink-0">
              {snapshot.activeSessions.length} / 3 Slot
            </span>
          </div>
          <div className="my-1.5 flex items-center gap-2 text-lg sm:text-xl font-bold font-mono-tabular text-[#233A2B] whitespace-nowrap">
            <Clock className="w-4 h-4 text-[#FF3B1A] shrink-0" />
            <span>{clockWib.time} WIB</span>
          </div>
          <div className="text-[11px] text-[#233A2B]/65 font-mono-tabular truncate">
            {clockWib.date} · Tutup {snapshot.settings.closingTimeWib} WIB
          </div>
        </div>
      </div>
    </div>
  );
}
