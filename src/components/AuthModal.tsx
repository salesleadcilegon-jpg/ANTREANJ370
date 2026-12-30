import { useEffect, useState } from 'react';
import { LocateFixed, Lock, MapPin, MessageCircle, ShieldCheck, User, X } from 'lucide-react';
import type {
  AuthSessionUser,
  PublicQueueSnapshot,
  SmtMasterRecord,
} from '../types/buddyQueue';
import {
  apiLoginWithGoogleAdmin,
  apiRequestSmtOtp,
  claimAdminPasscode,
  fetchAuthStatus,
  loginWithRole,
  type RequestOtpResponse,
} from '../services/apiClient';
import {
  getGoogleWorkspaceAccessToken,
  signInWithGoogleWorkspace,
} from '../services/googleWorkspaceAuth';
import {
  DEFAULT_CHECKIN_RADIUS_METERS,
  DEFAULT_STORE_LATITUDE,
  DEFAULT_STORE_LONGITUDE,
  evaluateStoreGeofence,
} from '../utils/geofence';
import { maskWhatsappNumber, normalizeWhatsappNumber } from '../utils/whatsapp';
import { Button3D } from './Button3D';

interface StoreGeofenceInfo {
  storeName: string;
  storeLatitude: number;
  storeLongitude: number;
  checkInRadiusMeters: number;
}

interface AuthModalProps {
  open: boolean;
  smtList: SmtMasterRecord[];
  storeSettings?: StoreGeofenceInfo;
  currentUser: AuthSessionUser;
  defaultTab?: 'SMT' | 'ADMIN' | 'DISPLAY';
  onClose: () => void;
  onAuthenticated: (
    user: AuthSessionUser,
    extra?: { checkInMessage?: string; snapshot?: PublicQueueSnapshot },
  ) => void;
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

interface GpsReading {
  lat: number;
  lng: number;
  accuracy?: number;
  distanceMeters: number;
  withinRadius: boolean;
}

export function AuthModal({
  open,
  smtList,
  storeSettings,
  currentUser,
  defaultTab = 'SMT',
  onClose,
  onAuthenticated,
}: AuthModalProps) {
  const [tab, setTab] = useState<'SMT' | 'ADMIN' | 'DISPLAY'>(defaultTab);
  const [adminClaimed, setAdminClaimed] = useState(true);
  const activeSmts = smtList.filter((s) => s.activeStatus === 'ACTIVE');
  const [employeeId, setEmployeeId] = useState(activeSmts[0]?.employeeId ?? '');
  const [smtAuthMode, setSmtAuthMode] = useState<'PASSWORD' | 'OTP'>('PASSWORD');
  const [smtPassword, setSmtPassword] = useState('');
  const [waInput, setWaInput] = useState('');
  const [editingWa, setEditingWa] = useState(false);
  const [savedWaMaskedByEmp, setSavedWaMaskedByEmp] = useState<Record<string, string>>({});
  const [passcode, setPasscode] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpResult, setOtpResult] = useState<RequestOtpResponse | null>(null);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [locating, setLocating] = useState(false);
  const [gpsReading, setGpsReading] = useState<GpsReading | null>(null);
  const [gpsHint, setGpsHint] = useState<string | null>(null);

  const storeName = storeSettings?.storeName || 'Informa Cilegon Center Mall';
  const storeLat = storeSettings?.storeLatitude ?? DEFAULT_STORE_LATITUDE;
  const storeLng = storeSettings?.storeLongitude ?? DEFAULT_STORE_LONGITUDE;
  const checkInRadius = storeSettings?.checkInRadiusMeters ?? DEFAULT_CHECKIN_RADIUS_METERS;

  useEffect(() => {
    if (!open) return;
    setTab(defaultTab);
    setError(null);
    setPasscode('');
    setSmtAuthMode('PASSWORD');
    setSmtPassword('');
    setOtpCode('');
    setOtpResult(null);
    setWaInput('');
    setEditingWa(false);
    setGpsReading(null);
    setGpsHint(null);
    fetchAuthStatus()
      .then((res) => {
        setAdminClaimed(res.adminClaimed);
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

  const selectedSmt = activeSmts.find((s) => s.employeeId === employeeId);
  const hasSavedWa = Boolean(
    normalizeWhatsappNumber(selectedSmt?.whatsappNumber) ||
      (employeeId && savedWaMaskedByEmp[employeeId]),
  );
  const displayedWaMask =
    (employeeId && savedWaMaskedByEmp[employeeId]) ||
    maskWhatsappNumber(selectedSmt?.whatsappNumber);
  const existingGoogleToken = getGoogleWorkspaceAccessToken();

  const requestDeviceGps = (): Promise<GpsReading> => {
    return new Promise((resolve, reject) => {
      if (!('geolocation' in navigator)) {
        reject(new Error('Browser perangkat ini tidak mendukung GPS / Geolocation.'));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const lat = position.coords.latitude;
          const lng = position.coords.longitude;
          const accuracy = Number.isFinite(position.coords.accuracy)
            ? Math.round(position.coords.accuracy)
            : undefined;
          const geo = evaluateStoreGeofence(lat, lng, storeLat, storeLng, checkInRadius);
          resolve({
            lat,
            lng,
            accuracy,
            distanceMeters: geo.distanceMeters,
            withinRadius: geo.withinRadius,
          });
        },
        (geoErr) => {
          if (geoErr.code === geoErr.PERMISSION_DENIED) {
            reject(
              new Error(
                `Izin lokasi GPS ditolak. Aktifkan izin Lokasi di browser untuk login & absen di ${storeName}.`,
              ),
            );
          } else if (geoErr.code === geoErr.POSITION_UNAVAILABLE) {
            reject(new Error('Sinyal GPS tidak tersedia. Pastikan Lokasi/GPS perangkat menyala.'));
          } else if (geoErr.code === geoErr.TIMEOUT) {
            reject(new Error('Waktu pembacaan GPS habis. Coba lagi di area yang lebih terbuka.'));
          } else {
            reject(new Error('Gagal membaca koordinat GPS perangkat.'));
          }
        },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
      );
    });
  };

  const handleCaptureGps = async () => {
    setError(null);
    setLocating(true);
    setGpsHint('Membaca titik koordinat GPS perangkat...');
    try {
      const reading = await requestDeviceGps();
      setGpsReading(reading);
      if (reading.withinRadius) {
        setGpsHint(`Lokasi valid — jarak ${reading.distanceMeters} m dari ${storeName}.`);
      } else {
        setGpsHint(
          `Di luar area (${reading.distanceMeters} m). Maksimum radius absensi ${checkInRadius} m.`,
        );
      }
    } catch (err) {
      setGpsReading(null);
      setGpsHint(null);
      setError(err instanceof Error ? err.message : 'Gagal membaca lokasi GPS.');
    } finally {
      setLocating(false);
    }
  };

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

  const handleRequestOtp = async () => {
    setError(null);
    setSendingOtp(true);
    try {
      if (!employeeId) {
        throw new Error('Belum ada data SMT aktif dari Google Sheets SMT_MASTER.');
      }
      const trimmedWa = waInput.trim();
      if ((!hasSavedWa || editingWa) && !normalizeWhatsappNumber(trimmedWa)) {
        throw new Error(
          'Ketik nomor WhatsApp aktif Anda (contoh: 081234567890) agar otomatis tersimpan ke SMT_MASTER kolom G.',
        );
      }
      let reading = gpsReading;
      if (!reading) {
        setGpsHint('Membaca titik koordinat GPS perangkat...');
        reading = await requestDeviceGps();
        setGpsReading(reading);
      }
      if (!reading.withinRadius) {
        setGpsHint(
          `Di luar area (${reading.distanceMeters} m). Maksimum radius absensi ${checkInRadius} m.`,
        );
        throw new Error(
          `Lokasi di luar area toko (${reading.distanceMeters} m dari ${storeName}, batas ${checkInRadius} m).`,
        );
      }
      setGpsHint(`Lokasi valid — jarak ${reading.distanceMeters} m dari ${storeName}.`);
      const res = await apiRequestSmtOtp({
        employeeId,
        latitude: reading.lat,
        longitude: reading.lng,
        accuracyMeters: reading.accuracy,
        whatsappNumber: trimmedWa || undefined,
      });
      if (res.maskedPhone && (res.savedWhatsapp || !hasSavedWa)) {
        setSavedWaMaskedByEmp((prev) => ({ ...prev, [employeeId]: res.maskedPhone }));
        setEditingWa(false);
        setWaInput('');
      }
      setOtpResult(res);
      setOtpCode('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengirim kode OTP WhatsApp.');
    } finally {
      setSendingOtp(false);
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
        if (!employeeId) {
          throw new Error('Belum ada data SMT aktif dari Google Sheets SMT_MASTER.');
        }

        if (smtAuthMode === 'PASSWORD') {
          const cleanPassword = smtPassword.trim();
          if (!cleanPassword) {
            throw new Error(
              'Masukkan password Anda. Password awal adalah Employee ID Anda (bisa diubah setelah login di Profil SMT).',
            );
          }
          let reading = gpsReading;
          if (!reading) {
            setGpsHint('Memverifikasi titik GPS Anda di lokasi toko...');
            reading = await requestDeviceGps();
            setGpsReading(reading);
          }
          if (!reading.withinRadius) {
            setGpsHint(
              `Di luar area (${reading.distanceMeters} m). Maksimum radius absensi ${checkInRadius} m.`,
            );
            throw new Error(
              `Login & absensi ditolak: jarak Anda ${reading.distanceMeters} m dari ${storeName} (batas radius ${checkInRadius} m).`,
            );
          }

          const res = await loginWithRole({
            role: 'SMT',
            authMode: 'PASSWORD',
            employeeId,
            password: cleanPassword,
            latitude: reading.lat,
            longitude: reading.lng,
            accuracyMeters: reading.accuracy,
          });
          onAuthenticated(res.user, {
            checkInMessage: res.checkInMessage,
            snapshot: res.snapshot,
          });
          onClose();
        } else {
          const cleanOtp = otpCode.replace(/\D/g, '');
          if (cleanOtp.length !== 6) {
            throw new Error('Masukkan kode OTP 6 digit yang dikirim ke WhatsApp Anda.');
          }
          let reading = gpsReading;
          if (!reading) {
            setGpsHint('Memverifikasi titik GPS Anda di lokasi toko...');
            reading = await requestDeviceGps();
            setGpsReading(reading);
          }
          if (!reading.withinRadius) {
            setGpsHint(
              `Di luar area (${reading.distanceMeters} m). Maksimum radius absensi ${checkInRadius} m.`,
            );
            throw new Error(
              `Login & absensi ditolak: jarak Anda ${reading.distanceMeters} m dari ${storeName} (batas radius ${checkInRadius} m).`,
            );
          }

          const res = await loginWithRole({
            role: 'SMT',
            authMode: 'OTP',
            employeeId,
            otpCode: cleanOtp,
            latitude: reading.lat,
            longitude: reading.lng,
            accuracyMeters: reading.accuracy,
          });
          onAuthenticated(res.user, {
            checkInMessage: res.checkInMessage,
            snapshot: res.snapshot,
          });
          onClose();
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Autentikasi gagal.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#233A2B]/55 backdrop-blur-sm px-4 py-6 overflow-y-auto"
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
            Login Passcode, Antrian, Sinkronisasi Sheets, dan <strong>Reminder WhatsApp</strong> berjalan penuh tanpa Firebase.
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {tab === 'SMT' && (
            <>
              <div>
                <label htmlFor="login-smt" className="block text-xs font-semibold text-[#233A2B]/85 mb-1.5">
                  Pilih Akun SMT Pribadi
                </label>
                {activeSmts.length === 0 ? (
                  <div className="rounded-xl bg-[#FFF3D8] border border-[#C9880D]/40 px-3.5 py-2.5 text-xs text-[#6F4804]">
                    Data SMT belum dimuat dari Google Sheets <strong>SMT_MASTER</strong>. Minta Admin melakukan sinkronisasi terlebih dahulu.
                  </div>
                ) : (
                  <select
                    id="login-smt"
                    value={employeeId}
                    onChange={(e) => {
                      setEmployeeId(e.target.value);
                      setSmtPassword('');
                      setOtpResult(null);
                      setOtpCode('');
                      setWaInput('');
                      setEditingWa(false);
                      setError(null);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#233A2B]/20 text-sm text-[#233A2B] focus:outline-none focus:border-[#FF3B1A]"
                  >
                    {activeSmts.map((s) => (
                      <option key={s.employeeId} value={s.employeeId}>
                        {s.employeeId} — {s.smtName}
                      </option>
                    ))}
                  </select>
                )}

                {activeSmts.length > 0 && smtAuthMode === 'OTP' && (
                  <div className="mt-2 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#233A2B]/70">
                      <span>No. WhatsApp (Kolom G):</span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono-tabular font-semibold text-[#233A2B]">
                          {hasSavedWa ? displayedWaMask : 'Belum diisi'}
                        </span>
                        {hasSavedWa && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingWa((v) => !v);
                              setWaInput('');
                              setError(null);
                            }}
                            className="text-[11px] font-bold text-[#FF3B1A] hover:underline cursor-pointer"
                          >
                            {editingWa ? 'Batal' : 'Ubah'}
                          </button>
                        )}
                      </div>
                    </div>

                    {(!hasSavedWa || editingWa) && (
                      <div className="rounded-xl bg-white/90 border border-[#233A2B]/18 p-3 space-y-1.5">
                        <label htmlFor="login-smt-wa" className="block text-[11px] font-bold text-[#233A2B]">
                          Input No. WhatsApp (disimpan ke SMT_MASTER kolom G)
                        </label>
                        <input
                          id="login-smt-wa"
                          type="tel"
                          inputMode="tel"
                          value={waInput}
                          onChange={(e) => setWaInput(e.target.value)}
                          placeholder="Contoh: 081234567890 atau 62812..."
                          className="w-full px-3 py-2 rounded-lg bg-[#FBF7EF] border border-[#233A2B]/20 text-xs font-mono-tabular text-[#233A2B] placeholder:font-sans placeholder:text-[#233A2B]/40 focus:outline-none focus:border-[#FF3B1A]"
                        />
                        <p className="text-[10px] text-[#233A2B]/60 leading-snug">
                          Saat Anda klik Kirim Kode OTP, nomor ini otomatis disimpan untuk akun {selectedSmt?.smtName}.
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Mandatory GPS Attendance inside SMT Login */}
              <div className="rounded-2xl bg-[#EADBBF]/75 border border-[#233A2B]/18 p-3.5 space-y-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#FF3B1A]">
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    Langkah 1 · Absensi Lokasi GPS (Wajib)
                  </div>
                  <p className="text-[11px] text-[#233A2B]/75 mt-0.5 leading-snug">
                    {storeName} · radius <strong className="font-mono-tabular">{checkInRadius} m</strong> ·{' '}
                    <span className="font-mono-tabular">{storeLat.toFixed(4)}, {storeLng.toFixed(4)}</span>. Login berhasil otomatis memasukkan Anda ke antrian hari ini.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={locating || loading || sendingOtp}
                  onClick={() => void handleCaptureGps()}
                  className={`w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl border text-xs font-bold transition-colors cursor-pointer disabled:opacity-60 ${
                    gpsReading?.withinRadius
                      ? 'bg-[#233A2B] border-[#233A2B] text-[#EADBBF]'
                      : 'bg-white border-[#233A2B]/25 text-[#233A2B] hover:border-[#FF3B1A]'
                  }`}
                >
                  <LocateFixed className="w-3.5 h-3.5" />
                  <span>
                    {locating
                      ? 'Membaca Koordinat GPS...'
                      : gpsReading?.withinRadius
                        ? `Lokasi Valid (${gpsReading.distanceMeters} m) · Perbarui`
                        : 'Ambil Lokasi GPS Sekarang'}
                  </span>
                </button>

                {gpsHint && (
                  <p
                    className={`text-[11px] font-medium ${
                      gpsReading?.withinRadius
                        ? 'text-[#233A2B]'
                        : gpsReading
                          ? 'text-[#B8250D]'
                          : 'text-[#233A2B]/70'
                    }`}
                  >
                    {gpsHint}
                  </p>
                )}
              </div>

              {/* Step 2: Auth Method Toggle (Password default vs OTP WhatsApp) */}
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#EADBBF]/80 border border-[#233A2B]/15">
                  <button
                    type="button"
                    onClick={() => {
                      setSmtAuthMode('PASSWORD');
                      setError(null);
                    }}
                    className={`py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                      smtAuthMode === 'PASSWORD'
                        ? 'bg-[#233A2B] text-[#EADBBF]'
                        : 'text-[#233A2B]/70 hover:text-[#233A2B]'
                    }`}
                  >
                    Password
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSmtAuthMode('OTP');
                      setError(null);
                    }}
                    className={`py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                      smtAuthMode === 'OTP'
                        ? 'bg-[#233A2B] text-[#EADBBF]'
                        : 'text-[#233A2B]/70 hover:text-[#233A2B]'
                    }`}
                  >
                    OTP WhatsApp
                  </button>
                </div>

                {smtAuthMode === 'PASSWORD' ? (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="login-smt-password"
                      className="block text-xs font-semibold text-[#233A2B]/85"
                    >
                      Langkah 2 · Password Akun SMT
                    </label>
                    <input
                      id="login-smt-password"
                      type="password"
                      autoComplete="current-password"
                      value={smtPassword}
                      onChange={(e) => setSmtPassword(e.target.value)}
                      placeholder={
                        employeeId
                          ? `Password awal: ${employeeId}`
                          : 'Masukkan Employee ID sebagai password awal'
                      }
                      required
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#233A2B]/20 text-sm font-mono-tabular text-[#233A2B] placeholder:font-sans placeholder:text-[#233A2B]/40 focus:outline-none focus:border-[#FF3B1A]"
                    />
                    <p className="text-[11px] text-[#233A2B]/65 leading-snug">
                      Password awal sesuai <strong>Employee ID</strong> Anda. Setelah masuk, Anda dapat mengubahnya kapan saja di menu <strong>Profil SMT</strong>.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <button
                      type="button"
                      disabled={sendingOtp || loading || locating}
                      onClick={() => void handleRequestOtp()}
                      className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-[#1E7E4E] hover:bg-[#196B42] text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-60"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>
                        {sendingOtp
                          ? 'Membuat & Mengirim OTP...'
                          : otpResult
                            ? 'Kirim Ulang Kode OTP WhatsApp'
                            : 'Langkah 2 · Kirim Kode OTP WhatsApp'}
                      </span>
                    </button>

                    {otpResult && (
                      <div className="rounded-xl bg-white/90 border border-[#233A2B]/18 p-3 space-y-2 text-[11px] text-[#233A2B]/85">
                        <p className="leading-snug">{otpResult.message}</p>
                        {otpResult.previewOtp && (
                          <div className="flex items-center justify-between gap-2 rounded-lg bg-[#FFF3D8] border border-[#C9880D]/40 px-3 py-2">
                            <span className="font-semibold text-[#6F4804]">Mode Uji (Gateway belum disetel)</span>
                            <span className="font-mono-tabular text-sm font-extrabold tracking-[0.2em] text-[#233A2B]">
                              {otpResult.previewOtp}
                            </span>
                          </div>
                        )}
                        {otpResult.waLink && otpResult.deliveryMode === 'MANUAL_WA_LINK' && (
                          <a
                            href={otpResult.waLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 font-bold text-[#1E7E4E] hover:underline"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            Kirim kode lewat tautan WhatsApp (wa.me)
                          </a>
                        )}
                      </div>
                    )}

                    <div>
                      <label htmlFor="login-smt-otp" className="block text-xs font-semibold text-[#233A2B]/85 mb-1.5">
                        Masukkan Kode OTP 6 Digit
                      </label>
                      <input
                        id="login-smt-otp"
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="Contoh: 482910"
                        required
                        className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#233A2B]/20 text-base font-mono-tabular font-bold tracking-[0.25em] text-[#233A2B] placeholder:tracking-normal placeholder:font-normal placeholder:text-sm placeholder:text-[#233A2B]/40 focus:outline-none focus:border-[#FF3B1A]"
                      />
                    </div>
                  </div>
                )}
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
            disabled={googleLoading || locating}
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
                : tab === 'SMT'
                  ? smtAuthMode === 'PASSWORD'
                    ? 'Masuk & Absen Antrian'
                    : 'Verifikasi OTP & Masuk Antrian'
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
