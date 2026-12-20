import { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  Clock,
  Maximize2,
  Minimize2,
  Move3d,
  Play,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { PublicQueueSnapshot, StandbySlotCode } from '../types/buddyQueue';
import { ROTATION_ORDER } from '../shared/queueLogic';
import {
  announcementEngine,
  type AudioSettings,
  type VoiceStudioPersona,
} from '../features/announcements/announcementEngine';
import { buildStationAnnouncementText } from '../utils/voiceText';
import { formatDurationSeconds, getWibParts } from '../utils/wibTime';
import { Button3D } from '../components/Button3D';
import { QueueStage3D, type Card3DSmtData } from '../components/QueueStage3D';
import { SmtAvatar } from '../components/SmtAvatar';

interface PublicQueueDisplayProps {
  snapshot: PublicQueueSnapshot;
  audioSettings: AudioSettings;
  onUpdateAudioSettings: (next: Partial<AudioSettings>) => void;
  onReplayTeaser: () => void;
  onAudioNotice?: (type: 'success' | 'error', text: string) => void;
}

export function PublicQueueDisplay({
  snapshot,
  audioSettings,
  onUpdateAudioSettings,
  onReplayTeaser,
  onAudioNotice,
}: PublicQueueDisplayProps) {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [testingAudio, setTestingAudio] = useState(false);
  const [inspectedId, setInspectedId] = useState<string | null>(null);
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

  const handleActivateAudio = async () => {
    await announcementEngine.activate();
    onUpdateAudioSettings({ activated: true });
    if (snapshot.latestAnnouncement) {
      announcementEngine.markSeenWithoutPlaying(snapshot.latestAnnouncement.eventId);
    }
    const upcomingNames = snapshot.waitingQueue.slice(0, 10).map((q) => q.smtName);
    if (upcomingNames.length > 0) {
      void announcementEngine.prewarmUpcoming(upcomingNames, audioSettings.voicePersona);
    }
    onAudioNotice?.('success', 'Voice Studio aktif & siap memutar pengumuman bandara.');
  };

  const handleTestAnnouncement = async () => {
    if (testingAudio) return;
    setTestingAudio(true);
    try {
      await announcementEngine.activate();
      onUpdateAudioSettings({ activated: true });
      const targetName = snapshot.waitingQueue[0]?.smtName ?? 'Nadia Kusuma';
      const result = await announcementEngine.announceEvent(
        `TEST-${Date.now()}`,
        buildStationAnnouncementText(targetName),
        { ...audioSettings, activated: true },
        true,
      );
      if (result.engine === 'chime-only') {
        onAudioNotice?.(
          'error',
          result.reason ||
            'Koneksi Voice Studio belum tersedia — hanya bel bandara diputar agar suara tidak berubah kaku.',
        );
      }
    } finally {
      setTestingAudio(false);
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

      {/* Top Display Info & Audio Bar */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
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

        <div className="pointer-events-auto flex items-center gap-2 overflow-x-auto max-w-full pb-1 sm:pb-0 sm:flex-wrap">
          {!audioSettings.activated ? (
            <Button3D
              variant="emerald"
              size="sm"
              onClick={handleActivateAudio}
              icon={<Volume2 className="w-3.5 h-3.5" />}
              aria-label="Aktifkan Audio Pengumuman"
            >
              Voice Studio
            </Button3D>
          ) : (
            <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-[#FAF4E9]/95 border border-[#233A2B]/18 shadow-sm shrink-0">
              <button
                type="button"
                onClick={() =>
                  onUpdateAudioSettings({ announcementEnabled: !audioSettings.announcementEnabled })
                }
                className="p-1.5 rounded-lg text-[#233A2B] hover:bg-[#233A2B]/10 cursor-pointer"
                aria-label={
                  audioSettings.announcementEnabled
                    ? 'Nonaktifkan Pengumuman Suara'
                    : 'Aktifkan Pengumuman Suara'
                }
              >
                {audioSettings.announcementEnabled ? (
                  <Volume2 className="w-4 h-4 text-[#FF3B1A]" />
                ) : (
                  <VolumeX className="w-4 h-4 text-[#233A2B]/40" />
                )}
              </button>

              <button
                type="button"
                onClick={() => onUpdateAudioSettings({ bellEnabled: !audioSettings.bellEnabled })}
                className="p-1.5 rounded-lg text-[#233A2B] hover:bg-[#233A2B]/10 cursor-pointer"
                aria-label={audioSettings.bellEnabled ? 'Nonaktifkan Bel' : 'Aktifkan Bel'}
              >
                {audioSettings.bellEnabled ? (
                  <Bell className="w-4 h-4 text-[#233A2B]" />
                ) : (
                  <BellOff className="w-4 h-4 text-[#233A2B]/40" />
                )}
              </button>

              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={audioSettings.volume}
                onChange={(e) => onUpdateAudioSettings({ volume: Number(e.target.value) })}
                aria-label="Volume Pengumuman"
                className="w-16 sm:w-20 accent-[#FF3B1A] cursor-pointer"
              />

              <select
                value={audioSettings.voicePersona}
                onChange={(e) =>
                  onUpdateAudioSettings({
                    voicePersona: e.target.value as VoiceStudioPersona,
                  })
                }
                aria-label="Pilih Karakter Suara Bandara"
                className="px-2 py-1 rounded-lg bg-white border border-[#233A2B]/20 text-[11px] font-semibold text-[#233A2B] cursor-pointer focus:outline-none focus:border-[#FF3B1A]"
              >
                <optgroup label="Microsoft Edge TTS">
                  <option value="id-ID-GadisNeural">Gadis (Bandara)</option>
                  <option value="id-ID-ArdiNeural">Ardi (Natural)</option>
                </optgroup>
                <optgroup label="Cartesia Sonic">
                  <option value="cartesia-galang">Galang (Sonic)</option>
                  <option value="cartesia-siti">Siti (Sonic)</option>
                </optgroup>
              </select>

              <button
                type="button"
                disabled={testingAudio}
                onClick={handleTestAnnouncement}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FF3B1A] disabled:opacity-60 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                <Play className="w-3 h-3" />
                {testingAudio ? 'Memutar...' : 'Uji Suara'}
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onReplayTeaser}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#FAF4E9]/95 border border-[#233A2B]/18 text-xs font-semibold text-[#233A2B] hover:border-[#FF3B1A]/70 shadow-sm cursor-pointer whitespace-nowrap shrink-0"
            aria-label="Putar Teaser 12 Detik"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#FF3B1A]" />
            <span>Teaser 12s</span>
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
            <div className="rounded-2xl glass-panel p-4 text-xs font-medium text-[#233A2B]/80">
              {snapshot.settings.systemStatus === 'OPEN'
                ? 'Semua SMT sedang bertugas atau antrian kosong.'
                : `Status Operasional: ${snapshot.settings.systemStatus} (22:10 WIB).`}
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
              Belum ada SMT tambahan di daftar tunggu.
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
