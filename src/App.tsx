/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Award,
  BarChart3,
  BookOpen,
  Calculator,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ListOrdered,
  Loader2,
  LogIn,
  LogOut,
  PlayCircle,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import type { AuthSessionUser, PublicQueueSnapshot } from './types/buddyQueue';
import {
  clearStoredSmtSession,
  fetchAuthStatus,
  fetchSnapshot,
  getAuthToken,
  loadDailySnapshotCache,
  loadStoredSmtSession,
  loginWithRole,
  saveDailySnapshotCache,
  saveStoredSmtSession,
  setAuthToken,
} from './services/apiClient';
import { ShowroomIntro3D } from './components/ShowroomIntro3D';
import { AuthModal } from './components/AuthModal';
import { PublicQueueDisplay } from './pages/PublicQueueDisplay';
import { SmtOperationPanel } from './pages/SmtOperationPanel';
import { AnalyticsDashboard } from './pages/AnalyticsDashboard';
import { SmtAchievementShowcase } from './pages/SmtAchievementShowcase';
import { PromoCalculatorPage } from './pages/PromoCalculatorPage';
import { AlishaChatPage } from './pages/AlishaChatPage';
import { AdminConsole } from './pages/AdminConsole';

type AppView = 'display' | 'smt' | 'dashboard' | 'capaian' | 'promo' | 'alisha' | 'admin';

interface NavItem {
  id: AppView;
  label: string;
  shortLabel: string;
  icon: typeof ListOrdered;
}

const PUBLIC_AND_ADMIN_NAV: NavItem[] = [
  { id: 'display', label: 'List Antrian', shortLabel: 'Antrian', icon: ListOrdered },
  { id: 'smt', label: 'Panel SMT', shortLabel: 'SMT', icon: UserCheck },
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Stats', icon: BarChart3 },
  { id: 'capaian', label: 'Capaian SMT', shortLabel: 'Capaian', icon: Award },
  { id: 'promo', label: 'Kalkulator Promo', shortLabel: 'Promo', icon: Calculator },
  { id: 'alisha', label: 'Alisha AI', shortLabel: 'Alisha', icon: Sparkles },
  { id: 'admin', label: 'Admin', shortLabel: 'Admin', icon: ShieldCheck },
];

// Dedicated SMT session navigation: strictly NO Admin menu or Admin login button
const SMT_ONLY_NAV: NavItem[] = [
  { id: 'smt', label: 'Panel SMT', shortLabel: 'Panel', icon: UserCheck },
  { id: 'display', label: 'List Antrian', shortLabel: 'Antrian', icon: ListOrdered },
  { id: 'dashboard', label: 'Dashboard Saya', shortLabel: 'Stats', icon: BarChart3 },
  { id: 'capaian', label: 'Capaian SMT', shortLabel: 'Capaian', icon: Award },
  { id: 'promo', label: 'Kalkulator Promo', shortLabel: 'Promo', icon: Calculator },
  { id: 'alisha', label: 'Alisha AI', shortLabel: 'Alisha', icon: Sparkles },
];

const FALLBACK_APP_NAME = 'ANTREAN INFORMA CILEGON';

export default function App() {
  const [showIntro, setShowIntro] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    if (params.get('teaser') === '1') return true;
    if (params.get('autostart') === '1') return false;
    try {
      return sessionStorage.getItem('buddy_queue_intro_seen') !== '1';
    } catch {
      return true;
    }
  });

  const [authUser, setAuthUser] = useState<AuthSessionUser>(() => {
    const saved = loadStoredSmtSession();
    if (saved) {
      setAuthToken(saved.token);
      return saved.user;
    }
    return {
      role: 'DISPLAY',
      displayName: 'Public Queue Display',
    };
  });

  const [activeView, setActiveView] = useState<AppView>(() =>
    loadStoredSmtSession() ? 'smt' : 'display',
  );
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [snapshot, setSnapshot] = useState<PublicQueueSnapshot | null>(() =>
    loadDailySnapshotCache(),
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalDefaultTab, setAuthModalDefaultTab] = useState<'SMT' | 'ADMIN' | 'DISPLAY'>('SMT');
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [successPopup, setSuccessPopup] = useState<string | null>(null);

  const initialSnapshotLoadedRef = useRef(false);
  const lastReminderIdRef = useRef<string | null>(null);
  const pollInFlightRef = useRef(false);
  const consecutiveFailuresRef = useRef(0);

  const isSmtSession = authUser.role === 'SMT';
  const navItems = useMemo(
    () => (isSmtSession ? SMT_ONLY_NAV : PUBLIC_AND_ADMIN_NAV),
    [isSmtSession],
  );

  // Dynamic app name strictly driven by REMINDER_AKUN column A2
  const appName = useMemo(() => {
    const sheetBrand = snapshot?.reminderAccount?.storeName?.trim();
    return sheetBrand || FALLBACK_APP_NAME;
  }, [snapshot?.reminderAccount?.storeName]);

  useEffect(() => {
    document.title = `${appName} — Smart Retail Service`;
  }, [appName]);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    if (type === 'success') {
      // Prominent "Data berhasil tersimpan" style popup for saves/submissions
      if (/tersimpan|berhasil|diperbarui|memulai sesi|terdaftar|pause|aktif kembali/i.test(text)) {
        setSuccessPopup(text);
        return;
      }
    }
    setToast({ type, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(id);
  }, [toast]);

  useEffect(() => {
    if (!successPopup) return;
    const id = window.setTimeout(() => setSuccessPopup(null), 2800);
    return () => window.clearTimeout(id);
  }, [successPopup]);

  const handleSnapshotIncoming = useCallback(
    (next: PublicQueueSnapshot) => {
      consecutiveFailuresRef.current = 0;
      setSnapshot((prev) => {
        const prevCount = prev
          ? prev.waitingQueue.length + prev.activeSessions.length + prev.pausedQueue.length
          : 0;
        const nextCount =
          next.waitingQueue.length + next.activeSessions.length + next.pausedQueue.length;
        const sameOpenDay =
          prev &&
          prev.settings.operationalDate === next.settings.operationalDate &&
          next.settings.systemStatus === 'OPEN';
        if (sameOpenDay && prevCount > 0) {
          if (nextCount === 0) return prev;
          if (next.stateVersion < prev.stateVersion && prevCount > nextCount) return prev;
        }
        saveDailySnapshotCache(next);
        return next;
      });
      setSyncError(null);

      const incomingReminderId = next.latestReminder?.reminderId ?? null;
      if (!initialSnapshotLoadedRef.current) {
        initialSnapshotLoadedRef.current = true;
        lastReminderIdRef.current = incomingReminderId;
        return;
      }

      if (
        authUser.role === 'ADMIN' &&
        incomingReminderId &&
        incomingReminderId !== lastReminderIdRef.current &&
        next.latestReminder
      ) {
        lastReminderIdRef.current = incomingReminderId;
        const statusLabel =
          next.latestReminder.status === 'SENT'
            ? 'terkirim'
            : 'siap dikirim dari Admin via WhatsApp';
        setToast({
          type: 'success',
          text: `Reminder WA untuk ${next.latestReminder.recipientName} ${statusLabel}.`,
        });
      } else if (incomingReminderId) {
        lastReminderIdRef.current = incomingReminderId;
      }
    },
    [authUser.role],
  );

  const loadSnapshotNow = useCallback(
    async (forceFresh = false, showBar = false) => {
      if (pollInFlightRef.current) return;
      pollInFlightRef.current = true;
      if (showBar) setIsSyncing(true);
      try {
        const snap = await fetchSnapshot(forceFresh);
        handleSnapshotIncoming(snap);
      } catch (err) {
        consecutiveFailuresRef.current += 1;
        if (consecutiveFailuresRef.current >= 2) {
          setSyncError(err instanceof Error ? err.message : 'Koneksi sinkronisasi terputus.');
        }
      } finally {
        pollInFlightRef.current = false;
        if (showBar) setIsSyncing(false);
      }
    },
    [handleSnapshotIncoming],
  );

  // Verify persistent 1x SMT session silently on mount; keep logged in unless token rejected
  useEffect(() => {
    const saved = loadStoredSmtSession();
    if (!saved) return;
    setAuthToken(saved.token);
    fetchAuthStatus()
      .then((res) => {
        if (res.user?.role === 'SMT' && res.user.employeeId) {
          setAuthUser(res.user);
        } else {
          clearStoredSmtSession();
          setAuthToken(null);
          setAuthUser({ role: 'DISPLAY', displayName: 'Public Queue Display' });
        }
      })
      .catch(() => {
        // Keep persistent session on transient offline errors
      });
  }, []);

  // Fast non-blocking initial fetch + light background refresh on tab switch
  useEffect(() => {
    if (activeView === 'promo') return; // Embedded iframe loads independently
    void loadSnapshotNow(!initialSnapshotLoadedRef.current, true);
  }, [activeView, loadSnapshotNow]);

  // Smooth scroll back to top on view switch
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [activeView]);

  // Realtime SSE stream (/api/stream) + 2.5s polling + focus re-sync ONLY on Dashboard page
  useEffect(() => {
    if (activeView !== 'dashboard') return;
    let active = true;
    let sse: EventSource | null = null;

    const poll = async () => {
      if (!active) return;
      await loadSnapshotNow(false, false);
    };
    void poll();

    if (typeof EventSource !== 'undefined') {
      try {
        sse = new EventSource('/api/stream');
        sse.addEventListener('snapshot', (evt) => {
          if (!active) return;
          try {
            const parsed = JSON.parse((evt as MessageEvent<string>).data) as PublicQueueSnapshot;
            if (parsed && typeof parsed.stateVersion === 'number') {
              handleSnapshotIncoming(parsed);
            }
          } catch {
            // Ignore malformed chunk
          }
        });
      } catch {
        // Fallback polling continues normally
      }
    }

    const interval = window.setInterval(() => {
      void poll();
    }, 3500);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void poll();
      }
    };
    window.addEventListener('focus', handleVisibilityOrFocus);
    window.addEventListener('online', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      window.removeEventListener('online', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      if (sse) sse.close();
    };
  }, [activeView, loadSnapshotNow, handleSnapshotIncoming]);

  useEffect(() => {
    if (isSmtSession && activeView === 'admin') {
      setActiveView('smt');
    }
  }, [isSmtSession, activeView]);

  const handleFinishIntro = useCallback(() => {
    if (typeof window !== 'undefined') {
      try {
        sessionStorage.setItem('buddy_queue_intro_seen', '1');
      } catch {
        // Ignore storage restrictions
      }
    }
    setShowIntro(false);
  }, []);

  const openLoginFor = useCallback((tab: 'SMT' | 'ADMIN' | 'DISPLAY') => {
    setAuthModalDefaultTab(tab);
    setAuthModalOpen(true);
  }, []);

  const handleAuthenticated = useCallback(
    (
      user: AuthSessionUser,
      extra?: { checkInMessage?: string; snapshot?: PublicQueueSnapshot },
    ) => {
      setAuthUser(user);
      if (extra?.snapshot) {
        saveDailySnapshotCache(extra.snapshot);
        setSnapshot(extra.snapshot);
      }
      if (user.role === 'SMT') {
        const tok = getAuthToken() || loadStoredSmtSession()?.token;
        if (tok) {
          saveStoredSmtSession(tok, user, extra?.snapshot?.settings.operationalDate);
        }
        setActiveView('smt');
      } else if (user.role === 'ADMIN') {
        clearStoredSmtSession();
        setActiveView('admin');
      } else {
        clearStoredSmtSession();
        setActiveView('display');
      }
      showToast(
        'success',
        extra?.checkInMessage || `Berhasil masuk sebagai ${user.displayName}.`,
      );
    },
    [showToast],
  );

  const handleLogout = useCallback(async () => {
    clearStoredSmtSession();
    try {
      await loginWithRole({ role: 'DISPLAY' });
    } catch {
      setAuthToken(null);
    }
    setAuthUser({ role: 'DISPLAY', displayName: 'Public Queue Display' });
    setActiveView('display');
    setToast({ type: 'success', text: 'Anda telah keluar dari sesi login.' });
  }, []);

  const desktopOffsetClass = sidebarCollapsed ? 'md:pl-[104px]' : 'md:pl-[256px]';
  const isFullHeightDesktopView =
    activeView === 'display' ||
    activeView === 'capaian' ||
    activeView === 'promo' ||
    activeView === 'alisha';

  return (
    <div
      className="min-h-screen bg-[#EADBBF] text-[#233A2B] flex flex-col"
      data-state={snapshot?.settings.systemStatus ?? 'LOADING'}
    >
      {/* Top Indeterminate Progress Bar during Background Sync / Tab Load */}
      {isSyncing && (
        <div
          className="fixed top-0 inset-x-0 z-50 h-1 bg-[#233A2B]/12 overflow-hidden pointer-events-none no-print"
          role="progressbar"
          aria-label="Menyinkronkan data"
        >
          <div className="h-full w-1/3 bg-[#FF3B1A] animate-progress-slide" />
        </div>
      )}

      {showIntro && <ShowroomIntro3D snapshot={snapshot} onComplete={handleFinishIntro} />}

      {/* Desktop Floating Glassmorphism Left Sidebar */}
      <aside
        aria-label="Navigasi Utama"
        className={`hidden md:flex fixed left-4 top-4 bottom-4 z-30 flex-col justify-between rounded-3xl glass-sidebar p-3.5 transition-all duration-200 no-print ${
          sidebarCollapsed ? 'w-[76px]' : 'w-[228px]'
        }`}
      >
        <div className="space-y-5 overflow-y-auto pr-0.5">
          {/* Dynamic Brand from REMINDER_AKUN!A2 + Collapse Toggle */}
          <div className="flex items-center justify-between gap-2 px-1.5 pt-1">
            {!sidebarCollapsed &&
              (authUser.role === 'DISPLAY' ? (
                <button
                  type="button"
                  onClick={() => setActiveView('display')}
                  className="text-left cursor-pointer min-w-0"
                >
                  <div className="text-[13px] font-display font-extrabold tracking-tight text-[#EADBBF] leading-tight line-clamp-2">
                    {appName}
                  </div>
                  <div className="text-[10px] text-[#EADBBF]/65 truncate mt-0.5">
                    Smart Retail Service
                  </div>
                </button>
              ) : (
                <div className="text-left select-none min-w-0">
                  <div className="text-[13px] font-display font-extrabold tracking-tight text-[#EADBBF] leading-tight line-clamp-2">
                    {appName}
                  </div>
                  <div className="text-[10px] text-[#EADBBF]/70 truncate mt-0.5">
                    {isSmtSession
                      ? `${authUser.displayName.split(' ')[0]} · ${authUser.employeeId}`
                      : 'Mode Administrator'}
                  </div>
                </div>
              ))}
            <button
              type="button"
              onClick={() => setSidebarCollapsed((v) => !v)}
              aria-label={sidebarCollapsed ? 'Lebarkan Sidebar' : 'Perkecil Sidebar'}
              className="p-2 rounded-xl border border-[#EADBBF]/20 text-[#EADBBF]/85 hover:text-[#EADBBF] hover:border-[#FF3B1A]/70 cursor-pointer shrink-0 mx-auto md:mx-0"
            >
              {sidebarCollapsed ? (
                <ChevronRight className="w-4 h-4" />
              ) : (
                <ChevronLeft className="w-4 h-4" />
              )}
            </button>
          </div>

          {/* Role-Specific Navigation */}
          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  title={item.label}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl text-sm font-semibold transition-all duration-150 cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#FF3B1A] text-white shadow-[0_8px_18px_-6px_rgba(255,59,26,0.55)]'
                      : 'text-[#EADBBF]/85 hover:bg-[#EADBBF]/12 hover:text-[#EADBBF]'
                  } ${sidebarCollapsed ? 'justify-center px-0' : ''}`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Actions: Video Tutorial + PDF Manual + Login/Logout */}
        <div className="pt-3 border-t border-[#EADBBF]/18 space-y-1.5 shrink-0">
          <a
            href="/Panduan-Simulasi-SMT-BUDDY-QUEUE.mp4"
            download="Panduan-Simulasi-SMT-BUDDY-QUEUE.mp4"
            title="Unduh Video Simulasi SMT (MP4)"
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-2xl text-xs font-semibold text-[#EADBBF]/85 hover:bg-[#EADBBF]/12 hover:text-[#EADBBF] transition-colors whitespace-nowrap ${
              sidebarCollapsed ? 'justify-center px-0' : ''
            }`}
          >
            <PlayCircle className="w-4 h-4 text-[#FF3B1A] shrink-0" />
            {!sidebarCollapsed && <span className="truncate">Video SMT</span>}
          </a>
          <a
            href="/Panduan-Penggunaan-BUDDY-QUEUE.pdf"
            target="_blank"
            rel="noopener noreferrer"
            title="Unduh Modul Panduan (PDF)"
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-2xl text-xs font-semibold text-[#EADBBF]/80 hover:bg-[#EADBBF]/12 hover:text-[#EADBBF] transition-colors whitespace-nowrap ${
              sidebarCollapsed ? 'justify-center px-0' : ''
            }`}
          >
            <BookOpen className="w-4 h-4 text-[#EADBBF]/75 shrink-0" />
            {!sidebarCollapsed && <span className="truncate">Panduan PDF</span>}
          </a>
          {authUser.role === 'DISPLAY' ? (
            <button
              type="button"
              onClick={() => openLoginFor(activeView === 'admin' ? 'ADMIN' : 'SMT')}
              title="Masuk Operator"
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-2xl bg-[#16261B]/80 border border-[#EADBBF]/22 hover:border-[#FF3B1A]/75 text-xs font-bold text-[#EADBBF] transition-colors cursor-pointer whitespace-nowrap ${
                sidebarCollapsed ? 'justify-center px-0' : ''
              }`}
            >
              <LogIn className="w-4 h-4 text-[#FF3B1A] shrink-0" />
              {!sidebarCollapsed && <span className="truncate">Masuk Operator</span>}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleLogout()}
              title={`Keluar (${authUser.displayName})`}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-2xl bg-[#16261B]/80 border border-[#EADBBF]/22 hover:border-[#FF3B1A]/75 text-xs font-bold text-[#EADBBF] transition-colors cursor-pointer whitespace-nowrap ${
                sidebarCollapsed ? 'justify-center px-0' : ''
              }`}
            >
              <LogOut className="w-4 h-4 text-[#FF3B1A] shrink-0" />
              {!sidebarCollapsed && (
                <span className="truncate">
                  Keluar · {authUser.displayName.split(' ')[0]}
                </span>
              )}
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Floating Glass Top Bar */}
      <header className="md:hidden sticky top-2.5 z-30 mx-3 mt-2.5 rounded-2xl glass-sidebar px-3.5 py-2.5 no-print">
        <div className="flex items-center justify-between gap-2">
          {authUser.role === 'DISPLAY' ? (
            <button
              type="button"
              onClick={() => setActiveView('display')}
              className="text-left cursor-pointer min-w-0"
            >
              <div className="text-sm font-display font-extrabold tracking-tight text-[#EADBBF] truncate">
                {appName}
              </div>
              <div className="text-[10px] text-[#EADBBF]/70 truncate">
                Smart Retail Service
              </div>
            </button>
          ) : (
            <div className="text-left select-none min-w-0">
              <div className="text-sm font-display font-extrabold tracking-tight text-[#EADBBF] truncate">
                {appName}
              </div>
              <div className="text-[10px] text-[#EADBBF]/75 truncate">
                {isSmtSession
                  ? `${authUser.displayName} · ${authUser.employeeId}`
                  : 'Mode Administrator'}
              </div>
            </div>
          )}

          {authUser.role === 'DISPLAY' ? (
            <button
              type="button"
              onClick={() => openLoginFor(activeView === 'admin' ? 'ADMIN' : 'SMT')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FF3B1A] text-white text-xs font-bold whitespace-nowrap cursor-pointer shrink-0"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Masuk</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#16261B] border border-[#EADBBF]/25 text-[#EADBBF] text-xs font-bold whitespace-nowrap cursor-pointer shrink-0"
            >
              <LogOut className="w-3.5 h-3.5 text-[#FF3B1A]" />
              <span>Keluar</span>
            </button>
          )}
        </div>
      </header>

      {/* Persistent Sync Reconnect Notice */}
      {syncError && (
        <div
          className={`bg-[#FFE4DE] border-b border-[#FF3B1A]/45 px-4 py-2 text-xs text-[#7A1806] font-medium flex flex-wrap items-center justify-center gap-3 ${desktopOffsetClass}`}
          role="alert"
        >
          <span>Menghubungkan ulang sinkronisasi server: {syncError}</span>
          <button
            type="button"
            onClick={() => void loadSnapshotNow(true, true)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FF3B1A] text-white font-bold cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            Coba Lagi
          </button>
        </div>
      )}

      {/* Main Content with Smooth Page Transitions */}
      <main
        className={`flex-1 transition-all duration-200 pb-24 ${
          isFullHeightDesktopView ? 'md:pb-0' : 'md:pb-4'
        } ${desktopOffsetClass}`}
      >
        {activeView === 'promo' ? (
          <motion.div
            key="view-promo"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
          >
            <PromoCalculatorPage appName={appName} />
          </motion.div>
        ) : !snapshot ? (
          <div className="min-h-[60vh] flex items-center justify-center px-6">
            <div className="text-center space-y-3 rounded-3xl glass-panel px-8 py-7 max-w-sm w-full">
              <Loader2 className="w-8 h-8 text-[#FF3B1A] animate-spin mx-auto" />
              <div className="text-sm font-bold text-[#233A2B]">
                Memuat {appName}...
              </div>
              <div className="h-1.5 w-full rounded-full bg-[#233A2B]/12 overflow-hidden">
                <div className="h-full w-2/5 rounded-full bg-[#FF3B1A] animate-progress-slide" />
              </div>
              <div className="text-xs text-[#233A2B]/70">
                Menyinkronkan data antrian &amp; capaian sales...
              </div>
            </div>
          </div>
        ) : (
          <AnimatePresence mode="wait">
            <motion.div
              key={`view-${activeView}`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
            >
              {activeView === 'display' ? (
                <PublicQueueDisplay
                  snapshot={snapshot}
                  onReplayTeaser={() => setShowIntro(true)}
                  onRefresh={() => loadSnapshotNow(true, true)}
                />
              ) : activeView === 'smt' ? (
                <SmtOperationPanel
                  snapshot={snapshot}
                  authUser={authUser}
                  onSnapshotUpdate={handleSnapshotIncoming}
                  onRequireLogin={() => openLoginFor('SMT')}
                  onLogout={() => void handleLogout()}
                  onNotify={showToast}
                />
              ) : activeView === 'dashboard' ? (
                <AnalyticsDashboard
                  snapshot={snapshot}
                  lockedEmployeeId={isSmtSession ? authUser.employeeId : undefined}
                  lockedEmployeeName={isSmtSession ? authUser.displayName : undefined}
                />
              ) : activeView === 'capaian' ? (
                <SmtAchievementShowcase
                  snapshot={snapshot}
                  initialEmployeeId={isSmtSession ? authUser.employeeId : undefined}
                />
              ) : activeView === 'alisha' ? (
                <AlishaChatPage
                  snapshot={snapshot}
                  authUser={authUser}
                  appName={appName}
                />
              ) : (
                <AdminConsole
                  snapshot={snapshot}
                  authUser={authUser}
                  onSnapshotUpdate={handleSnapshotIncoming}
                  onRequireLogin={() => openLoginFor('ADMIN')}
                  onAuthenticated={handleAuthenticated}
                  onNotify={showToast}
                />
              )}
            </motion.div>
          </AnimatePresence>
        )}
      </main>

      {/* Mobile Floating Glass Bottom Navigation Bar (scrollable cleanly for 6-7 items) */}
      <nav
        aria-label="Navigasi Mobile"
        className="md:hidden fixed bottom-2.5 left-3 right-3 z-30 rounded-2xl glass-sidebar px-1.5 py-1.5 flex items-center gap-0.5 overflow-x-auto no-print"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveView(item.id)}
              className={`flex-1 min-w-[54px] flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-xl text-[9.5px] font-bold transition-colors cursor-pointer shrink-0 ${
                active
                  ? 'bg-[#FF3B1A] text-white shadow-sm'
                  : 'text-[#EADBBF]/80 hover:text-[#EADBBF]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate max-w-full">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Prominent Success Popup Modal ("Data berhasil tersimpan") */}
      <AnimatePresence>
        {successPopup && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[60] flex items-center justify-center bg-[#16261B]/35 backdrop-blur-[2px] px-4"
            onClick={() => setSuccessPopup(null)}
            role="alertdialog"
            aria-live="assertive"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 8 }}
              transition={{ type: 'spring', stiffness: 360, damping: 28 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-3xl bg-[#F6EEE0] border border-[#1E7E4E]/35 p-6 shadow-2xl text-center space-y-3 relative overflow-hidden"
            >
              <button
                type="button"
                onClick={() => setSuccessPopup(null)}
                aria-label="Tutup notifikasi"
                className="absolute top-3.5 right-3.5 p-1.5 rounded-lg text-[#233A2B]/55 hover:text-[#233A2B] hover:bg-[#233A2B]/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
              <div className="w-14 h-14 rounded-2xl bg-[#1E7E4E]/15 border border-[#1E7E4E]/35 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8 text-[#1E7E4E]" />
              </div>
              <div className="space-y-1">
                <h2 className="text-lg font-display font-bold text-[#233A2B]">
                  Data Berhasil Tersimpan
                </h2>
                <p className="text-xs sm:text-sm text-[#233A2B]/80 leading-relaxed">
                  {successPopup}
                </p>
              </div>
              <div className="h-1 w-full rounded-full bg-[#233A2B]/10 overflow-hidden mt-2">
                <motion.div
                  initial={{ width: '100%' }}
                  animate={{ width: '0%' }}
                  transition={{ duration: 2.8, ease: 'linear' }}
                  className="h-full bg-[#1E7E4E]"
                />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Error / Info Toast Notification */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            className={`fixed bottom-24 md:bottom-auto md:top-5 left-4 right-4 md:left-auto md:right-6 z-50 md:max-w-sm rounded-2xl border px-4 py-3 text-xs sm:text-sm font-medium shadow-2xl ${
              toast.type === 'success'
                ? 'bg-[#233A2B] border-[#EADBBF]/35 text-[#EADBBF]'
                : 'bg-[#FFE4DE] border-[#FF3B1A]/70 text-[#7A1806]'
            }`}
            role="status"
          >
            {toast.text}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Auth Modal */}
      <AuthModal
        open={authModalOpen}
        appName={appName}
        smtList={snapshot?.smtMaster ?? []}
        storeSettings={
          snapshot
            ? {
                storeName: snapshot.settings.storeName,
                storeLatitude: snapshot.settings.storeLatitude,
                storeLongitude: snapshot.settings.storeLongitude,
                checkInRadiusMeters: snapshot.settings.checkInRadiusMeters,
              }
            : undefined
        }
        currentUser={authUser}
        defaultTab={authModalDefaultTab}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={handleAuthenticated}
      />
    </div>
  );
}
