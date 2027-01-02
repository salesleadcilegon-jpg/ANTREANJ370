import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Clock,
  KeyRound,
  Lock,
  LogOut,
  MapPin,
  Pause,
  Play,
  PlayCircle,
  ShieldCheck,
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
  apiChangeSmtPassword,
  apiCompleteBuddy,
  apiStartBuddy,
  apiTogglePause,
} from '../services/apiClient';
import {
  DEFAULT_CHECKIN_RADIUS_METERS,
  DEFAULT_STORE_LATITUDE,
  DEFAULT_STORE_LONGITUDE,
} from '../utils/geofence';
import { calculateCrPercent } from '../utils/weeklyInsights';
import { maskWhatsappNumber } from '../utils/whatsapp';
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

const PENDING_REASON_CHIPS = [
  'Masih survei harga',
  'Diskusi dengan keluarga',
  'Stok / warna belum tersedia',
  'Menunggu jadwal renovasi',
  'Bandingkan promo / cicilan',
];

export function SmtOperationPanel({
  snapshot,
  authUser,
  onSnapshotUpdate,
  onRequireLogin,
  onLogout,
  onNotify,
}: SmtOperationPanelProps) {
  const [completionMode, setCompletionMode] = useState<'SUCCESS' | 'NO_TRANSACTION'>('SUCCESS');
  const [txAmountInput, setTxAmountInput] = useState('');
  const [fproCountInput, setFproCountInput] = useState('');
  const [comserValueInput, setComserValueInput] = useState('');
  const [pendingValueInput, setPendingValueInput] = useState('');
  const [pendingReasonInput, setPendingReasonInput] = useState('');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [currentPasswordInput, setCurrentPasswordInput] = useState('');
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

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
            Panel SMT hanya dapat dikontrol secara pribadi oleh masing-masing SMT yang sedang login menggunakan lokasi GPS dan password akun (awal: Employee ID).
            {authUser.role === 'ADMIN'
              ? ' Anda sedang login sebagai Admin — gunakan menu Admin untuk memulai Buddy atas nama urutan #1/#2 yang belum klik.'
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
    const txVal = Number(txAmountInput.replace(/[^\d]/g, '')) || 0;
    const fproVal = Math.max(0, Math.round(Number(fproCountInput.replace(/[^\d]/g, '')) || 0));
    const comserVal = Math.max(0, Math.round(Number(comserValueInput.replace(/[^\d]/g, '')) || 0));
    const pendingVal = Math.max(0, Math.round(Number(pendingValueInput.replace(/[^\d]/g, '')) || 0));
    const reasonText = pendingReasonInput.trim();

    if (outcome === 'SUCCESS' && (!Number.isFinite(txVal) || txVal <= 0)) {
      onNotify('error', 'Value transaksi wajib lebih besar dari Rp 0 untuk Transaksi Berhasil.');
      return;
    }
    if (outcome === 'NO_TRANSACTION' && !reasonText) {
      onNotify('error', 'Reason / alasan wajib diisi untuk status Pending / Tidak Transaksi.');
      return;
    }

    setBusyAction(outcome);
    try {
      const next = await apiCompleteBuddy({
        sessionId: activeSession.sessionId,
        outcome,
        transactionValue: outcome === 'SUCCESS' ? txVal : 0,
        fproCount: outcome === 'SUCCESS' ? fproVal : 0,
        comserValue: outcome === 'SUCCESS' ? comserVal : 0,
        pendingValue: outcome === 'NO_TRANSACTION' ? pendingVal : 0,
        pendingReason: outcome === 'NO_TRANSACTION' ? reasonText : undefined,
      });
      onSnapshotUpdate(next);
      setTxAmountInput('');
      setFproCountInput('');
      setComserValueInput('');
      setPendingValueInput('');
      setPendingReasonInput('');
      onNotify(
        'success',
        outcome === 'SUCCESS'
          ? `Transaksi ${formatIdr(txVal)} (Fpro ${fproVal}, Comser ${formatIdr(comserVal)}) tersimpan. ${currentSmt.smtName} kembali ke antrian.`
          : `Pending ${formatIdr(pendingVal)} tersimpan (${reasonText}). ${currentSmt.smtName} kembali ke antrian.`,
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

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const currPw = currentPasswordInput.trim();
    const newPw = newPasswordInput.trim();
    const confirmPw = confirmPasswordInput.trim();
    if (!currPw) {
      onNotify('error', 'Masukkan password saat ini (default: Employee ID Anda).');
      return;
    }
    if (newPw.length < 4) {
      onNotify('error', 'Password baru minimal 4 karakter.');
      return;
    }
    if (newPw !== confirmPw) {
      onNotify('error', 'Konfirmasi password baru tidak cocok.');
      return;
    }
    setSavingPassword(true);
    try {
      await apiChangeSmtPassword({ currentPassword: currPw, newPassword: newPw });
      setCurrentPasswordInput('');
      setNewPasswordInput('');
      setConfirmPasswordInput('');
      setShowPasswordForm(false);
      onNotify('success', 'Password akun SMT berhasil diperbarui.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal mengubah password.');
    } finally {
      setSavingPassword(false);
    }
  };

  const storeLat = snapshot.settings.storeLatitude ?? DEFAULT_STORE_LATITUDE;
  const storeLng = snapshot.settings.storeLongitude ?? DEFAULT_STORE_LONGITUDE;
  const checkInRadius = snapshot.settings.checkInRadiusMeters ?? DEFAULT_CHECKIN_RADIUS_METERS;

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

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/Panduan-Simulasi-SMT-BUDDY-QUEUE.mp4"
            download="Panduan-Simulasi-SMT-BUDDY-QUEUE.mp4"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#233A2B] border border-[#233A2B] hover:border-[#FF3B1A] text-xs font-bold text-[#EADBBF] transition-colors whitespace-nowrap"
          >
            <PlayCircle className="w-3.5 h-3.5 text-[#FF3B1A]" />
            Video SMT
          </a>
          <a
            href="/Panduan-Penggunaan-BUDDY-QUEUE.pdf"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F6EEE0] border border-[#233A2B]/20 hover:border-[#FF3B1A] text-xs font-bold text-[#233A2B] transition-colors whitespace-nowrap"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#FF3B1A]" />
            Panduan PDF
          </a>
          <span className="hidden sm:inline-flex">
            <Button3D
              variant="ghost"
              size="sm"
              onClick={onLogout}
              icon={<LogOut className="w-4 h-4" />}
            >
              Keluar ({currentSmt.employeeId})
            </Button3D>
          </span>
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
                  <div className="text-xs text-[#233A2B]/70 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span>
                      {currentSmt.specialty || 'Sales Marketing Team'} · WA {maskWhatsappNumber(currentSmt.whatsappNumber)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowPasswordForm((v) => !v)}
                      className="inline-flex items-center gap-1 font-semibold text-[#FF3B1A] hover:underline cursor-pointer whitespace-nowrap"
                    >
                      <KeyRound className="w-3 h-3" />
                      <span>{showPasswordForm ? 'Tutup Edit Password' : 'Ubah Password'}</span>
                    </button>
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
                            ? `SIAP BUDDY (ANTRIAN #${queueIndex + 1})`
                            : isStoreOpen
                              ? 'SIAP BUDDY DI FLOOR'
                              : 'DITUTUP'}
                </div>
              </div>
            </div>

            {showPasswordForm && (
              <form
                onSubmit={handleChangePassword}
                className="py-5 border-b border-[#233A2B]/14 space-y-3"
              >
                <div className="text-xs font-bold text-[#233A2B]">
                  Ubah Password Login SMT (password awal sesuai Employee ID: {currentSmt.employeeId})
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="smt-current-pw" className="block text-[11px] font-semibold text-[#233A2B]/75 mb-1">
                      Password Saat Ini
                    </label>
                    <input
                      id="smt-current-pw"
                      type="password"
                      value={currentPasswordInput}
                      onChange={(e) => setCurrentPasswordInput(e.target.value)}
                      placeholder={currentSmt.employeeId}
                      required
                      className="w-full px-3 py-2 rounded-lg bg-white border border-[#233A2B]/20 text-xs text-[#233A2B] focus:outline-none focus:border-[#FF3B1A]"
                    />
                  </div>
                  <div>
                    <label htmlFor="smt-new-pw" className="block text-[11px] font-semibold text-[#233A2B]/75 mb-1">
                      Password Baru
                    </label>
                    <input
                      id="smt-new-pw"
                      type="password"
                      minLength={4}
                      value={newPasswordInput}
                      onChange={(e) => setNewPasswordInput(e.target.value)}
                      placeholder="Minimal 4 karakter"
                      required
                      className="w-full px-3 py-2 rounded-lg bg-white border border-[#233A2B]/20 text-xs text-[#233A2B] focus:outline-none focus:border-[#FF3B1A]"
                    />
                  </div>
                  <div>
                    <label htmlFor="smt-confirm-pw" className="block text-[11px] font-semibold text-[#233A2B]/75 mb-1">
                      Ulangi Password Baru
                    </label>
                    <input
                      id="smt-confirm-pw"
                      type="password"
                      minLength={4}
                      value={confirmPasswordInput}
                      onChange={(e) => setConfirmPasswordInput(e.target.value)}
                      placeholder="Ulangi password baru"
                      required
                      className="w-full px-3 py-2 rounded-lg bg-white border border-[#233A2B]/20 text-xs text-[#233A2B] focus:outline-none focus:border-[#FF3B1A]"
                    />
                  </div>
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={savingPassword}
                    className="px-4 py-2 rounded-lg bg-[#233A2B] hover:bg-[#2E4B38] text-[#EADBBF] text-xs font-bold cursor-pointer disabled:opacity-60 transition-colors"
                  >
                    {savingPassword ? 'Menyimpan...' : 'Simpan Password'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowPasswordForm(false);
                      setCurrentPasswordInput('');
                      setNewPasswordInput('');
                      setConfirmPasswordInput('');
                    }}
                    className="px-3.5 py-2 rounded-lg text-xs font-semibold text-[#233A2B]/75 hover:bg-[#233A2B]/10 cursor-pointer transition-colors"
                  >
                    Batal
                  </button>
                </div>
              </form>
            )}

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
                      !nextAvailableSlot ||
                      queueEntry?.queueStatus === 'FROZEN'
                    }
                    onClick={handleStartBuddy}
                    icon={<Play className="w-5 h-5" />}
                    className="w-full sm:w-auto"
                  >
                    {busyAction === 'START' ? 'Memproses Sesi Buddy...' : 'SEDANG BUDDY'}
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

                {busyAction && (
                  <div className="space-y-1.5">
                    <div className="h-1.5 w-full rounded-full bg-[#233A2B]/12 overflow-hidden">
                      <div className="h-full w-2/3 rounded-full bg-[#FF3B1A] animate-pulse" />
                    </div>
                    <p className="text-[11px] font-semibold text-[#233A2B]/75">
                      Menyimpan perubahan ke server... Mohon tunggu sebentar.
                    </p>
                  </div>
                )}

                {isStoreOpen && nextAvailableSlot && queueEntry?.queueStatus !== 'FROZEN' && (
                  <p className="text-xs text-[#233A2B]/75">
                    Mode fleksibel aktif: Anda bisa langsung menekan <strong>SEDANG BUDDY</strong> kapan pun melayani customer di floor (slot tersedia:{' '}
                    <span className="text-[#FF3B1A] font-bold">{nextAvailableSlot}</span>).
                  </p>
                )}
                {!nextAvailableSlot && isStoreOpen && (
                  <p className="text-xs font-semibold text-[#FF3B1A]">
                    Semua 3 slot standby (L1-A, L1-B, L2-A) sedang terisi. Menunggu salah satu sesi selesai.
                  </p>
                )}
              </div>
            ) : (
              <div className="pt-6 space-y-5">
                {/* Segmented switch: Transaksi Berhasil vs Pending / Tidak Transaksi */}
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#EADBBF] border border-[#233A2B]/15">
                  <button
                    type="button"
                    onClick={() => setCompletionMode('SUCCESS')}
                    className={`py-2.5 px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      completionMode === 'SUCCESS'
                        ? 'bg-[#1E7E4E] text-white shadow-sm'
                        : 'text-[#233A2B]/75 hover:text-[#233A2B]'
                    }`}
                  >
                    Berhasil Transaksi
                  </button>
                  <button
                    type="button"
                    onClick={() => setCompletionMode('NO_TRANSACTION')}
                    className={`py-2.5 px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      completionMode === 'NO_TRANSACTION'
                        ? 'bg-[#233A2B] text-[#EADBBF] shadow-sm'
                        : 'text-[#233A2B]/75 hover:text-[#233A2B]'
                    }`}
                  >
                    Pending / Tidak Transaksi
                  </button>
                </div>

                {completionMode === 'SUCCESS' ? (
                  <div className="space-y-4">
                    <div>
                      <label
                        htmlFor="transaction-amount"
                        className="block text-xs font-semibold text-[#233A2B]/85 mb-1.5"
                      >
                        Value Transaksi (Rp) *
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

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="fpro-count-input"
                          className="block text-xs font-semibold text-[#233A2B]/85 mb-1.5"
                        >
                          Jumlah Fpro
                        </label>
                        <input
                          id="fpro-count-input"
                          type="number"
                          min={0}
                          inputMode="numeric"
                          value={fproCountInput}
                          onChange={(e) => setFproCountInput(e.target.value)}
                          placeholder="0"
                          className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#233A2B]/22 text-base font-mono-tabular font-bold text-[#233A2B] focus:outline-none focus:border-[#FF3B1A]"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="comser-value-input"
                          className="block text-xs font-semibold text-[#233A2B]/85 mb-1.5"
                        >
                          Value Comser (Rp)
                        </label>
                        <div className="relative">
                          <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-mono-tabular font-semibold text-[#233A2B]/60">
                            Rp
                          </span>
                          <input
                            id="comser-value-input"
                            type="text"
                            inputMode="numeric"
                            value={comserValueInput}
                            onChange={(e) => {
                              const raw = e.target.value.replace(/[^\d]/g, '');
                              setComserValueInput(raw ? Number(raw).toLocaleString('id-ID') : '');
                            }}
                            placeholder="0"
                            className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-white border border-[#233A2B]/22 text-base font-mono-tabular font-bold text-[#233A2B] focus:outline-none focus:border-[#FF3B1A]"
                          />
                        </div>
                      </div>
                    </div>

                    <Button3D
                      variant="emerald"
                      size="lg"
                      loading={busyAction === 'SUCCESS'}
                      onClick={() => handleComplete('SUCCESS')}
                      icon={<CheckCircle2 className="w-5 h-5" />}
                      className="w-full sm:w-auto"
                    >
                      SIMPAN TRANSAKSI BERHASIL
                    </Button3D>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div>
                      <label
                        htmlFor="pending-value-input"
                        className="block text-xs font-semibold text-[#233A2B]/85 mb-1.5"
                      >
                        Value Pending (Rp)
                      </label>
                      <div className="relative">
                        <span className="absolute left-4 top-1/2 -translate-y-1/2 text-sm font-mono-tabular font-semibold text-[#233A2B]/60">
                          Rp
                        </span>
                        <input
                          id="pending-value-input"
                          type="text"
                          inputMode="numeric"
                          value={pendingValueInput}
                          onChange={(e) => {
                            const raw = e.target.value.replace(/[^\d]/g, '');
                            setPendingValueInput(raw ? Number(raw).toLocaleString('id-ID') : '');
                          }}
                          placeholder="Estimasi nilai prospek, mis. 5.000.000"
                          className="w-full pl-11 pr-4 py-3 rounded-xl bg-white border border-[#233A2B]/22 text-lg font-mono-tabular font-bold text-[#233A2B] placeholder:text-[#233A2B]/35 placeholder:text-sm focus:outline-none focus:border-[#FF3B1A]"
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label
                        htmlFor="pending-reason-input"
                        className="block text-xs font-semibold text-[#233A2B]/85"
                      >
                        Reason / Alasan *
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {PENDING_REASON_CHIPS.map((chip) => (
                          <button
                            key={chip}
                            type="button"
                            onClick={() => setPendingReasonInput(chip)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border cursor-pointer transition-colors ${
                              pendingReasonInput === chip
                                ? 'bg-[#233A2B] text-[#EADBBF] border-[#233A2B]'
                                : 'bg-white/85 text-[#233A2B]/80 border-[#233A2B]/18 hover:border-[#FF3B1A]'
                            }`}
                          >
                            {chip}
                          </button>
                        ))}
                      </div>
                      <input
                        id="pending-reason-input"
                        type="text"
                        value={pendingReasonInput}
                        onChange={(e) => setPendingReasonInput(e.target.value)}
                        placeholder="Tuliskan alasan pending atau tidak jadi transaksi..."
                        className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#233A2B]/22 text-sm text-[#233A2B] placeholder:text-[#233A2B]/40 focus:outline-none focus:border-[#FF3B1A]"
                      />
                    </div>

                    <Button3D
                      variant="navy"
                      size="lg"
                      loading={busyAction === 'NO_TRANSACTION'}
                      onClick={() => handleComplete('NO_TRANSACTION')}
                      icon={<XCircle className="w-5 h-5" />}
                      className="w-full sm:w-auto"
                    >
                      {busyAction === 'NO_TRANSACTION'
                        ? 'Menyimpan Data...'
                        : 'SIMPAN PENDING / TIDAK TRANSAKSI'}
                    </Button3D>
                  </div>
                )}

                {busyAction && (
                  <div className="space-y-1.5 pt-1">
                    <div className="h-1.5 w-full rounded-full bg-[#233A2B]/12 overflow-hidden">
                      <div className="h-full w-3/4 rounded-full bg-[#FF3B1A] animate-pulse" />
                    </div>
                    <p className="text-[11px] font-semibold text-[#233A2B]/75">
                      Menyimpan data transaksi ke server &amp; Google Sheets...
                    </p>
                  </div>
                )}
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

          {/* Read-only GPS Attendance Verification Badge (enforced automatically at login) */}
          <div className="rounded-2xl glass-panel p-5 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#FF3B1A]">
                <MapPin className="w-4 h-4 shrink-0" />
                Absensi Lokasi GPS · {snapshot.settings.storeName}
              </div>
              <p className="text-xs text-[#233A2B]/75 leading-relaxed">
                Absensi diverifikasi otomatis saat login dalam radius{' '}
                <span className="font-mono-tabular font-bold text-[#233A2B]">
                  {checkInRadius} m ({(checkInRadius / 1000).toFixed(checkInRadius % 1000 === 0 ? 0 : 1)} km)
                </span>{' '}
                dari koordinat{' '}
                <span className="font-mono-tabular font-semibold text-[#233A2B]">
                  {storeLat.toFixed(4)}, {storeLng.toFixed(4)}
                </span>{' '}
                untuk menjaga keadilan antrian FIFO.
              </p>
            </div>
            <div
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 ${
                queueEntry
                  ? 'bg-[#233A2B] text-[#EADBBF]'
                  : 'bg-[#EADBBF] text-[#233A2B] border border-[#233A2B]/20'
              }`}
            >
              <ShieldCheck className="w-4 h-4 text-[#FF3B1A]" />
              <span>
                {queueEntry
                  ? `Terverifikasi · #${queueEntry.queueNumber}`
                  : 'Login ulang untuk absen'}
              </span>
            </div>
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
