import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  LocateFixed,
  Lock,
  LogOut,
  MapPin,
  Pause,
  Play,
  UserCheck,
  XCircle,
} from 'lucide-react';
import type {
  AuthSessionUser,
  PublicQueueSnapshot,
  StandbySlotCode,
} from '../types/buddyQueue';
import { ROTATION_ORDER } from '../shared/queueLogic';
import {
  apiCompleteBuddy,
  apiGpsCheckIn,
  apiStartBuddy,
  apiTogglePause,
} from '../services/apiClient';
import {
  DEFAULT_CHECKIN_RADIUS_METERS,
  DEFAULT_STORE_LATITUDE,
  DEFAULT_STORE_LONGITUDE,
  evaluateStoreGeofence,
} from '../utils/geofence';
import { calculateCrPercent } from '../utils/weeklyInsights';
import { formatDurationSeconds, formatIdr } from '../utils/wibTime';
import { Button3D } from '../components/Button3D';
import { SmtAvatar } from '../components/SmtAvatar';

interface SmtOperationPanelProps {
  snapshot: PublicQueueSnapshot;
  authUser: AuthSessionUser;
  onSnapshotUpdate: (next: PublicQueueSnapshot) => void;
  onRequireLogin: () => void;
  onLogout: () => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export function SmtOperationPanel({
  snapshot,
  authUser,
  onSnapshotUpdate,
  onRequireLogin,
  onLogout,
  onNotify,
}: SmtOperationPanelProps) {
  const [txAmountInput, setTxAmountInput] = useState('');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [gpsStatus, setGpsStatus] = useState<{
    state: 'IDLE' | 'LOCATING' | 'OK' | 'OUT_OF_RANGE' | 'ERROR';
    message?: string;
    distanceMeters?: number;
    coords?: { lat: number; lng: number; accuracy?: number };
  }>({ state: 'IDLE' });

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const isIndividualSmtLoggedIn = authUser.role === 'SMT' && Boolean(authUser.employeeId);

  const currentSmt = useMemo(() => {
    if (!isIndividualSmtLoggedIn) return undefined;
    return snapshot.smtMaster.find(
      (s) => s.employeeId === authUser.employeeId && s.activeStatus === 'ACTIVE',
    );
  }, [snapshot.smtMaster, authUser.employeeId, isIndividualSmtLoggedIn]);

  const queueIndex = useMemo(
    () => snapshot.waitingQueue.findIndex((q) => q.employeeId === currentSmt?.employeeId),
    [snapshot.waitingQueue, currentSmt],
  );
  const queueEntry = useMemo(
    () =>
      snapshot.waitingQueue.find((q) => q.employeeId === currentSmt?.employeeId) ??
      snapshot.pausedQueue.find((q) => q.employeeId === currentSmt?.employeeId) ??
      snapshot.frozenQueue.find((q) => q.employeeId === currentSmt?.employeeId),
    [snapshot.waitingQueue, snapshot.pausedQueue, snapshot.frozenQueue, currentSmt],
  );

  const activeSession = useMemo(
    () => snapshot.activeSessions.find((s) => s.employeeId === currentSmt?.employeeId) ?? null,
    [snapshot.activeSessions, currentSmt],
  );

  const nextAvailableSlot = useMemo<StandbySlotCode | null>(() => {
    const occupied = new Set(snapshot.activeSessions.map((s) => s.standbySlot));
    const startIdx = ((snapshot.settings.nextDispatchIndex % 3) + 3) % 3;
    for (let offset = 0; offset < 3; offset++) {
      const code = ROTATION_ORDER[(startIdx + offset) % 3];
      const cfg = snapshot.settings.slots.find((s) => s.slotCode === code && s.active);
      if (cfg && !occupied.has(code)) return code;
    }
    return null;
  }, [snapshot.activeSessions, snapshot.settings.nextDispatchIndex, snapshot.settings.slots]);

  const isFirstInQueue = queueIndex === 0;
  const isStoreOpen = snapshot.settings.systemStatus === 'OPEN' && !snapshot.isClosingTimePassed;

  const personalTodaySessions = useMemo(
    () => snapshot.todaySessions.filter((s) => s.employeeId === currentSmt?.employeeId),
    [snapshot.todaySessions, currentSmt],
  );
  const personalTodayCompleted = useMemo(
    () => personalTodaySessions.filter((s) => s.sessionStatus === 'COMPLETED'),
    [personalTodaySessions],
  );
  const personalTodaySuccess = useMemo(
    () => personalTodayCompleted.filter((s) => s.transactionStatus === 'SUCCESS').length,
    [personalTodayCompleted],
  );
  const personalTodayCr = useMemo(
    () => calculateCrPercent(personalTodaySuccess, personalTodayCompleted.length),
    [personalTodaySuccess, personalTodayCompleted.length],
  );
  const personalTodaySales = useMemo(
    () =>
      snapshot.todayTransactions
        .filter((t) => t.employeeId === currentSmt?.employeeId)
        .reduce((acc, t) => acc + t.transactionValue, 0),
    [snapshot.todayTransactions, currentSmt],
  );

  // Strict per-SMT ownership lock: only the logged-in individual SMT user can view/control their own SMT panel
  if (!isIndividualSmtLoggedIn || !currentSmt) {
    return (
      <div className="max-w-xl mx-auto px-6 py-16 text-center">
        <div className="rounded-3xl glass-panel p-8 space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-[#FF3B1A]/12 border border-[#FF3B1A]/35 flex items-center justify-center mx-auto">
            <Lock className="w-7 h-7 text-[#FF3B1A]" />
          </div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#FF3B1A]">
            Akses Pribadi Per User SMT
          </p>
          <h1 className="text-2xl font-bold text-[#233A2B]">
            Masuk dengan Akun SMT Anda
          </h1>
          <p className="text-sm text-[#233A2B]/80 leading-relaxed">
            Panel SMT hanya dapat dikontrol secara pribadi oleh masing-masing SMT yang sedang login menggunakan Employee ID dan PIN.
            {authUser.role === 'ADMIN'
              ? ' Anda sedang login sebagai Admin — gunakan menu Admin untuk pengaturan supervisor, atau masuk sebagai akun SMT tertentu untuk mengoperasikan sesi pribadi.'
              : ''}
          </p>
          <div className="pt-2">
            <Button3D
              variant="emerald"
              size="md"
              onClick={onRequireLogin}
              icon={<UserCheck className="w-4 h-4" />}
            >
              Masuk sebagai SMT
            </Button3D>
          </div>
        </div>
      </div>
    );
  }

  const handleStartBuddy = async () => {
    setBusyAction('START');
    try {
      const next = await apiStartBuddy(currentSmt.employeeId);
      onSnapshotUpdate(next);
      onNotify('success', `${currentSmt.smtName} memulai sesi buddy.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal memulai sesi buddy.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleComplete = async (outcome: 'SUCCESS' | 'NO_TRANSACTION') => {
    if (!activeSession) return;
    const cleanDigits = txAmountInput.replace(/[^\d]/g, '');
    const numericVal = Number(cleanDigits);
    if (outcome === 'SUCCESS' && (!Number.isFinite(numericVal) || numericVal <= 0)) {
      onNotify('error', 'Masukkan nominal transaksi yang valid (lebih dari Rp 0).');
      return;
    }

    setBusyAction(outcome);
    try {
      const next = await apiCompleteBuddy({
        sessionId: activeSession.sessionId,
        outcome,
        transactionValue: outcome === 'SUCCESS' ? numericVal : 0,
      });
      onSnapshotUpdate(next);
      setTxAmountInput('');
      onNotify(
        'success',
        outcome === 'SUCCESS'
          ? `Transaksi ${formatIdr(numericVal)} tersimpan. ${currentSmt.smtName} kembali ke antrian.`
          : `Sesi selesai tanpa transaksi. ${currentSmt.smtName} kembali ke antrian.`,
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal menyelesaikan sesi.');
    } finally {
      setBusyAction(null);
    }
  };

  const handlePauseToggle = async (action: 'PAUSE' | 'RESUME') => {
    setBusyAction(action);
    try {
      const next = await apiTogglePause(currentSmt.employeeId, action);
      onSnapshotUpdate(next);
      onNotify(
        'success',
        action === 'PAUSE'
          ? `${currentSmt.smtName} berstatus PAUSE.`
          : `${currentSmt.smtName} kembali aktif di antrian.`,
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal mengubah status pause.');
    } finally {
      setBusyAction(null);
    }
  };

  const storeLat = snapshot.settings.storeLatitude ?? DEFAULT_STORE_LATITUDE;
  const storeLng = snapshot.settings.storeLongitude ?? DEFAULT_STORE_LONGITUDE;
  const checkInRadius = snapshot.settings.checkInRadiusMeters ?? DEFAULT_CHECKIN_RADIUS_METERS;

  const handleGpsCheckIn = () => {
    if (!('geolocation' in navigator)) {
      const msg = 'Browser perangkat ini tidak mendukung GPS / Geolocation.';
      setGpsStatus({ state: 'ERROR', message: msg });
      onNotify('error', msg);
      return;
    }

    setBusyAction('GPS_CHECKIN');
    setGpsStatus({ state: 'LOCATING', message: 'Membaca koordinat GPS perangkat...' });

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        const accuracy = Number.isFinite(position.coords.accuracy)
          ? Math.round(position.coords.accuracy)
          : undefined;
        const localEval = evaluateStoreGeofence(lat, lng, storeLat, storeLng, checkInRadius);

        try {
          const res = await apiGpsCheckIn({
            employeeId: currentSmt.employeeId,
            latitude: lat,
            longitude: lng,
            accuracyMeters: accuracy,
          });
          onSnapshotUpdate(res.snapshot);
          setGpsStatus({
            state: 'OK',
            distanceMeters: res.distanceMeters,
            message: res.message,
            coords: { lat, lng, accuracy },
          });
          onNotify('success', res.message);
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Verifikasi absensi GPS gagal.';
          setGpsStatus({
            state: localEval.withinRadius ? 'ERROR' : 'OUT_OF_RANGE',
            distanceMeters: localEval.distanceMeters,
            message: msg,
            coords: { lat, lng, accuracy },
          });
          onNotify('error', msg);
        } finally {
          setBusyAction(null);
        }
      },
      (geoErr) => {
        let msg = 'Gagal membaca lokasi GPS perangkat.';
        if (geoErr.code === geoErr.PERMISSION_DENIED) {
          msg = 'Izin lokasi GPS ditolak. Aktifkan izin Lokasi untuk browser ini agar dapat absen di Informa Cilegon Center Mall.';
        } else if (geoErr.code === geoErr.POSITION_UNAVAILABLE) {
          msg = 'Sinyal GPS tidak tersedia. Pastikan GPS/Lokasi perangkat menyala.';
        } else if (geoErr.code === geoErr.TIMEOUT) {
          msg = 'Waktu pencarian GPS habis. Coba lagi di area terbuka atau dekat jendela.';
        }
        setGpsStatus({ state: 'ERROR', message: msg });
        onNotify('error', msg);
        setBusyAction(null);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  };

  const liveElapsedSec = activeSession
    ? Math.max(0, Math.floor((nowMs - Date.parse(activeSession.startTime)) / 1000))
    : 0;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#233A2B]/15">
        <div>
          <p className="text-xs font-bold text-[#FF3B1A] uppercase tracking-wider">
            Panel Operasional Pribadi · Antrian FIFO
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#233A2B] tracking-tight">
            Kontrol Sesi &amp; Transaksi {currentSmt.smtName}
          </h1>
        </div>

        <div className="hidden sm:block">
          <Button3D
            variant="ghost"
            size="sm"
            onClick={onLogout}
            icon={<LogOut className="w-4 h-4" />}
          >
            Keluar ({currentSmt.employeeId})
          </Button3D>
        </div>
      </div>

      {snapshot.settings.systemStatus !== 'OPEN' && (
        <div className="rounded-2xl border border-[#FF3B1A]/45 bg-[#FFE4DE] p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-[#FF3B1A] shrink-0 mt-0.5" />
          <div className="text-sm">
            <div className="font-bold text-[#233A2B]">
              Status Operasional: {snapshot.settings.systemStatus} (Batas {snapshot.settings.closingTimeWib} WIB)
            </div>
            <p className="text-[#233A2B]/75 mt-0.5">
              Penugasan buddy baru dinonaktifkan. Sesi aktif yang sedang berjalan tetap dapat diselesaikan dan diinput transaksinya hingga laporan harian ditutup.
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* LEFT: Personal SMT Profile, Queue Status & Primary Actions */}
        <div className="lg:col-span-7 space-y-6">
          <div className="rounded-2xl glass-panel p-6">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-[#233A2B]/14">
              <div className="flex items-center gap-4">
                <SmtAvatar
                  name={currentSmt.smtName}
                  photoUrl={currentSmt.photoUrl}
                  employeeId={currentSmt.employeeId}
                  size="lg"
                  highlight={Boolean(activeSession) || isFirstInQueue}
                />
                <div>
                  <div className="text-xs font-mono-tabular text-[#FF3B1A] font-bold">
                    {currentSmt.employeeId} · {currentSmt.role.replace('_', ' ')}
                  </div>
                  <h2 className="text-2xl font-bold text-[#233A2B]">{currentSmt.smtName}</h2>
                  <div className="text-xs text-[#233A2B]/70 mt-0.5">
                    {currentSmt.specialty || 'Sales Marketing Team'}
                  </div>
                </div>
              </div>

              <div className="w-full sm:w-auto pt-3 sm:pt-0 border-t sm:border-t-0 border-[#233A2B]/12 text-left sm:text-right">
                <div className="text-xs text-[#233A2B]/65">Status Saat Ini</div>
                <div className="mt-1 text-lg font-bold text-[#233A2B]">
                  {activeSession
                    ? `BUDDY AKTIF (${activeSession.standbySlot})`
                    : queueEntry?.queueStatus === 'PAUSED'
                      ? 'ISTIRAHAT / PAUSE'
                      : queueEntry?.queueStatus === 'FROZEN'
                        ? 'DIBEKUKAN (CLOSING)'
                        : isFirstInQueue
                          ? 'GILIRAN #1 — SIAP'
                          : queueIndex > 0
                            ? `ANTRIAN #${queueIndex + 1}`
                            : 'BELUM TERDAFTAR'}
                </div>
              </div>
            </div>

            {/* Operational Telemetry Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-5 border-b border-[#233A2B]/14">
              <div>
                <div className="text-xs text-[#233A2B]/65">Posisi Antrian</div>
                <div className="mt-1 text-lg font-mono-tabular font-bold text-[#233A2B]">
                  {activeSession
                    ? 'Sedang Melayani'
                    : queueIndex >= 0
                      ? `#${queueIndex + 1} dari ${snapshot.waitingQueue.length}`
                      : '—'}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#233A2B]/65">Entrance Penugasan</div>
                <div className="mt-1 text-sm font-semibold text-[#233A2B]">
                  {activeSession
                    ? `${activeSession.standbySlot} · ${activeSession.entrance}`
                    : isFirstInQueue && nextAvailableSlot
                      ? `${nextAvailableSlot} (Rotasi Berikutnya)`
                      : 'Menunggu Giliran'}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#233A2B]/65">Mulai Sesi</div>
                <div className="mt-1 text-sm font-mono-tabular font-semibold text-[#233A2B]">
                  {activeSession ? activeSession.startTime.slice(11, 19) + ' WIB' : '—'}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#233A2B]/65">Timer Berjalan</div>
                <div className="mt-1 text-lg font-mono-tabular font-bold text-[#FF3B1A] flex items-center gap-1.5">
                  <Clock className="w-4 h-4 shrink-0" />
                  <span>{activeSession ? formatDurationSeconds(liveElapsedSec) : '00:00'}</span>
                </div>
              </div>
            </div>

            {/* Action Zone */}
            {!activeSession ? (
              <div className="pt-6 space-y-4">
                <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-3">
                  <Button3D
                    variant="emerald"
                    size="lg"
                    loading={busyAction === 'START'}
                    disabled={
                      !isStoreOpen ||
                      !isFirstInQueue ||
                      !nextAvailableSlot ||
                      queueEntry?.queueStatus !== 'WAITING'
                    }
                    onClick={handleStartBuddy}
                    icon={<Play className="w-5 h-5" />}
                    className="w-full sm:w-auto"
                  >
                    SEDANG BUDDY
                  </Button3D>

                  {queueEntry?.queueStatus === 'WAITING' && (
                    <Button3D
                      variant="amber"
                      size="md"
                      loading={busyAction === 'PAUSE'}
                      onClick={() => handlePauseToggle('PAUSE')}
                      icon={<Pause className="w-4 h-4" />}
                      className="w-full sm:w-auto"
                    >
                      PAUSE
                    </Button3D>
                  )}

                  {queueEntry?.queueStatus === 'PAUSED' && (
                    <Button3D
                      variant="navy"
                      size="md"
                      loading={busyAction === 'RESUME'}
                      onClick={() => handlePauseToggle('RESUME')}
                      icon={<Play className="w-4 h-4" />}
                      className="w-full sm:w-auto"
                    >
                      RESUME
                    </Button3D>
                  )}
                </div>

                {!isFirstInQueue && queueEntry?.queueStatus === 'WAITING' && (
                  <p className="text-xs text-[#233A2B]/75">
                    Tombol SEDANG BUDDY hanya aktif untuk SMT urutan #1 sesuai aturan antrian FIFO global. Giliran saat ini:{' '}
                    <span className="text-[#FF3B1A] font-bold">
                      {snapshot.waitingQueue[0]?.smtName}
                    </span>
                    .
                  </p>
                )}
                {isFirstInQueue && !nextAvailableSlot && isStoreOpen && (
                  <p className="text-xs font-semibold text-[#FF3B1A]">
                    Semua 3 slot standby (L1-A, L1-B, L2-A) sedang terisi. Menunggu salah satu sesi selesai.
                  </p>
                )}
              </div>
            ) : (
              <div className="pt-6 space-y-5">
                <div>
                  <label
                    htmlFor="transaction-amount"
                    className="block text-xs font-semibold text-[#233A2B]/85 mb-2"
                  >
                    Nominal Transaksi Penjualan (IDR)
                  </label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-sm font-mono-tabular font-semibold text-[#233A2B]/60">
                      Rp
                    </span>
                    <input
                      id="transaction-amount"
                      type="text"
                      inputMode="numeric"
                      value={txAmountInput}
                      onChange={(e) => {
                        const raw = e.target.value.replace(/[^\d]/g, '');
                        setTxAmountInput(raw ? Number(raw).toLocaleString('id-ID') : '');
                      }}
                      placeholder="Contoh: 12.500.000"
                      className="w-full pl-11 pr-4 py-3 rounded-xl bg-white border border-[#233A2B]/22 text-lg font-mono-tabular font-bold text-[#233A2B] placeholder:text-[#233A2B]/35 focus:outline-none focus:border-[#FF3B1A]"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <Button3D
                    variant="emerald"
                    size="lg"
                    loading={busyAction === 'SUCCESS'}
                    onClick={() => handleComplete('SUCCESS')}
                    icon={<CheckCircle2 className="w-5 h-5" />}
                  >
                    TRANSAKSI BERHASIL
                  </Button3D>

                  <Button3D
                    variant="navy"
                    size="lg"
                    loading={busyAction === 'NO_TRANSACTION'}
                    onClick={() => handleComplete('NO_TRANSACTION')}
                    icon={<XCircle className="w-5 h-5" />}
                  >
                    TIDAK ADA TRANSAKSI
                  </Button3D>
                </div>
              </div>
            )}
          </div>

          {/* Personal KPI Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="rounded-2xl glass-panel p-4">
              <div className="text-xs text-[#233A2B]/65">Buddy Hari Ini</div>
              <div className="mt-1 text-2xl font-mono-tabular font-bold text-[#233A2B]">
                {personalTodaySessions.length}
              </div>
            </div>
            <div className="rounded-2xl glass-panel p-4">
              <div className="text-xs text-[#233A2B]/65">Berhasil</div>
              <div className="mt-1 text-2xl font-mono-tabular font-bold text-[#233A2B]">
                {personalTodaySuccess}
              </div>
            </div>
            <div className="rounded-2xl bg-[#233A2B] border border-[#233A2B] p-4 shadow-sm">
              <div className="text-xs text-[#EADBBF]/80">CR Pribadi</div>
              <div className="mt-1 text-2xl font-mono-tabular font-bold text-[#FF3B1A]">
                {personalTodayCr}%
              </div>
            </div>
            <div className="rounded-2xl glass-panel p-4">
              <div className="text-xs text-[#233A2B]/65">Penjualan</div>
              <div className="mt-1 text-lg font-mono-tabular font-bold text-[#233A2B] truncate">
                {formatIdr(personalTodaySales)}
              </div>
            </div>
          </div>

          {/* GPS Geofence Attendance Check-In */}
          <div className="rounded-2xl glass-panel p-5 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#FF3B1A]">
                  <MapPin className="w-4 h-4" />
                  Absensi Lokasi GPS · {snapshot.settings.storeName}
                </div>
                <p className="text-xs text-[#233A2B]/75">
                  Pendaftaran antrian otomatis memverifikasi titik lokasi perangkat Anda dalam radius{' '}
                  <span className="font-mono-tabular font-bold text-[#233A2B]">{checkInRadius} m</span>{' '}
                  dari koordinat{' '}
                  <span className="font-mono-tabular font-semibold text-[#233A2B]">
                    {storeLat.toFixed(4)}, {storeLng.toFixed(4)}
                  </span>.
                </p>
              </div>
              <Button3D
                variant="navy"
                size="sm"
                loading={busyAction === 'GPS_CHECKIN'}
                onClick={handleGpsCheckIn}
                icon={<LocateFixed className="w-4 h-4" />}
              >
                {queueEntry ? 'Verifikasi Absen GPS' : 'Absen & Daftar Antrian (GPS)'}
              </Button3D>
            </div>

            {gpsStatus.state !== 'IDLE' && (
              <div
                role="status"
                className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium flex flex-wrap items-center justify-between gap-2 ${
                  gpsStatus.state === 'OK'
                    ? 'bg-[#233A2B] border-[#233A2B] text-[#EADBBF]'
                    : gpsStatus.state === 'LOCATING'
                      ? 'bg-[#EADBBF]/80 border-[#233A2B]/20 text-[#233A2B]'
                      : 'bg-[#FFE4DE] border-[#FF3B1A]/50 text-[#7A1806]'
                }`}
              >
                <span>{gpsStatus.message}</span>
                {gpsStatus.distanceMeters !== undefined && Number.isFinite(gpsStatus.distanceMeters) && (
                  <span className="font-mono-tabular font-bold shrink-0">
                    Jarak: {gpsStatus.distanceMeters} m
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT: Live Slot Status & Read-only FIFO Queue Overview */}
        <div className="lg:col-span-5 space-y-6">
          <div className="rounded-2xl glass-panel p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold text-[#233A2B] uppercase tracking-wide">
                Status 3 Slot Standby
              </h3>
              <span className="text-xs font-mono-tabular font-bold text-[#FF3B1A]">
                L1-A → L1-B → L2-A
              </span>
            </div>

            <div className="space-y-3">
              {ROTATION_ORDER.map((code) => {
                const occ = snapshot.activeSessions.find((s) => s.standbySlot === code);
                const isNext = nextAvailableSlot === code;
                const elapsed = occ
                  ? Math.max(0, Math.floor((nowMs - Date.parse(occ.startTime)) / 1000))
                  : 0;

                return (
                  <div
                    key={code}
                    className={`rounded-xl border p-3.5 flex items-center justify-between gap-3 ${
                      occ
                        ? 'bg-[#FFE4DE] border-[#FF3B1A]/50'
                        : isNext
                          ? 'bg-[#233A2B] border-[#233A2B] text-[#EADBBF]'
                          : 'bg-white/80 border-[#233A2B]/12'
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2 text-xs">
                        <span className={`font-mono-tabular font-bold ${isNext && !occ ? 'text-[#EADBBF]' : 'text-[#233A2B]'}`}>
                          {code}
                        </span>
                        <span className={isNext && !occ ? 'text-[#EADBBF]/45' : 'text-[#233A2B]/35'}>·</span>
                        <span className={isNext && !occ ? 'text-[#EADBBF]/80' : 'text-[#233A2B]/70'}>
                          {code === 'L2-A' ? 'Gate Entrance 2, Floor 2' : 'Gate Entrance 1, Floor 1'}
                        </span>
                      </div>
                      <div className={`mt-1 text-sm font-semibold ${isNext && !occ ? 'text-[#EADBBF]' : 'text-[#233A2B]'}`}>
                        {occ ? occ.smtName : isNext ? 'Slot Giliran Berikutnya' : 'Kosong / Siap'}
                      </div>
                    </div>

                    <div className="text-right font-mono-tabular text-xs">
                      {occ ? (
                        <span className="text-[#B8250D] font-bold">
                          {formatDurationSeconds(elapsed)}
                        </span>
                      ) : isNext ? (
                        <span className="text-[#FF3B1A] font-bold">NEXT</span>
                      ) : (
                        <span className="text-[#233A2B]/45 font-semibold">IDLE</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl glass-panel p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-[#233A2B] uppercase tracking-wide">
                Urutan Antrian Menunggu ({snapshot.waitingQueue.length})
              </h3>
              <span className="text-xs font-mono-tabular text-[#233A2B]/65">FIFO Global</span>
            </div>
            <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
              {snapshot.waitingQueue.length === 0 ? (
                <p className="text-xs text-[#233A2B]/65 py-4 text-center">
                  Tidak ada SMT dalam daftar tunggu.
                </p>
              ) : (
                snapshot.waitingQueue.map((q, idx) => {
                  const isMine = q.employeeId === currentSmt.employeeId;
                  return (
                    <div
                      key={q.queueId}
                      className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl border ${
                        isMine
                          ? 'bg-[#233A2B] border-[#FF3B1A] text-[#EADBBF]'
                          : 'bg-white/80 border-[#233A2B]/12 text-[#233A2B]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="text-xs font-mono-tabular font-bold text-[#FF3B1A] w-6">
                          #{idx + 1}
                        </span>
                        <span className={`text-sm font-semibold truncate ${isMine ? 'text-[#EADBBF]' : 'text-[#233A2B]'}`}>
                          {q.smtName} {isMine ? '(Anda)' : ''}
                        </span>
                      </div>
                      <span className={`text-xs font-mono-tabular ${isMine ? 'text-[#EADBBF]/75' : 'text-[#233A2B]/60'}`}>
                        {q.employeeId}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
