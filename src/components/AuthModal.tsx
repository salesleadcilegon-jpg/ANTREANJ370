import { useEffect, useState } from 'react';
import { Lock, ShieldCheck, User, X } from 'lucide-react';
import type { AuthSessionUser, SmtMasterRecord } from '../types/buddyQueue';
import {
  apiLoginWithGoogleAdmin,
  claimAdminPasscode,
  fetchAuthStatus,
  loginWithRole,
} from '../services/apiClient';
import {
  getGoogleWorkspaceAccessToken,
  signInWithGoogleWorkspace,
} from '../services/googleWorkspaceAuth';
import { Button3D } from './Button3D';

interface AuthModalProps {
  open: boolean;
  smtList: SmtMasterRecord[];
  currentUser: AuthSessionUser;
  defaultTab?: 'SMT' | 'ADMIN' | 'DISPLAY';
  onClose: () => void;
  onAuthenticated: (user: AuthSessionUser) => void;
}

function GoogleGlyph() {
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
  const [googleLoading, setGoogleLoading] = useState(false);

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

  useEffect(() => {
    if (smtList.length > 0 && !smtList.some((s) => s.employeeId === employeeId)) {
      const firstActive = smtList.find((s) => s.activeStatus === 'ACTIVE') ?? smtList[0];
      if (firstActive) setEmployeeId(firstActive.employeeId);
    }
  }, [smtList, employeeId]);

  if (!open) return null;

  const isSelectedSmtClaimed = claimedSmtIds.includes(employeeId);
  const existingGoogleToken = getGoogleWorkspaceAccessToken();

  const handleGoogleAdminLogin = async (useExisting = false) => {
    setError(null);
    setGoogleLoading(true);
    try {
      let accessToken = useExisting ? existingGoogleToken : null;
      if (!accessToken) {
        const result = await signInWithGoogleWorkspace();
        accessToken = result.accessToken;
      }
      const res = await apiLoginWithGoogleAdmin(accessToken);
      onAuthenticated(res.user);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Login Google Admin gagal.';
      if (/unauthorized-domain/i.test(msg)) {
        setError(
          'Domain ini belum terdaftar di Firebase Authorized Domains. Tambahkan domain Vercel/app Anda di Firebase Console → Authentication → Settings → Authorized domains.',
        );
      } else {
        setError(msg);
      }
    } finally {
      setGoogleLoading(false);
    }
  };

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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#233A2B]/55 backdrop-blur-sm px-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-md rounded-3xl bg-[#F6EEE0] border border-[#233A2B]/20 p-6 shadow-[0_28px_64px_-16px_rgba(35,58,43,0.38)] space-y-5 text-[#233A2B]">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 id="auth-modal-title" className="text-xl font-bold text-[#233A2B]">
              Akses Sistem BUDDY QUEUE
            </h2>
            <p className="text-xs text-[#233A2B]/65 mt-0.5">
              Aktif saat ini: {currentUser.displayName} ({currentUser.role})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-[#233A2B]/70 hover:text-[#233A2B] hover:bg-[#233A2B]/10 cursor-pointer"
            aria-label="Tutup Modal Login"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#EADBBF] border border-[#233A2B]/15">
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
                  ? 'bg-[#FF3B1A] text-white shadow-sm'
                  : 'text-[#233A2B]/75 hover:text-[#233A2B]'
              }`}
            >
              {r}
            </button>
          ))}
        </div>

        {tab === 'ADMIN' && (
          <div className="rounded-2xl bg-[#EADBBF]/70 border border-[#233A2B]/15 px-3.5 py-2.5 text-[11px] text-[#233A2B]/80 leading-relaxed">
            Login Passcode, Antrian, Sinkronisasi CSV/GAS, dan <strong>Voice Studio</strong> berjalan penuh tanpa Firebase.
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {tab === 'SMT' && (
            <>
              <div>
                <label htmlFor="login-smt" className="block text-xs font-semibold text-[#233A2B]/85 mb-1.5">
                  Pilih Akun SMT Pribadi
                </label>
                <select
                  id="login-smt"
                  value={employeeId}
                  onChange={(e) => setEmployeeId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#233A2B]/20 text-sm text-[#233A2B] focus:outline-none focus:border-[#FF3B1A]"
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
                <label htmlFor="login-smt-pin" className="block text-xs font-semibold text-[#233A2B]/85 mb-1.5">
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
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#233A2B]/20 text-sm text-[#233A2B] placeholder:text-[#233A2B]/40 focus:outline-none focus:border-[#FF3B1A]"
                />
                <p className="mt-1.5 text-[11px] text-[#233A2B]/65">
                  Setelah masuk, lakukan <strong>Absen GPS</strong> di dalam area Informa Cilegon Center Mall untuk mendaftar ke antrian.
                </p>
              </div>
            </>
          )}

          {tab === 'ADMIN' && (
            <div>
              <label htmlFor="login-admin-pass" className="block text-xs font-semibold text-[#233A2B]/85 mb-1.5">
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
                className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#233A2B]/20 text-sm text-[#233A2B] placeholder:text-[#233A2B]/40 focus:outline-none focus:border-[#FF3B1A]"
              />
            </div>
          )}

          {tab === 'DISPLAY' && (
            <div className="rounded-xl border border-[#233A2B]/15 bg-[#EADBBF]/65 p-4 text-xs text-[#233A2B]/85 leading-relaxed">
              Mode DISPLAY hanya melihat layar antrian 3D dan Dashboard publik tanpa hak kontrol Panel SMT atau Admin.
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-[#FF3B1A]/50 bg-[#FFE4DE] px-3.5 py-2.5 text-xs font-medium text-[#7A1806]"
            >
              {error}
            </div>
          )}

          <Button3D
            type="submit"
            variant={tab === 'ADMIN' ? 'navy' : 'emerald'}
            size="md"
            loading={loading}
            disabled={googleLoading}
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
              : tab === 'ADMIN'
                ? 'Masuk Admin dengan Passcode'
                : tab === 'SMT' && !isSelectedSmtClaimed
                  ? 'Daftarkan PIN & Masuk'
                  : `Masuk sebagai ${tab}`}
          </Button3D>
        </form>

        {tab === 'ADMIN' && (
          <div className="space-y-2.5 pt-1">
            <div className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-wider text-[#233A2B]/45">
              <span className="h-px flex-1 bg-[#233A2B]/15" />
              <span>Opsional · Google OAuth</span>
              <span className="h-px flex-1 bg-[#233A2B]/15" />
            </div>
            <button
              type="button"
              disabled={googleLoading || loading}
              onClick={() => void handleGoogleAdminLogin(false)}
              className="gsi-material-button w-full inline-flex items-center justify-center gap-2.5 px-4 py-2 rounded-xl bg-white text-[#1f1f1f] border border-[#747775]/40 text-xs font-semibold shadow-sm hover:bg-[#f7f8f8] disabled:opacity-60 cursor-pointer"
            >
              <GoogleGlyph />
              <span>
                {googleLoading ? 'Memverifikasi akun Google...' : 'Sign in with Google (Opsional)'}
              </span>
            </button>
            {existingGoogleToken && (
              <button
                type="button"
                disabled={googleLoading || loading}
                onClick={() => void handleGoogleAdminLogin(true)}
                className="w-full py-2 rounded-xl bg-[#233A2B] text-[#EADBBF] text-xs font-bold hover:bg-[#2E4B38] disabled:opacity-60 cursor-pointer"
              >
                Lanjutkan dengan Sesi Google Aktif
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
