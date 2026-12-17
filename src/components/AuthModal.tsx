import { useEffect, useState } from 'react';
import { Lock, ShieldCheck, User, X } from 'lucide-react';
import type { AuthSessionUser, SmtMasterRecord } from '../types/buddyQueue';
import {
  claimAdminPasscode,
  fetchAuthStatus,
  loginWithRole,
} from '../services/apiClient';
import { Button3D } from './Button3D';

interface AuthModalProps {
  open: boolean;
  smtList: SmtMasterRecord[];
  currentUser: AuthSessionUser;
  defaultTab?: 'SMT' | 'ADMIN' | 'DISPLAY';
  onClose: () => void;
  onAuthenticated: (user: AuthSessionUser) => void;
}

export function AuthModal({
  open,
  smtList,
  currentUser,
  defaultTab = 'SMT',
  onClose,
  onAuthenticated,
}: AuthModalProps) {
  const [tab, setTab] = useState<'SMT' | 'ADMIN' | 'DISPLAY'>(defaultTab);
  const [adminClaimed, setAdminClaimed] = useState(true);
  const [claimedSmtIds, setClaimedSmtIds] = useState<string[]>([]);
  const [employeeId, setEmployeeId] = useState(smtList[0]?.employeeId ?? 'SMT-101');
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTab(defaultTab);
    setError(null);
    setPasscode('');
    fetchAuthStatus()
      .then((res) => {
        setAdminClaimed(res.adminClaimed);
        setClaimedSmtIds(res.claimedSmtIds);
      })
      .catch(() => {});
  }, [open, defaultTab]);

  if (!open) return null;

  const isSelectedSmtClaimed = claimedSmtIds.includes(employeeId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (tab === 'DISPLAY') {
        const res = await loginWithRole({ role: 'DISPLAY' });
        onAuthenticated(res.user);
        onClose();
      } else if (tab === 'ADMIN') {
        if (!adminClaimed) {
          const res = await claimAdminPasscode(passcode);
          onAuthenticated(res.user);
          onClose();
        } else {
          const res = await loginWithRole({ role: 'ADMIN', passcode });
          onAuthenticated(res.user);
          onClose();
        }
      } else {
        const res = await loginWithRole({ role: 'SMT', employeeId, passcode });
        onAuthenticated(res.user);
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Autentikasi gagal.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-md rounded-3xl glass-sidebar p-6 shadow-2xl space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 id="auth-modal-title" className="text-xl font-bold text-[#EADBBF]">
              Akses Sistem BUDDY QUEUE
            </h2>
            <p className="text-xs text-[#EADBBF]/65 mt-0.5">
              Aktif saat ini: {currentUser.displayName} ({currentUser.role})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-[#EADBBF]/70 hover:text-[#EADBBF] hover:bg-white/10 cursor-pointer"
            aria-label="Tutup Modal Login"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#16261B] border border-[#EADBBF]/15">
          {(['SMT', 'ADMIN', 'DISPLAY'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => {
                setTab(r);
                setError(null);
                setPasscode('');
              }}
              className={`py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                tab === r
                  ? 'bg-[#FF3B1A] text-white'
                  : 'text-[#EADBBF]/75 hover:text-[#EADBBF]'
              }`}
            >
              {r}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {tab === 'SMT' && (
            <>
              <div>
                <label htmlFor="login-smt" className="block text-xs text-[#EADBBF]/80 mb-1.5">
                  Pilih Akun SMT Pribadi
                </label>
                <select
                  id="login-smt"
                  value={employeeId}
                  onChange={(e) => setEmployeeId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#16261B] border border-[#EADBBF]/20 text-sm text-[#EADBBF]"
                >
                  {smtList
                    .filter((s) => s.activeStatus === 'ACTIVE')
                    .map((s) => (
                      <option key={s.employeeId} value={s.employeeId}>
                        {s.employeeId} — {s.smtName}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label htmlFor="login-smt-pin" className="block text-xs text-[#EADBBF]/80 mb-1.5">
                  {isSelectedSmtClaimed
                    ? 'PIN SMT'
                    : 'Daftarkan PIN SMT Pertama Kali (min. 4 digit)'}
                </label>
                <input
                  id="login-smt-pin"
                  type="password"
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Masukkan PIN SMT"
                  required
                  minLength={4}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#16261B] border border-[#EADBBF]/20 text-sm text-[#EADBBF]"
                />
              </div>
            </>
          )}

          {tab === 'ADMIN' && (
            <div>
              <label htmlFor="login-admin-pass" className="block text-xs text-[#EADBBF]/80 mb-1.5">
                {adminClaimed
                  ? 'Passcode Administrator'
                  : 'Pengaturan Awal: Buat Passcode Admin Pertama (min. 4 karakter)'}
              </label>
              <input
                id="login-admin-pass"
                type="password"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder={adminClaimed ? 'Masukkan passcode admin' : 'Buat passcode admin baru'}
                required
                minLength={4}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#16261B] border border-[#EADBBF]/20 text-sm text-[#EADBBF]"
              />
            </div>
          )}

          {tab === 'DISPLAY' && (
            <div className="rounded-xl border border-[#EADBBF]/15 bg-[#16261B] p-4 text-xs text-[#EADBBF]/80">
              Mode DISPLAY hanya melihat layar antrian 3D dan Dashboard publik tanpa hak kontrol Panel SMT atau Admin.
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-[#FF3B1A]/50 bg-[#3B1711] px-3.5 py-2.5 text-xs text-[#EADBBF]">
              {error}
            </div>
          )}

          <Button3D
            type="submit"
            variant="emerald"
            size="md"
            loading={loading}
            className="w-full"
            icon={
              tab === 'ADMIN' ? (
                <ShieldCheck className="w-4 h-4" />
              ) : tab === 'SMT' ? (
                <User className="w-4 h-4" />
              ) : (
                <Lock className="w-4 h-4" />
              )
            }
          >
            {tab === 'ADMIN' && !adminClaimed
              ? 'Simpan & Masuk sebagai Admin'
              : tab === 'SMT' && !isSelectedSmtClaimed
                ? 'Daftarkan PIN & Masuk'
                : `Masuk sebagai ${tab}`}
          </Button3D>
        </form>
      </div>
    </div>
  );
}
