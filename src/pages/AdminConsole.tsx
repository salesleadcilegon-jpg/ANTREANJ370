import { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  Code2,
  Copy,
  CornerDownRight,
  DatabaseBackup,
  Download,
  FileSpreadsheet,
  Link2,
  LocateFixed,
  Lock,
  LogOut,
  MapPin,
  MessageCircle,
  Play,
  Plus,
  RefreshCw,
  Save,
  Send,
  ShieldAlert,
  ShieldCheck,
  UploadCloud,
} from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import type {
  AuthSessionUser,
  PublicQueueSnapshot,
  SmtMasterRecord,
} from '../types/buddyQueue';
import {
  apiCancelBuddy,
  apiCloseDaily,
  apiCorrectTransaction,
  apiDownloadXlsxTemplate,
  apiFetchGasCode,
  apiGetSheetsInfo,
  apiLoginWithGoogleAdmin,
  apiMoveQueue,
  apiNewOperationalDay,
  apiPushSnapshotToSheet,
  apiRegisterSmtToQueue,
  apiResendNextReminder,
  apiStartBuddy,
  apiSyncAllFromSheet,
  apiSyncSmtFromSheet,
  apiTestGasSync,
  apiUpdateSettings,
  apiUpsertSmt,
} from '../services/apiClient';
import {
  getGoogleWorkspaceAccessToken,
  initGoogleWorkspaceAuth,
  signInWithGoogleWorkspace,
  signOutGoogleWorkspace,
} from '../services/googleWorkspaceAuth';
import {
  DEFAULT_CHECKIN_RADIUS_METERS,
  DEFAULT_STORE_LATITUDE,
  DEFAULT_STORE_LONGITUDE,
} from '../utils/geofence';
import { extractSpreadsheetId } from '../utils/photoUrl';
import { maskWhatsappNumber } from '../utils/whatsapp';
import { formatIdr } from '../utils/wibTime';
import { Button3D } from '../components/Button3D';

interface AdminConsoleProps {
  snapshot: PublicQueueSnapshot;
  authUser: AuthSessionUser;
  onSnapshotUpdate: (next: PublicQueueSnapshot) => void;
  onRequireLogin: () => void;
  onAuthenticated: (user: AuthSessionUser) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

function GoogleIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 48 48"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

const INPUT_CLASS =
  'px-3 py-2 rounded-xl bg-white border border-[#233A2B]/20 text-sm text-[#233A2B] placeholder:text-[#233A2B]/40 focus:outline-none focus:border-[#FF3B1A]';

export function AdminConsole({
  snapshot,
  authUser,
  onSnapshotUpdate,
  onRequireLogin,
  onAuthenticated,
  onNotify,
}: AdminConsoleProps) {
  const [closingTime, setClosingTime] = useState(snapshot.settings.closingTimeWib);
  const [slots, setSlots] = useState(snapshot.settings.slots);
  const [storeLat, setStoreLat] = useState(
    String(snapshot.settings.storeLatitude ?? DEFAULT_STORE_LATITUDE),
  );
  const [storeLng, setStoreLng] = useState(
    String(snapshot.settings.storeLongitude ?? DEFAULT_STORE_LONGITUDE),
  );
  const [checkInRadius, setCheckInRadius] = useState(
    String(snapshot.settings.checkInRadiusMeters ?? DEFAULT_CHECKIN_RADIUS_METERS),
  );
  const [newSmtId, setNewSmtId] = useState('');
  const [newSmtName, setNewSmtName] = useState('');
  const [newSmtPhotoUrl, setNewSmtPhotoUrl] = useState('');
  const [newSmtSpecialty, setNewSmtSpecialty] = useState('');
  const [newSmtWhatsapp, setNewSmtWhatsapp] = useState('');
  const [newSmtRole, setNewSmtRole] = useState<SmtMasterRecord['role']>('SMT');
  const [newSmtPin, setNewSmtPin] = useState('');
  const [corrTxId, setCorrTxId] = useState('');
  const [corrAmount, setCorrAmount] = useState('');
  const [corrReason, setCorrReason] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [gasUrl, setGasUrl] = useState('');
  const [gasSecret, setGasSecret] = useState('');
  const [gasCopied, setGasCopied] = useState(false);
  const [lastGasSync, setLastGasSync] = useState<string | null>(null);
  const [sheetUrl, setSheetUrl] = useState(
    'https://docs.google.com/spreadsheets/d/1xBeKFihVIBn1n1dhrirKCg_Kn0cyCnpc8LbupFUy46E/edit',
  );
  const [lastSheetSyncInfo, setLastSheetSyncInfo] = useState<string | null>(null);
  const [googleUser, setGoogleUser] = useState<FirebaseUser | null>(null);
  const [googleToken, setGoogleToken] = useState<string | null>(() => getGoogleWorkspaceAccessToken());
  const [confirmPushOpen, setConfirmPushOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = initGoogleWorkspaceAuth(
      (user, token) => {
        setGoogleUser(user);
        setGoogleToken(token);
      },
      () => {
        setGoogleUser(null);
        setGoogleToken(null);
      },
    );
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (authUser.role !== 'ADMIN') return;
    apiGetSheetsInfo()
      .then((info) => {
        if (info.spreadsheetUrl) setSheetUrl(info.spreadsheetUrl);
      })
      .catch(() => {});
  }, [authUser.role]);

  const handleDirectGoogleAdminLogin = async () => {
    setBusy('GOOGLE_ADMIN_LOGIN');
    try {
      let token = googleToken ?? getGoogleWorkspaceAccessToken();
      if (!token) {
        const result = await signInWithGoogleWorkspace();
        setGoogleUser(result.user);
        setGoogleToken(result.accessToken);
        token = result.accessToken;
      }
      const res = await apiLoginWithGoogleAdmin(token);
      onAuthenticated(res.user);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Login Google Admin gagal.';
      if (/unauthorized-domain/i.test(msg)) {
        onNotify(
          'error',
          'Domain belum terdaftar di Firebase Authorized Domains. Tambahkan domain Vercel/app Anda di Firebase Console.',
        );
      } else {
        onNotify('error', msg);
      }
    } finally {
      setBusy(null);
    }
  };

  if (authUser.role !== 'ADMIN') {
    return (
      <div className="max-w-xl mx-auto px-6 py-16 text-center">
        <div className="rounded-3xl glass-panel p-8 space-y-5">
          <div className="w-14 h-14 rounded-2xl bg-[#FF3B1A]/12 border border-[#FF3B1A]/35 flex items-center justify-center mx-auto">
            <Lock className="w-7 h-7 text-[#FF3B1A]" />
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-bold text-[#233A2B]">Akses Khusus Administrator</h1>
            <p className="text-sm text-[#233A2B]/75 leading-relaxed">
              Masuk dengan Passcode Administrator (aktif penuh tanpa Firebase). Tombol Google Sign-In opsional hanya dibutuhkan jika Anda ingin menulis langsung ke Google Sheets API dari browser.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
            <Button3D
              variant="emerald"
              onClick={onRequireLogin}
              icon={<ShieldCheck className="w-4 h-4" />}
              className="w-full sm:w-auto"
            >
              Masuk Admin via Passcode
            </Button3D>
            <button
              type="button"
              disabled={busy === 'GOOGLE_ADMIN_LOGIN'}
              onClick={() => void handleDirectGoogleAdminLogin()}
              className="gsi-material-button inline-flex items-center justify-center gap-2.5 px-5 py-2.5 rounded-xl bg-white text-[#1f1f1f] border border-[#747775]/40 text-sm font-semibold shadow-sm hover:bg-[#f7f8f8] disabled:opacity-60 cursor-pointer w-full sm:w-auto whitespace-nowrap"
            >
              <GoogleIcon />
              <span>
                {busy === 'GOOGLE_ADMIN_LOGIN' ? 'Memverifikasi...' : 'Sign in with Google (Opsional)'}
              </span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleSaveSettings = async () => {
    const parsedLat = Number(storeLat);
    const parsedLng = Number(storeLng);
    const parsedRadius = Number(checkInRadius);
    if (!Number.isFinite(parsedLat) || !Number.isFinite(parsedLng)) {
      onNotify('error', 'Koordinat Latitude dan Longitude toko harus berupa angka valid.');
      return;
    }
    setBusy('SETTINGS');
    try {
      const next = await apiUpdateSettings({
        closingTimeWib: closingTime,
        slots,
        storeLatitude: parsedLat,
        storeLongitude: parsedLng,
        checkInRadiusMeters: Number.isFinite(parsedRadius) ? parsedRadius : DEFAULT_CHECKIN_RADIUS_METERS,
      });
      onSnapshotUpdate(next);
      setStoreLat(String(next.settings.storeLatitude));
      setStoreLng(String(next.settings.storeLongitude));
      setCheckInRadius(String(next.settings.checkInRadiusMeters));
      onNotify('success', 'Pengaturan sistem, slot standby & geofence GPS berhasil disimpan.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.');
    } finally {
      setBusy(null);
    }
  };

  const handleUseCurrentGps = () => {
    if (!('geolocation' in navigator)) {
      onNotify('error', 'Browser ini tidak mendukung Geolocation.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setStoreLat(pos.coords.latitude.toFixed(6));
        setStoreLng(pos.coords.longitude.toFixed(6));
        onNotify('success', 'Koordinat lokasi saat ini berhasil diisi. Klik SAVE untuk menyimpan.');
      },
      () => onNotify('error', 'Gagal membaca lokasi perangkat. Pastikan izin GPS aktif.'),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const handleCloseDaily = async () => {
    setBusy('CLOSE');
    try {
      const next = await apiCloseDaily();
      onSnapshotUpdate(next);
      onNotify('success', `Proses closing dieksekusi. Status sistem: ${next.settings.systemStatus}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal menutup operasional harian.');
    } finally {
      setBusy(null);
    }
  };

  const handleNewDay = async () => {
    setBusy('NEWDAY');
    try {
      const next = await apiNewOperationalDay();
      onSnapshotUpdate(next);
      onNotify('success', `Hari operasional baru (${next.settings.operationalDate}) dimulai dengan rotasi L1-A.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal memulai hari baru.');
    } finally {
      setBusy(null);
    }
  };

  const handleAddSmt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSmtId.trim() || !newSmtName.trim()) {
      onNotify('error', 'Employee ID dan Nama SMT wajib diisi.');
      return;
    }
    setBusy('ADDSMT');
    try {
      const existing = snapshot.smtMaster.find(
        (m) => m.employeeId === newSmtId.trim().toUpperCase(),
      );
      const next = await apiUpsertSmt(
        {
          employeeId: newSmtId.trim().toUpperCase(),
          smtName: newSmtName.trim(),
          photoUrl: newSmtPhotoUrl.trim() || existing?.photoUrl || '',
          activeStatus: 'ACTIVE',
          role: newSmtRole,
          specialty: newSmtSpecialty.trim() || existing?.specialty || 'Sales Marketing Team',
          whatsappNumber: newSmtWhatsapp.trim() || existing?.whatsappNumber || '',
        },
        newSmtPin.trim() || undefined,
      );
      onSnapshotUpdate(next);
      setNewSmtId('');
      setNewSmtName('');
      setNewSmtPhotoUrl('');
      setNewSmtSpecialty('');
      setNewSmtWhatsapp('');
      setNewSmtPin('');
      onNotify('success', 'Data SMT_MASTER (kolom A–G) berhasil disimpan.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal menyimpan SMT.');
    } finally {
      setBusy(null);
    }
  };

  const handleAdminOverrideBuddy = async (employeeId: string, smtName: string) => {
    setBusy(`OVR-${employeeId}`);
    try {
      const next = await apiStartBuddy(employeeId, undefined, true);
      onSnapshotUpdate(next);
      onNotify(
        'success',
        `Admin memulai sesi Buddy untuk ${smtName}. Reminder WhatsApp otomatis diproses untuk urutan berikutnya.`,
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal memulai sesi Buddy.');
    } finally {
      setBusy(null);
    }
  };

  const handleResendReminder = async (employeeId?: string, smtName?: string) => {
    setBusy(employeeId ? `WA-${employeeId}` : 'WA_RESEND');
    try {
      const res = await apiResendNextReminder(employeeId);
      onSnapshotUpdate(res.snapshot);
      const targetLabel = smtName ?? res.reminder?.recipientName ?? 'antrian #1';
      onNotify(
        'success',
        res.reminder?.status === 'SENT'
          ? `Reminder WhatsApp ke ${targetLabel} terkirim.`
          : `Pesan WhatsApp ke ${targetLabel} siap — klik "Buka wa.me" pada riwayat pengingat di bawah.`,
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal mengirim reminder WA.');
    } finally {
      setBusy(null);
    }
  };

  const handleCorrectTx = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(corrAmount.replace(/[^\d]/g, ''));
    if (!corrTxId || !Number.isFinite(numeric) || numeric <= 0) {
      onNotify('error', 'Pilih transaksi dan masukkan nominal koreksi yang valid.');
      return;
    }
    setBusy('CORR');
    try {
      const next = await apiCorrectTransaction(corrTxId, numeric, corrReason.trim());
      onSnapshotUpdate(next);
      setCorrAmount('');
      setCorrReason('');
      onNotify('success', 'Koreksi transaksi disimpan ke TRANSACTIONS & AUDIT_LOG.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal mengoreksi transaksi.');
    } finally {
      setBusy(null);
    }
  };

  const handleCancelActiveSession = async (sessionId: string) => {
    setBusy(`CANCEL-${sessionId}`);
    try {
      const next = await apiCancelBuddy(sessionId, cancelReason.trim() || 'Dibatalkan Admin');
      onSnapshotUpdate(next);
      setCancelReason('');
      onNotify('success', 'Sesi aktif dibatalkan dengan otorisasi Admin.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal membatalkan sesi.');
    } finally {
      setBusy(null);
    }
  };

  const handleDownloadXlsx = async () => {
    setBusy('XLSX');
    try {
      await apiDownloadXlsxTemplate();
      onNotify('success', 'File BUDDY_QUEUE_Informa_Cilegon.xlsx berhasil diunduh.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal mengunduh file .xlsx.');
    } finally {
      setBusy(null);
    }
  };

  const handleDownloadGasCode = async () => {
    setBusy('GAS_DL');
    try {
      const code = await apiFetchGasCode();
      const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'Code.gs';
      a.click();
      URL.revokeObjectURL(url);
      onNotify('success', 'File Code.gs berhasil diunduh.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal mengunduh Code.gs.');
    } finally {
      setBusy(null);
    }
  };

  const handleCopyGasCode = async () => {
    setBusy('GAS_COPY');
    try {
      const code = await apiFetchGasCode();
      await navigator.clipboard.writeText(code);
      setGasCopied(true);
      setTimeout(() => setGasCopied(false), 2500);
      onNotify('success', 'Seluruh script Code.gs disalin ke clipboard.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal menyalin Code.gs.');
    } finally {
      setBusy(null);
    }
  };

  const handleTestGasSync = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gasUrl.trim()) {
      onNotify('error', 'Masukkan URL Web App Google Apps Script terlebih dahulu.');
      return;
    }
    setBusy('GAS_SYNC');
    try {
      const res = await apiTestGasSync(gasUrl.trim(), gasSecret.trim() || undefined);
      setLastGasSync(res.syncedAt ?? new Date().toLocaleTimeString('id-ID'));
      onNotify('success', 'Koneksi GAS terverifikasi dan snapshot berhasil disinkronkan ke Google Sheets!');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal menghubungi endpoint GAS.');
    } finally {
      setBusy(null);
    }
  };

  const handleGoogleSignIn = async () => {
    setBusy('GOOGLE_AUTH');
    try {
      const result = await signInWithGoogleWorkspace();
      setGoogleUser(result.user);
      setGoogleToken(result.accessToken);
      onNotify(
        'success',
        `Terhubung ke Google Sheets & Drive sebagai ${result.user.email ?? result.user.displayName ?? 'Akun Google'}.`,
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? `Login Google dibatalkan atau gagal: ${err.message}`
          : 'Login Google gagal. Pastikan pop-up diizinkan.',
      );
    } finally {
      setBusy(null);
    }
  };

  const handleGoogleSignOut = async () => {
    setBusy('GOOGLE_OUT');
    try {
      await signOutGoogleWorkspace();
      setGoogleUser(null);
      setGoogleToken(null);
      onNotify('success', 'Koneksi akun Google Sheets & Drive diputuskan.');
    } finally {
      setBusy(null);
    }
  };

  const handleSyncAllFromSheet = async () => {
    setBusy('SHEET_PULL_ALL');
    try {
      const res = await apiSyncAllFromSheet(
        sheetUrl.trim() || undefined,
        googleToken ?? getGoogleWorkspaceAccessToken() ?? undefined,
      );
      onSnapshotUpdate(res.snapshot);
      setLastSheetSyncInfo(
        `Semua 7 tab dimuat via ${res.source}: ${res.sessions} sesi · ${res.transactions} transaksi`,
      );
      onNotify(
        'success',
        `Semua 7 tab berhasil dimuat dari Google Sheets (${res.sessions} sesi, ${res.transactions} transaksi).`,
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal memuat semua 7 tab dari Google Sheets.');
    } finally {
      setBusy(null);
    }
  };

  const handleSyncSmtFromSheet = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('SHEET_PULL');
    try {
      const res = await apiSyncSmtFromSheet(
        sheetUrl.trim() || undefined,
        googleToken ?? getGoogleWorkspaceAccessToken() ?? undefined,
      );
      onSnapshotUpdate(res.snapshot);
      setLastSheetSyncInfo(`${res.count} SMT berhasil ditarik (${res.source})`);
      onNotify(
        'success',
        `Berhasil menarik ${res.count} profil SMT_MASTER (kolom A–F) dari Google Sheets via ${res.source}!`,
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal menarik data SMT_MASTER.');
    } finally {
      setBusy(null);
    }
  };

  const handleConfirmedPushSnapshot = async () => {
    const activeToken = googleToken ?? getGoogleWorkspaceAccessToken();
    if (!activeToken) {
      setConfirmPushOpen(false);
      onNotify('error', 'Silakan Sign in with Google terlebih dahulu.');
      return;
    }
    setBusy('SHEET_PUSH');
    try {
      const res = await apiPushSnapshotToSheet(sheetUrl.trim(), activeToken);
      setConfirmPushOpen(false);
      setLastSheetSyncInfo(
        `${res.updatedTabs.length} tab berhasil diperbarui (${res.syncedAt.slice(11, 19)} WIB)`,
      );
      onNotify(
        'success',
        `Snapshot 7 tab berhasil dikirim ke Google Sheets (${res.spreadsheetId}).`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mengirim snapshot ke Google Sheets.';
      if (/401|expired|invalid|sign in/i.test(msg)) {
        setGoogleToken(null);
      }
      onNotify('error', msg);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#233A2B]/15">
        <div>
          <p className="text-xs font-bold text-[#FF3B1A] uppercase tracking-wider">
            Konsol Administrator · Backend Mode: {snapshot.persistenceMode}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#233A2B] tracking-tight">
            Manajemen Antrian, SMT &amp; Closing {snapshot.settings.closingTimeWib} WIB
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <a
            href="/Panduan-Penggunaan-BUDDY-QUEUE.pdf"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F6EEE0] border border-[#233A2B]/20 hover:border-[#FF3B1A] text-xs font-bold text-[#233A2B] transition-colors whitespace-nowrap"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#FF3B1A]" />
            Panduan PDF
          </a>
          <Button3D
            variant="crimson"
            size="sm"
            loading={busy === 'CLOSE'}
            onClick={handleCloseDaily}
          >
            CLOSE DAILY REPORT
          </Button3D>
          <Button3D
            variant="navy"
            size="sm"
            loading={busy === 'NEWDAY'}
            onClick={handleNewDay}
            icon={<RefreshCw className="w-4 h-4" />}
          >
            Mulai Hari Operasional Baru
          </Button3D>
        </div>
      </div>

      {/* Active Sessions Admin Override */}
      {snapshot.activeSessions.length > 0 && (
        <div className="rounded-2xl glass-panel p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-[#233A2B] uppercase tracking-wide">
              Sesi Buddy Aktif Saat Ini ({snapshot.activeSessions.length} / 3 Slot)
            </h2>
            <input
              type="text"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Alasan pembatalan supervisor (opsional)"
              aria-label="Alasan pembatalan supervisor"
              className={`${INPUT_CLASS} text-xs w-full sm:w-72`}
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {snapshot.activeSessions.map((sess) => (
              <div
                key={sess.sessionId}
                className="rounded-xl bg-[#FFE4DE] border border-[#FF3B1A]/45 p-3.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-xs font-mono-tabular text-[#B8250D] font-bold">
                    {sess.standbySlot} · {sess.employeeId}
                  </div>
                  <div className="text-sm font-bold text-[#233A2B] truncate">{sess.smtName}</div>
                  <div className="text-[11px] text-[#233A2B]/70">{sess.entrance}</div>
                </div>
                <Button3D
                  variant="crimson"
                  size="sm"
                  loading={busy === `CANCEL-${sess.sessionId}`}
                  onClick={() => handleCancelActiveSession(sess.sessionId)}
                  icon={<ShieldAlert className="w-3.5 h-3.5" />}
                >
                  Batalkan
                </Button3D>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Queue Reorder & Register */}
        <div className="lg:col-span-6 rounded-2xl glass-panel p-5 space-y-4">
          <h2 className="text-sm font-bold text-[#233A2B] uppercase tracking-wide">
            Pengaturan Urutan Antrian FIFO ({snapshot.waitingQueue.length})
          </h2>
          <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
            {snapshot.waitingQueue.length === 0 ? (
              <div className="rounded-xl bg-white/70 border border-dashed border-[#233A2B]/20 px-4 py-6 text-center text-xs text-[#233A2B]/70">
                Belum ada SMT yang login &amp; absen GPS hari ini.
              </div>
            ) : (
              snapshot.waitingQueue.map((q, idx) => (
                <div
                  key={q.queueId}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/85 border border-[#233A2B]/14"
                >
                  <div className="text-sm font-medium text-[#233A2B] truncate min-w-0">
                    <span className="font-mono-tabular text-[#FF3B1A] font-bold mr-2">
                      #{idx + 1}
                    </span>
                    {q.smtName}{' '}
                    <span className="text-xs font-mono-tabular text-[#233A2B]/55">
                      ({q.employeeId})
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={busy === `WA-${q.employeeId}`}
                      onClick={() => void handleResendReminder(q.employeeId, q.smtName)}
                      className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[#233A2B] hover:bg-[#2E4B38] text-[#EADBBF] text-[11px] font-bold disabled:opacity-45 cursor-pointer whitespace-nowrap"
                      title="Kirim reminder antrian ke WhatsApp SMT ini"
                      aria-label={`Kirim reminder WA ke ${q.smtName}`}
                    >
                      <MessageCircle className="w-3 h-3" />
                      <span>WA</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy === `OVR-${q.employeeId}`}
                      onClick={() => void handleAdminOverrideBuddy(q.employeeId, q.smtName)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1E7E4E] hover:bg-[#196B42] text-white text-[11px] font-bold disabled:opacity-45 cursor-pointer whitespace-nowrap mr-1"
                      title="Otorisasi Admin: mulai Buddy atas nama SMT ini"
                    >
                      <Play className="w-3 h-3" />
                      <span>Mulai Buddy</span>
                    </button>
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={async () => {
                        const next = await apiMoveQueue(q.employeeId, 'UP');
                        onSnapshotUpdate(next);
                      }}
                      className="p-1.5 rounded-lg bg-[#EADBBF] hover:bg-[#DFCEA9] disabled:opacity-30 cursor-pointer"
                      aria-label={`Naikkan ${q.smtName}`}
                    >
                      <ArrowUp className="w-3.5 h-3.5 text-[#233A2B]" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === snapshot.waitingQueue.length - 1}
                      onClick={async () => {
                        const next = await apiMoveQueue(q.employeeId, 'DOWN');
                        onSnapshotUpdate(next);
                      }}
                      className="p-1.5 rounded-lg bg-[#EADBBF] hover:bg-[#DFCEA9] disabled:opacity-30 cursor-pointer"
                      aria-label={`Turunkan ${q.smtName}`}
                    >
                      <ArrowDown className="w-3.5 h-3.5 text-[#233A2B]" />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const next = await apiMoveQueue(q.employeeId, 'TAIL');
                        onSnapshotUpdate(next);
                      }}
                      className="p-1.5 rounded-lg bg-[#EADBBF] hover:bg-[#DFCEA9] cursor-pointer"
                      aria-label={`Pindahkan ${q.smtName} ke ekor`}
                      title="Pindah ke ekor antrian"
                    >
                      <CornerDownRight className="w-3.5 h-3.5 text-[#FF3B1A]" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="pt-3 border-t border-[#233A2B]/14">
            <div className="text-xs font-medium text-[#233A2B]/70 mb-2">Daftarkan SMT ke Antrian Hari Ini:</div>
            <div className="flex flex-wrap gap-2">
              {snapshot.smtMaster
                .filter(
                  (m) =>
                    m.activeStatus === 'ACTIVE' &&
                    !snapshot.waitingQueue.some((w) => w.employeeId === m.employeeId) &&
                    !snapshot.activeSessions.some((a) => a.employeeId === m.employeeId),
                )
                .map((m) => (
                  <button
                    key={m.employeeId}
                    type="button"
                    onClick={async () => {
                      try {
                        const next = await apiRegisterSmtToQueue(m.employeeId);
                        onSnapshotUpdate(next);
                        onNotify('success', `${m.smtName} ditambahkan ke ekor antrian.`);
                      } catch (err) {
                        onNotify('error', err instanceof Error ? err.message : 'Gagal mendaftarkan.');
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FF3B1A]/12 hover:bg-[#FF3B1A]/22 border border-[#FF3B1A]/30 text-[#233A2B] text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#FF3B1A]" />
                    {m.smtName}
                  </button>
                ))}
            </div>
          </div>
        </div>

        {/* Standby Positions & 22:10 WIB Closing Config */}
        <div className="lg:col-span-6 rounded-2xl glass-panel p-5 space-y-4">
          <h2 className="text-sm font-bold text-[#233A2B] uppercase tracking-wide">
            Konfigurasi Posisi Standby &amp; Closing (SYSTEM_SETTINGS)
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="closing-time-input" className="block text-xs font-medium text-[#233A2B]/75 mb-1">
                Jam Closing Harian (WIB)
              </label>
              <input
                id="closing-time-input"
                type="time"
                value={closingTime}
                onChange={(e) => setClosingTime(e.target.value)}
                className={`${INPUT_CLASS} w-full font-mono-tabular`}
              />
            </div>
            <div>
              <div className="text-xs font-medium text-[#233A2B]/75 mb-1">Pointer Rotasi Aktif</div>
              <div className="px-3 py-2 rounded-xl bg-[#EADBBF]/80 border border-[#233A2B]/15 text-sm font-mono-tabular font-bold text-[#FF3B1A]">
                next_dispatch_index = {snapshot.settings.nextDispatchIndex}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            {slots.map((slot, idx) => (
              <div
                key={slot.slotCode}
                className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-white/85 border border-[#233A2B]/14"
              >
                <div>
                  <div className="text-sm font-mono-tabular font-bold text-[#233A2B]">
                    {slot.slotCode} · {slot.entranceName}
                  </div>
                  <div className="text-xs text-[#233A2B]/65">{slot.shortLabel}</div>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#233A2B] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={slot.active}
                    onChange={(e) => {
                      const copy = [...slots];
                      copy[idx] = { ...slot, active: e.target.checked };
                      setSlots(copy);
                    }}
                    className="accent-[#FF3B1A] w-4 h-4"
                  />
                  Aktif
                </label>
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-[#233A2B]/14 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#FF3B1A]">
                <MapPin className="w-3.5 h-3.5" />
                Titik Koordinat Absensi GPS Toko
              </div>
              <button
                type="button"
                onClick={handleUseCurrentGps}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#233A2B] hover:text-[#FF3B1A] cursor-pointer"
              >
                <LocateFixed className="w-3.5 h-3.5" />
                Gunakan Lokasi Saat Ini
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="store-lat-input" className="block text-[11px] font-medium text-[#233A2B]/75 mb-1">
                  Latitude
                </label>
                <input
                  id="store-lat-input"
                  type="text"
                  value={storeLat}
                  onChange={(e) => setStoreLat(e.target.value)}
                  className={`${INPUT_CLASS} w-full font-mono-tabular text-xs`}
                />
              </div>
              <div>
                <label htmlFor="store-lng-input" className="block text-[11px] font-medium text-[#233A2B]/75 mb-1">
                  Longitude
                </label>
                <input
                  id="store-lng-input"
                  type="text"
                  value={storeLng}
                  onChange={(e) => setStoreLng(e.target.value)}
                  className={`${INPUT_CLASS} w-full font-mono-tabular text-xs`}
                />
              </div>
              <div>
                <label htmlFor="store-radius-input" className="block text-[11px] font-medium text-[#233A2B]/75 mb-1">
                  Radius (m · min 1000 / 1 km)
                </label>
                <input
                  id="store-radius-input"
                  type="number"
                  min={1000}
                  max={5000}
                  value={checkInRadius}
                  onChange={(e) => setCheckInRadius(e.target.value)}
                  className={`${INPUT_CLASS} w-full font-mono-tabular text-xs`}
                />
              </div>
            </div>
          </div>

          <Button3D
            variant="emerald"
            size="md"
            loading={busy === 'SETTINGS'}
            onClick={handleSaveSettings}
            icon={<Save className="w-4 h-4" />}
          >
            SAVE
          </Button3D>
        </div>

        {/* SMT Master Management */}
        <div className="lg:col-span-6 rounded-2xl glass-panel p-5 space-y-4">
          <h2 className="text-sm font-bold text-[#233A2B] uppercase tracking-wide">
            Tambah / Perbarui SMT Master (SMT_MASTER)
          </h2>
          <form onSubmit={handleAddSmt} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              placeholder="Employee ID (mis. SMT-109)"
              value={newSmtId}
              onChange={(e) => setNewSmtId(e.target.value)}
              className={INPUT_CLASS}
            />
            <input
              type="text"
              placeholder="Nama Lengkap SMT"
              value={newSmtName}
              onChange={(e) => setNewSmtName(e.target.value)}
              className={INPUT_CLASS}
            />
            <input
              type="text"
              placeholder="Spesialisasi (opsional)"
              value={newSmtSpecialty}
              onChange={(e) => setNewSmtSpecialty(e.target.value)}
              className={INPUT_CLASS}
            />
            <select
              value={newSmtRole}
              onChange={(e) => setNewSmtRole(e.target.value as SmtMasterRecord['role'])}
              className={INPUT_CLASS}
            >
              <option value="SMT">SMT</option>
              <option value="SENIOR_SMT">Senior SMT</option>
              <option value="LEAD_SMT">Lead SMT</option>
            </select>
            <input
              type="text"
              placeholder="No. WhatsApp Kolom G (mis. 62812...)"
              value={newSmtWhatsapp}
              onChange={(e) => setNewSmtWhatsapp(e.target.value)}
              className={`${INPUT_CLASS} font-mono-tabular`}
            />
            <input
              type="text"
              placeholder="URL Foto Profil Kolom C (opsional)"
              value={newSmtPhotoUrl}
              onChange={(e) => setNewSmtPhotoUrl(e.target.value)}
              className={INPUT_CLASS}
            />
            <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-[11px] text-[#233A2B]/65">
                Login SMT memakai GPS + Password (awal = Employee ID). No. WA Kolom G digunakan Admin untuk mengirim reminder antrian.
              </span>
              <Button3D type="submit" variant="emerald" size="sm" loading={busy === 'ADDSMT'}>
                Simpan SMT
              </Button3D>
            </div>
          </form>

          {/* Quick view of SMT WhatsApp numbers from column G */}
          <div className="pt-3 border-t border-[#233A2B]/12 max-h-40 overflow-y-auto space-y-1 pr-1">
            {snapshot.smtMaster.map((s) => (
              <div
                key={s.employeeId}
                className="flex items-center justify-between gap-2 text-[11px] py-1 border-b border-[#233A2B]/8 last:border-0"
              >
                <span className="font-semibold text-[#233A2B] truncate">
                  <span className="font-mono-tabular text-[#FF3B1A] mr-1.5">{s.employeeId}</span>
                  {s.smtName}
                </span>
                <span className="font-mono-tabular text-[#233A2B]/75 shrink-0">
                  {s.whatsappNumber ? maskWhatsappNumber(s.whatsappNumber) : 'WA kosong'}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Manual Transaction Correction */}
        <div className="lg:col-span-6 rounded-2xl glass-panel p-5 space-y-4">
          <h2 className="text-sm font-bold text-[#233A2B] uppercase tracking-wide">
            Koreksi Transaksi Manual (Audit Logged)
          </h2>
          <form onSubmit={handleCorrectTx} className="space-y-3">
            <select
              value={corrTxId}
              onChange={(e) => setCorrTxId(e.target.value)}
              className={`${INPUT_CLASS} w-full`}
            >
              <option value="">Pilih Transaksi untuk Dikoreksi...</option>
              {snapshot.allTransactions.map((t) => (
                <option key={t.transactionId} value={t.transactionId}>
                  {t.transactionId} — {t.smtName} ({formatIdr(t.transactionValue)})
                </option>
              ))}
            </select>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                inputMode="numeric"
                placeholder="Nominal Baru (Rp)"
                value={corrAmount}
                onChange={(e) => setCorrAmount(e.target.value)}
                className={`${INPUT_CLASS} font-mono-tabular`}
              />
              <input
                type="text"
                placeholder="Alasan Koreksi"
                value={corrReason}
                onChange={(e) => setCorrReason(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <Button3D type="submit" variant="navy" size="sm" loading={busy === 'CORR'}>
              Simpan Koreksi
            </Button3D>
          </form>
        </div>
      </div>

      {/* WhatsApp Reminder Account (REMINDER_AKUN) & Log */}
      <div className="rounded-2xl glass-panel p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#1E7E4E]">
              <MessageCircle className="w-4 h-4" />
              Pengingat Antrian WhatsApp · REMINDER_AKUN (A–B)
            </div>
            <div className="text-sm font-bold text-[#233A2B]">
              {snapshot.reminderAccount.storeName} ·{' '}
              <span className="font-mono-tabular">{snapshot.reminderAccount.whatsappNumber || 'Belum diisi'}</span>
            </div>
            <p className="text-[11px] text-[#233A2B]/70">
              Khusus Admin: klik tombol kirim untuk mengirim pengingat giliran ke WhatsApp SMT (Kolom G). Mode saat ini:{' '}
              <strong>
                {snapshot.waGatewayConfigured
                  ? 'Gateway WA Server + Tautan wa.me'
                  : 'Tautan WhatsApp Admin (wa.me)'}
              </strong>
            </p>
          </div>
          <Button3D
            variant="emerald"
            size="sm"
            loading={busy === 'WA_RESEND'}
            disabled={snapshot.waitingQueue.length === 0}
            onClick={() => void handleResendReminder()}
            icon={<Send className="w-3.5 h-3.5" />}
          >
            Kirim Reminder ke #1
          </Button3D>
        </div>

        <div className="max-h-52 overflow-y-auto divide-y divide-[#233A2B]/10 border-t border-[#233A2B]/12">
          {snapshot.reminderLogs.length === 0 ? (
            <p className="py-4 text-xs text-[#233A2B]/65 text-center">
              Belum ada antrean pesan reminder WhatsApp dari Admin hari ini.
            </p>
          ) : (
            snapshot.reminderLogs.slice(0, 12).map((log) => (
              <div key={log.reminderId} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <span className="font-mono-tabular font-bold text-[#FF3B1A] mr-2">
                    NEXT
                  </span>
                  <span className="font-semibold text-[#233A2B]">{log.recipientName}</span>
                  <span className="text-[#233A2B]/60 ml-1.5 font-mono-tabular">
                    ({maskWhatsappNumber(log.recipientWhatsapp)})
                  </span>
                  <div className="text-[11px] text-[#233A2B]/65 font-mono-tabular">
                    {log.createdAt.slice(11, 19)} WIB · {log.status} · {log.provider}
                  </div>
                </div>
                {log.waLink && (
                  <a
                    href={log.waLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1E7E4E]/12 hover:bg-[#1E7E4E]/22 text-[#1E7E4E] text-[11px] font-bold whitespace-nowrap"
                  >
                    <MessageCircle className="w-3 h-3" />
                    Buka wa.me
                  </a>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      {/* Google Spreadsheet (.xlsx) & Apps Script (Code.gs) Setup */}
      <div className="rounded-2xl glass-panel p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#FF3B1A]">
              <FileSpreadsheet className="w-4 h-4" />
              Google Spreadsheet (.xlsx) &amp; Apps Script (Code.gs)
            </div>
            <h2 className="text-base font-bold text-[#233A2B]">
              Sinkronisasi 7 Tab Live, Ekspor Template &amp; Web App GAS
            </h2>
            <p className="text-xs text-[#233A2B]/75 max-w-2xl">
              Unduh workbook <span className="font-mono-tabular font-semibold text-[#233A2B]">BUDDY_QUEUE_Informa_Cilegon.xlsx</span> (7 tab lengkap dengan data SMT &amp; transaksi berjalan) dan tempel <span className="font-mono-tabular font-semibold text-[#233A2B]">Code.gs</span> ke Extensions &rarr; Apps Script di Google Sheets Anda, lalu deploy sebagai Web App.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button3D
              variant="emerald"
              size="sm"
              loading={busy === 'XLSX'}
              onClick={handleDownloadXlsx}
              icon={<Download className="w-3.5 h-3.5" />}
            >
              Unduh Spreadsheet (.xlsx)
            </Button3D>
            <Button3D
              variant="navy"
              size="sm"
              loading={busy === 'GAS_DL'}
              onClick={handleDownloadGasCode}
              icon={<Code2 className="w-3.5 h-3.5" />}
            >
              Unduh Code.gs
            </Button3D>
            <Button3D
              variant="amber"
              size="sm"
              loading={busy === 'GAS_COPY'}
              onClick={handleCopyGasCode}
              icon={gasCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            >
              {gasCopied ? 'Tersalin!' : 'Salin Code.gs'}
            </Button3D>
          </div>
        </div>

        <div className="pt-3 border-t border-[#233A2B]/14 space-y-4">
          {/* Official-style Sign in with Google for direct Google Sheets & Drive API */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white/85 border border-[#233A2B]/16 px-4 py-3">
            <div className="space-y-0.5 min-w-0">
              <div className="text-xs font-bold text-[#233A2B]">
                {googleUser && googleToken
                  ? `Akun Google Terhubung: ${googleUser.email ?? googleUser.displayName}`
                  : 'Hubungkan Google Drive & Google Sheets'}
              </div>
              <p className="text-[11px] text-[#233A2B]/70">
                {googleUser && googleToken
                  ? 'Akses baca/tulis langsung aktif selama sesi ini (token disimpan aman di memori).'
                  : 'Masuk dengan akun Google agar Admin bisa membaca dan menulis langsung ke 7 tab Spreadsheet Anda.'}
              </p>
            </div>

            {googleUser && googleToken ? (
              <Button3D
                variant="ghost"
                size="sm"
                loading={busy === 'GOOGLE_OUT'}
                onClick={handleGoogleSignOut}
                icon={<LogOut className="w-3.5 h-3.5" />}
              >
                Putuskan Google
              </Button3D>
            ) : (
              <button
                type="button"
                disabled={busy === 'GOOGLE_AUTH'}
                onClick={handleGoogleSignIn}
                className="gsi-material-button inline-flex items-center gap-2.5 px-4 py-2 rounded-xl bg-white text-[#1f1f1f] border border-[#747775]/40 text-xs font-semibold shadow-sm hover:bg-[#f7f8f8] disabled:opacity-60 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <GoogleIcon />
                <span>{busy === 'GOOGLE_AUTH' ? 'Menghubungkan...' : 'Sign in with Google'}</span>
              </button>
            )}
          </div>

          <form onSubmit={handleSyncSmtFromSheet} className="space-y-2.5">
            <label htmlFor="google-sheet-url" className="block text-xs font-semibold text-[#233A2B]">
              Sinkronisasi Langsung dari Google Sheets (<span className="font-mono-tabular text-[#FF3B1A]">SMT_MASTER A–G, REMINDER_AKUN, SMT_SALES G–T</span>)
            </label>
            <input
              id="google-sheet-url"
              type="text"
              value={sheetUrl}
              onChange={(e) => setSheetUrl(e.target.value)}
              placeholder="URL atau ID Google Sheets"
              className={`${INPUT_CLASS} w-full text-xs font-mono-tabular`}
            />
            <div className="flex flex-wrap gap-2.5">
              <Button3D
                type="button"
                variant="navy"
                size="sm"
                loading={busy === 'SHEET_PULL_ALL'}
                onClick={() => void handleSyncAllFromSheet()}
                icon={<DatabaseBackup className="w-3.5 h-3.5" />}
              >
                Muat Semua Tab + SMT_SALES
              </Button3D>
              <Button3D
                type="submit"
                variant="amber"
                size="sm"
                loading={busy === 'SHEET_PULL'}
                icon={<RefreshCw className="w-3.5 h-3.5" />}
              >
                Tarik SMT_MASTER (A–G)
              </Button3D>
              <Button3D
                type="button"
                variant="emerald"
                size="sm"
                disabled={!googleToken}
                loading={busy === 'SHEET_PUSH'}
                onClick={() => setConfirmPushOpen(true)}
                icon={<UploadCloud className="w-3.5 h-3.5" />}
                title={
                  googleToken
                    ? 'Kirim seluruh snapshot 7 tab ke Google Sheets'
                    : 'Klik Sign in with Google terlebih dahulu'
                }
              >
                Kirim 7 Tab ke Sheets
              </Button3D>
            </div>
            {lastSheetSyncInfo && (
              <p className="text-xs font-mono-tabular font-semibold text-[#233A2B]">
                {lastSheetSyncInfo}
              </p>
            )}
            <p className="text-[11px] text-[#233A2B]/70">
              Struktur <span className="font-mono-tabular font-semibold text-[#233A2B]">SMT_MASTER</span> A–G: Employee_ID · SMT_Name · Photo_URL · Active_Status · Role · Specialty · WhatsApp_Number. Tab <span className="font-mono-tabular font-semibold text-[#233A2B]">REMINDER_AKUN</span> &amp; <span className="font-mono-tabular font-semibold text-[#233A2B]">SMT_SALES</span> bersifat baca-saja (tidak pernah ditimpa).
            </p>
          </form>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-3 border-t border-[#233A2B]/14">
          <form onSubmit={handleTestGasSync} className="lg:col-span-7 space-y-3">
            <label htmlFor="gas-webapp-url" className="block text-xs font-semibold text-[#233A2B]">
              Uji &amp; Sinkronkan Link Web App GAS Anda
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <input
                id="gas-webapp-url"
                type="url"
                placeholder="https://script.google.com/macros/s/.../exec"
                value={gasUrl}
                onChange={(e) => setGasUrl(e.target.value)}
                className={`${INPUT_CLASS} sm:col-span-8 text-xs font-mono-tabular`}
              />
              <input
                type="password"
                placeholder="Secret GAS (opsional)"
                value={gasSecret}
                onChange={(e) => setGasSecret(e.target.value)}
                className={`${INPUT_CLASS} sm:col-span-4 text-xs font-mono-tabular`}
              />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button3D
                type="submit"
                variant="emerald"
                size="sm"
                loading={busy === 'GAS_SYNC'}
                icon={<Link2 className="w-3.5 h-3.5" />}
              >
                Uji &amp; Sinkronisasi GAS
              </Button3D>
              {lastGasSync && (
                <span className="text-xs font-mono-tabular font-semibold text-[#233A2B]">
                  Sinkronisasi terakhir sukses: {lastGasSync}
                </span>
              )}
            </div>
          </form>

          <div className="lg:col-span-5 rounded-xl bg-[#EADBBF]/70 border border-[#233A2B]/15 p-3.5 text-xs text-[#233A2B]/85 space-y-1.5">
            <div className="font-bold text-[#233A2B]">Langkah Cepat Deploy Web App GAS:</div>
            <ol className="list-decimal list-inside space-y-1">
              <li>Buka Google Drive &rarr; Upload <span className="font-semibold">.xlsx</span> lalu buka dengan Google Sheets.</li>
              <li>Menu <span className="font-semibold">Extensions &rarr; Apps Script</span>, tempel <span className="font-semibold">Code.gs</span> lalu jalankan <span className="font-mono-tabular font-bold text-[#FF3B1A]">setupSpreadsheet</span>.</li>
              <li>Klik <span className="font-semibold">Deploy &rarr; New deployment &rarr; Web app</span> (Execute as: <em>Me</em>, Access: <em>Anyone</em>).</li>
              <li>Tempel URL <span className="font-mono-tabular font-semibold">/exec</span> ke form sebelah kiri untuk verifikasi sinkronisasi.</li>
            </ol>
          </div>
        </div>
      </div>

      {/* Audit Log */}
      <div className="rounded-2xl glass-panel overflow-hidden">
        <div className="px-5 py-4 border-b border-[#233A2B]/14 flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#233A2B] uppercase tracking-wide">
            Audit Log Sistem (AUDIT_LOG)
          </h2>
          <span className="text-xs font-mono-tabular text-[#233A2B]/65">
            {snapshot.auditLog.length} entri terbaru
          </span>
        </div>
        <div className="overflow-x-auto max-h-80 overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#233A2B]/14 text-[#233A2B]/75 bg-[#EADBBF]/75">
                <th className="py-2.5 px-4">Waktu (WIB)</th>
                <th className="py-2.5 px-4">User</th>
                <th className="py-2.5 px-4">Aksi</th>
                <th className="py-2.5 px-4">Nilai Sebelum</th>
                <th className="py-2.5 px-4">Nilai Sesudah</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#233A2B]/10">
              {snapshot.auditLog.map((a) => (
                <tr key={a.id} className="hover:bg-white/50">
                  <td className="py-2.5 px-4 font-mono-tabular text-[#233A2B]/65 whitespace-nowrap">
                    {a.timestamp}
                  </td>
                  <td className="py-2.5 px-4 font-semibold text-[#233A2B]">{a.user}</td>
                  <td className="py-2.5 px-4 font-mono-tabular font-semibold text-[#FF3B1A]">{a.action}</td>
                  <td className="py-2.5 px-4 text-[#233A2B]/65">{a.previousValue}</td>
                  <td className="py-2.5 px-4 text-[#233A2B]">{a.newValue}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Explicit Confirmation Dialog Before Overwriting User's Google Sheet */}
      {confirmPushOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#233A2B]/55 backdrop-blur-sm px-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-push-sheet-title"
        >
          <div className="w-full max-w-md rounded-3xl bg-[#F6EEE0] border border-[#233A2B]/20 p-6 shadow-2xl space-y-4 text-[#233A2B]">
            <h2 id="confirm-push-sheet-title" className="text-lg font-bold text-[#233A2B]">
              Konfirmasi Perbarui Google Sheets
            </h2>
            <p className="text-xs text-[#233A2B]/80 leading-relaxed">
              Tindakan ini akan <span className="text-[#FF3B1A] font-semibold">memperbarui &amp; menimpa isi 7 tab</span> pada Spreadsheet ID{' '}
              <span className="font-mono-tabular font-semibold text-[#233A2B]">
                {extractSpreadsheetId(sheetUrl) || '—'}
              </span>{' '}
              dengan data operasional terbaru dari BUDDY QUEUE:
            </p>
            <ul className="grid grid-cols-2 gap-1.5 text-[11px] font-mono-tabular text-[#233A2B] bg-[#EADBBF]/75 rounded-xl p-3 border border-[#233A2B]/15">
              <li>• SMT_MASTER (A–G)</li>
              <li>• DAILY_QUEUE</li>
              <li>• BUDDY_SESSIONS</li>
              <li>• TRANSACTIONS</li>
              <li>• DAILY_REPORT</li>
              <li>• SYSTEM_SETTINGS</li>
              <li>• AUDIT_LOG</li>
            </ul>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <Button3D
                variant="ghost"
                size="sm"
                onClick={() => setConfirmPushOpen(false)}
                disabled={busy === 'SHEET_PUSH'}
              >
                Batal
              </Button3D>
              <Button3D
                variant="crimson"
                size="sm"
                loading={busy === 'SHEET_PUSH'}
                onClick={handleConfirmedPushSnapshot}
                icon={<UploadCloud className="w-3.5 h-3.5" />}
              >
                Konfirmasi Kirim
              </Button3D>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
