import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Code2,
  Copy,
  CornerDownRight,
  Download,
  FileSpreadsheet,
  Link2,
  Lock,
  Plus,
  RefreshCw,
  Save,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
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
  apiMoveQueue,
  apiNewOperationalDay,
  apiRegisterSmtToQueue,
  apiTestGasSync,
  apiUpdateSettings,
  apiUpsertSmt,
} from '../services/apiClient';
import { formatIdr } from '../utils/wibTime';
import { Button3D } from '../components/Button3D';

interface AdminConsoleProps {
  snapshot: PublicQueueSnapshot;
  authUser: AuthSessionUser;
  onSnapshotUpdate: (next: PublicQueueSnapshot) => void;
  onRequireLogin: () => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export function AdminConsole({
  snapshot,
  authUser,
  onSnapshotUpdate,
  onRequireLogin,
  onNotify,
}: AdminConsoleProps) {
  const [closingTime, setClosingTime] = useState(snapshot.settings.closingTimeWib);
  const [slots, setSlots] = useState(snapshot.settings.slots);
  const [newSmtId, setNewSmtId] = useState('');
  const [newSmtName, setNewSmtName] = useState('');
  const [newSmtPhotoUrl, setNewSmtPhotoUrl] = useState('');
  const [newSmtSpecialty, setNewSmtSpecialty] = useState('');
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
  const [busy, setBusy] = useState<string | null>(null);

  if (authUser.role !== 'ADMIN') {
    return (
      <div className="max-w-xl mx-auto px-6 py-16 text-center">
        <div className="rounded-3xl glass-panel p-8 space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-[#FF3B1A]/15 border border-[#FF3B1A]/40 flex items-center justify-center mx-auto">
            <Lock className="w-7 h-7 text-[#FF3B1A]" />
          </div>
          <h1 className="text-2xl font-bold text-[#EADBBF]">Akses Khusus Administrator</h1>
          <p className="text-sm text-[#EADBBF]/75">
            Pengelolaan data master SMT, pengaturan slot standby, pembatalan sesi, koreksi transaksi, dan closing harian memerlukan autentikasi peran ADMIN.
          </p>
          <Button3D variant="emerald" onClick={onRequireLogin} icon={<ShieldCheck className="w-4 h-4" />}>
            Masuk sebagai Admin
          </Button3D>
        </div>
      </div>
    );
  }

  const handleSaveSettings = async () => {
    setBusy('SETTINGS');
    try {
      const next = await apiUpdateSettings({ closingTimeWib: closingTime, slots });
      onSnapshotUpdate(next);
      onNotify('success', 'Pengaturan sistem & slot standby berhasil disimpan.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.');
    } finally {
      setBusy(null);
    }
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
        },
        newSmtPin.trim() || undefined,
      );
      onSnapshotUpdate(next);
      setNewSmtId('');
      setNewSmtName('');
      setNewSmtPhotoUrl('');
      setNewSmtSpecialty('');
      setNewSmtPin('');
      onNotify('success', 'Data SMT_MASTER berhasil disimpan.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal menyimpan SMT.');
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

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#EADBBF]/15">
        <div>
          <p className="text-xs font-semibold text-[#FF3B1A] uppercase tracking-wider">
            Konsol Administrator · Backend Mode: {snapshot.persistenceMode}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#EADBBF] tracking-tight">
            Manajemen Antrian, SMT & Closing {snapshot.settings.closingTimeWib} WIB
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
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
            <h2 className="text-sm font-bold text-[#EADBBF] uppercase tracking-wide">
              Sesi Buddy Aktif Saat Ini ({snapshot.activeSessions.length} / 3 Slot)
            </h2>
            <input
              type="text"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Alasan pembatalan supervisor (opsional)"
              aria-label="Alasan pembatalan supervisor"
              className="px-3 py-1.5 rounded-xl bg-[#16261B] border border-[#EADBBF]/15 text-xs text-[#EADBBF] placeholder:text-[#EADBBF]/40 w-full sm:w-72"
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {snapshot.activeSessions.map((sess) => (
              <div
                key={sess.sessionId}
                className="rounded-xl bg-[#16261B] border border-[#FF3B1A]/40 p-3.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-xs font-mono-tabular text-[#FF3B1A] font-bold">
                    {sess.standbySlot} · {sess.employeeId}
                  </div>
                  <div className="text-sm font-bold text-[#EADBBF] truncate">{sess.smtName}</div>
                  <div className="text-[11px] text-[#EADBBF]/65">{sess.entrance}</div>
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
          <h2 className="text-sm font-bold text-[#EADBBF] uppercase tracking-wide">
            Pengaturan Urutan Antrian FIFO ({snapshot.waitingQueue.length})
          </h2>
          <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
            {snapshot.waitingQueue.map((q, idx) => (
              <div
                key={q.queueId}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#16261B] border border-[#EADBBF]/12"
              >
                <div className="text-sm text-[#EADBBF] truncate">
                  <span className="font-mono-tabular text-[#FF3B1A] font-bold mr-2">
                    #{idx + 1}
                  </span>
                  {q.smtName}{' '}
                  <span className="text-xs font-mono-tabular text-[#EADBBF]/60">
                    ({q.employeeId})
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={async () => {
                      const next = await apiMoveQueue(q.employeeId, 'UP');
                      onSnapshotUpdate(next);
                    }}
                    className="p-1.5 rounded-lg bg-[#233A2B] hover:bg-[#2E4B38] disabled:opacity-30 cursor-pointer"
                    aria-label={`Naikkan ${q.smtName}`}
                  >
                    <ArrowUp className="w-3.5 h-3.5 text-[#EADBBF]" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === snapshot.waitingQueue.length - 1}
                    onClick={async () => {
                      const next = await apiMoveQueue(q.employeeId, 'DOWN');
                      onSnapshotUpdate(next);
                    }}
                    className="p-1.5 rounded-lg bg-[#233A2B] hover:bg-[#2E4B38] disabled:opacity-30 cursor-pointer"
                    aria-label={`Turunkan ${q.smtName}`}
                  >
                    <ArrowDown className="w-3.5 h-3.5 text-[#EADBBF]" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const next = await apiMoveQueue(q.employeeId, 'TAIL');
                      onSnapshotUpdate(next);
                    }}
                    className="p-1.5 rounded-lg bg-[#233A2B] hover:bg-[#2E4B38] cursor-pointer"
                    aria-label={`Pindahkan ${q.smtName} ke ekor`}
                    title="Pindah ke ekor antrian"
                  >
                    <CornerDownRight className="w-3.5 h-3.5 text-[#FF3B1A]" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-[#EADBBF]/12">
            <div className="text-xs text-[#EADBBF]/65 mb-2">Daftarkan SMT ke Antrian Hari Ini:</div>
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
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FF3B1A]/18 hover:bg-[#FF3B1A]/30 text-[#EADBBF] text-xs font-semibold cursor-pointer"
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
          <h2 className="text-sm font-bold text-[#EADBBF] uppercase tracking-wide">
            Konfigurasi Posisi Standby & Closing (SYSTEM_SETTINGS)
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="closing-time-input" className="block text-xs text-[#EADBBF]/65 mb-1">
                Jam Closing Harian (WIB)
              </label>
              <input
                id="closing-time-input"
                type="time"
                value={closingTime}
                onChange={(e) => setClosingTime(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#16261B] border border-[#EADBBF]/15 text-sm font-mono-tabular text-[#EADBBF]"
              />
            </div>
            <div>
              <div className="text-xs text-[#EADBBF]/65 mb-1">Pointer Rotasi Aktif</div>
              <div className="px-3 py-2 rounded-xl bg-[#16261B] border border-[#EADBBF]/15 text-sm font-mono-tabular text-[#FF3B1A]">
                next_dispatch_index = {snapshot.settings.nextDispatchIndex}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            {slots.map((slot, idx) => (
              <div
                key={slot.slotCode}
                className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#16261B] border border-[#EADBBF]/12"
              >
                <div>
                  <div className="text-sm font-mono-tabular font-bold text-[#EADBBF]">
                    {slot.slotCode} · {slot.entranceName}
                  </div>
                  <div className="text-xs text-[#EADBBF]/65">{slot.shortLabel}</div>
                </div>
                <label className="inline-flex items-center gap-2 text-xs text-[#EADBBF]/85 cursor-pointer">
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
          <h2 className="text-sm font-bold text-[#EADBBF] uppercase tracking-wide">
            Tambah / Perbarui SMT Master (SMT_MASTER)
          </h2>
          <form onSubmit={handleAddSmt} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              placeholder="Employee ID (mis. SMT-109)"
              value={newSmtId}
              onChange={(e) => setNewSmtId(e.target.value)}
              className="px-3 py-2 rounded-xl bg-[#16261B] border border-[#EADBBF]/15 text-sm text-[#EADBBF]"
            />
            <input
              type="text"
              placeholder="Nama Lengkap SMT"
              value={newSmtName}
              onChange={(e) => setNewSmtName(e.target.value)}
              className="px-3 py-2 rounded-xl bg-[#16261B] border border-[#EADBBF]/15 text-sm text-[#EADBBF]"
            />
            <input
              type="text"
              placeholder="Spesialisasi (opsional)"
              value={newSmtSpecialty}
              onChange={(e) => setNewSmtSpecialty(e.target.value)}
              className="px-3 py-2 rounded-xl bg-[#16261B] border border-[#EADBBF]/15 text-sm text-[#EADBBF]"
            />
            <select
              value={newSmtRole}
              onChange={(e) => setNewSmtRole(e.target.value as SmtMasterRecord['role'])}
              className="px-3 py-2 rounded-xl bg-[#16261B] border border-[#EADBBF]/15 text-sm text-[#EADBBF]"
            >
              <option value="SMT">SMT</option>
              <option value="SENIOR_SMT">Senior SMT</option>
              <option value="LEAD_SMT">Lead SMT</option>
            </select>
            <input
              type="text"
              placeholder="URL Foto Profil (opsional)"
              value={newSmtPhotoUrl}
              onChange={(e) => setNewSmtPhotoUrl(e.target.value)}
              className="px-3 py-2 rounded-xl bg-[#16261B] border border-[#EADBBF]/15 text-sm text-[#EADBBF] sm:col-span-2"
            />
            <input
              type="password"
              placeholder="Set / Reset PIN (min 4 digit)"
              value={newSmtPin}
              onChange={(e) => setNewSmtPin(e.target.value)}
              className="px-3 py-2 rounded-xl bg-[#16261B] border border-[#EADBBF]/15 text-sm text-[#EADBBF]"
            />
            <Button3D type="submit" variant="emerald" size="sm" loading={busy === 'ADDSMT'}>
              Simpan SMT
            </Button3D>
          </form>
        </div>

        {/* Manual Transaction Correction */}
        <div className="lg:col-span-6 rounded-2xl glass-panel p-5 space-y-4">
          <h2 className="text-sm font-bold text-[#EADBBF] uppercase tracking-wide">
            Koreksi Transaksi Manual (Audit Logged)
          </h2>
          <form onSubmit={handleCorrectTx} className="space-y-3">
            <select
              value={corrTxId}
              onChange={(e) => setCorrTxId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#16261B] border border-[#EADBBF]/15 text-sm text-[#EADBBF]"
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
                className="px-3 py-2 rounded-xl bg-[#16261B] border border-[#EADBBF]/15 text-sm font-mono-tabular text-[#EADBBF]"
              />
              <input
                type="text"
                placeholder="Alasan Koreksi"
                value={corrReason}
                onChange={(e) => setCorrReason(e.target.value)}
                className="px-3 py-2 rounded-xl bg-[#16261B] border border-[#EADBBF]/15 text-sm text-[#EADBBF]"
              />
            </div>
            <Button3D type="submit" variant="amber" size="sm" loading={busy === 'CORR'}>
              Simpan Koreksi
            </Button3D>
          </form>
        </div>
      </div>

      {/* Google Spreadsheet (.xlsx) & Apps Script (Code.gs) Setup */}
      <div className="rounded-2xl glass-panel p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#FF3B1A]">
              <FileSpreadsheet className="w-4 h-4" />
              Google Spreadsheet (.xlsx) &amp; Apps Script (Code.gs)
            </div>
            <h2 className="text-base font-bold text-[#EADBBF]">
              Ekspor Template 7-Sheet, Salin Code.gs &amp; Uji Link Web App GAS
            </h2>
            <p className="text-xs text-[#EADBBF]/70 max-w-2xl">
              Unduh workbook <span className="font-mono-tabular text-[#EADBBF]">BUDDY_QUEUE_Informa_Cilegon.xlsx</span> (7 tab lengkap dengan data SMT &amp; transaksi berjalan) dan tempel <span className="font-mono-tabular text-[#EADBBF]">Code.gs</span> ke Extensions &rarr; Apps Script di Google Sheets Anda, lalu deploy sebagai Web App.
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

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-2 border-t border-[#EADBBF]/12">
          <form onSubmit={handleTestGasSync} className="lg:col-span-7 space-y-3">
            <label htmlFor="gas-webapp-url" className="block text-xs font-semibold text-[#EADBBF]/80">
              Uji &amp; Sinkronkan Link Web App GAS Anda
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <input
                id="gas-webapp-url"
                type="url"
                placeholder="https://script.google.com/macros/s/.../exec"
                value={gasUrl}
                onChange={(e) => setGasUrl(e.target.value)}
                className="sm:col-span-8 px-3 py-2 rounded-xl bg-[#16261B] border border-[#EADBBF]/15 text-xs font-mono-tabular text-[#EADBBF] placeholder:text-[#EADBBF]/40"
              />
              <input
                type="password"
                placeholder="Secret GAS (opsional)"
                value={gasSecret}
                onChange={(e) => setGasSecret(e.target.value)}
                className="sm:col-span-4 px-3 py-2 rounded-xl bg-[#16261B] border border-[#EADBBF]/15 text-xs font-mono-tabular text-[#EADBBF] placeholder:text-[#EADBBF]/40"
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
                <span className="text-xs font-mono-tabular text-emerald-300">
                  Sinkronisasi terakhir sukses: {lastGasSync}
                </span>
              )}
            </div>
          </form>

          <div className="lg:col-span-5 rounded-xl bg-[#16261B] border border-[#EADBBF]/12 p-3.5 text-xs text-[#EADBBF]/75 space-y-1.5">
            <div className="font-bold text-[#EADBBF]">Langkah Cepat Deploy Web App GAS:</div>
            <ol className="list-decimal list-inside space-y-1">
              <li>Buka Google Drive &rarr; Upload <span className="text-[#EADBBF]">.xlsx</span> lalu buka dengan Google Sheets.</li>
              <li>Menu <span className="text-[#EADBBF]">Extensions &rarr; Apps Script</span>, tempel <span className="text-[#EADBBF]">Code.gs</span> lalu jalankan <span className="font-mono-tabular text-[#FF3B1A]">setupSpreadsheet</span>.</li>
              <li>Klik <span className="text-[#EADBBF]">Deploy &rarr; New deployment &rarr; Web app</span> (Execute as: <em>Me</em>, Access: <em>Anyone</em>).</li>
              <li>Tempel URL <span className="font-mono-tabular text-[#EADBBF]">/exec</span> ke form sebelah kiri untuk verifikasi sinkronisasi.</li>
            </ol>
          </div>
        </div>
      </div>

      {/* Audit Log */}
      <div className="rounded-2xl glass-panel overflow-hidden">
        <div className="px-5 py-4 border-b border-[#EADBBF]/14 flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#EADBBF] uppercase tracking-wide">
            Audit Log Sistem (AUDIT_LOG)
          </h2>
          <span className="text-xs font-mono-tabular text-[#EADBBF]/65">
            {snapshot.auditLog.length} entri terbaru
          </span>
        </div>
        <div className="overflow-x-auto max-h-80 overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#EADBBF]/14 text-[#EADBBF]/70 bg-[#16261B]">
                <th className="py-2.5 px-4">Waktu (WIB)</th>
                <th className="py-2.5 px-4">User</th>
                <th className="py-2.5 px-4">Aksi</th>
                <th className="py-2.5 px-4">Nilai Sebelum</th>
                <th className="py-2.5 px-4">Nilai Sesudah</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EADBBF]/10">
              {snapshot.auditLog.map((a) => (
                <tr key={a.id}>
                  <td className="py-2.5 px-4 font-mono-tabular text-[#EADBBF]/65 whitespace-nowrap">
                    {a.timestamp}
                  </td>
                  <td className="py-2.5 px-4 font-semibold text-[#EADBBF]">{a.user}</td>
                  <td className="py-2.5 px-4 font-mono-tabular text-[#FF3B1A]">{a.action}</td>
                  <td className="py-2.5 px-4 text-[#EADBBF]/65">{a.previousValue}</td>
                  <td className="py-2.5 px-4 text-[#EADBBF]/90">{a.newValue}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
