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
  ChevronLeft,
  ChevronRight,
  ListOrdered,
  LogIn,
  LogOut,
  PlayCircle,
  RefreshCw,
  ShieldCheck,
  UserCheck,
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
import { AdminConsole } from './pages/AdminConsole';

type AppView = 'display' | 'smt' | 'dashboard' | 'capaian' | 'admin';

interface NavItem {
  id: AppView;
  label: string;
  shortLabel: string;
  icon: typeof ListOrdered;
}

const PUBLIC_AND_ADMIN_NAV: NavItem[] = [
  { id: 'display', label: 'List Antrian', shortLabel: 'Antrian', icon: ListOrdered },
  { id: 'smt', label: 'Panel SMT', shortLabel: 'SMT', icon: UserCheck },
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Dashboard', icon: BarChart3 },
  { id: 'capaian', label: 'Capaian SMT', shortLabel: 'Capaian', icon: Award },
  { id: 'admin', label: 'Admin', shortLabel: 'Admin', icon: ShieldCheck },
];

// Dedicated SMT session navigation: strictly NO Admin menu or Admin login button
const SMT_ONLY_NAV: NavItem[] = [
  { id: 'smt', label: 'Panel SMT', shortLabel: 'Panel', icon: UserCheck },
  { id: 'display', label: 'List Antrian', shortLabel: 'Antrian', icon: ListOrdered },
  { id: 'dashboard', label: 'Dashboard Saya', shortLabel: 'Performa', icon: BarChart3 },
  { id: 'capaian', label: 'Capaian SMT', shortLabel: 'Capaian', icon: Award },
];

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

  const [activeView, setActiveView] = useState<AppView>('display');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [snapshot, setSnapshot] = useState<PublicQueueSnapshot | null>(() =>
    loadDailySnapshotCache(),
  );
  const [syncError, setSyncError] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalDefaultTab, setAuthModalDefaultTab] = useState<'SMT' | 'ADMIN' | 'DISPLAY'>('SMT');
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
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const initialSnapshotLoadedRef = useRef(false);
  const lastReminderIdRef = useRef<string | null>(null);
  const pollInFlightRef = useRef(false);
  const consecutiveFailuresRef = useRef(0);

  const isSmtSession = authUser.role === 'SMT';
  const navItems = useMemo(
    () => (isSmtSession ? SMT_ONLY_NAV : PUBLIC_AND_ADMIN_NAV),
    [isSmtSession],
  );

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setToast({ type, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(id);
  }, [toast]);

  const handleSnapshotIncoming = useCallback(
    (next: PublicQueueSnapshot) => {
      consecutiveFailuresRef.current = 0;
      setSnapshot((prev) => {
        // Never allow a transient cold-lambda/empty response on the same operational day
        // while the store is OPEN to wipe a populated queue back to empty on screen.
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
          if (nextCount === 0) {
            return prev;
          }
          if (next.stateVersion < prev.stateVersion && prevCount > nextCount) {
            return prev;
          }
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
        showToast(
          'success',
          `Reminder WA untuk ${next.latestReminder.recipientName} ${statusLabel}.`,
        );
      } else if (incomingReminderId) {
        lastReminderIdRef.current = incomingReminderId;
      }
    },
    [showToast, authUser.role],
  );

  const loadSnapshotNow = useCallback(
    async (forceFresh = false) => {
      if (pollInFlightRef.current) return;
      pollInFlightRef.current = true;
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
      }
    },
    [handleSnapshotIncoming],
  );

  // Verify restored daily SMT session silently on mount; revert to DISPLAY if expired/invalid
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
        // Keep session in memory/localStorage until next successful check
      });
  }, []);

  // Single fresh snapshot fetch on mount & when switching menu tabs
  // (continuous SSE + polling stays scoped strictly to Dashboard)
  useEffect(() => {
    void loadSnapshotNow(true);
  }, [activeView, loadSnapshotNow]);

  // Realtime SSE stream (/api/stream) + 2.5s polling + focus re-sync ONLY on the Dashboard page
  useEffect(() => {
    if (activeView !== 'dashboard') return;
    let active = true;
    let sse: EventSource | null = null;

    const poll = async () => {
      if (!active) return;
      await loadSnapshotNow();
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
    }, 2500);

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

  // Prevent SMT session from ever staying on the Admin view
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
        // Ignore storage restrictions on mobile/private browsers.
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
        extra?.checkInMessage || `Berhasil masuk sebagai ${user.displayName} (${user.role}).`,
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
    showToast('success', 'Anda telah keluar dari sesi login.');
  }, [showToast]);

  const desktopOffsetClass = sidebarCollapsed ? 'md:pl-[104px]' : 'md:pl-[256px]';

  return (
    <div
      className="min-h-screen bg-[#EADBBF] text-[#233A2B] flex flex-col"
      data-state={snapshot?.settings.systemStatus ?? 'LOADING'}
    >
      {showIntro && <ShowroomIntro3D snapshot={snapshot} onComplete={handleFinishIntro} />}

      {/* Desktop Floating Glassmorphism Left Sidebar */}
      <aside
        aria-label="Navigasi Utama"
        className={`hidden md:flex fixed left-4 top-4 bottom-4 z-30 flex-col justify-between rounded-3xl glass-sidebar p-3.5 transition-all duration-200 no-print ${
          sidebarCollapsed ? 'w-[76px]' : 'w-[228px]'
        }`}
      >
        <div className="space-y-6">
          {/* Brand + Collapse Toggle */}
          <div className="flex items-center justify-between gap-2 px-1.5 pt-1">
            {!sidebarCollapsed &&
              (authUser.role === 'DISPLAY' ? (
                <button
                  type="button"
                  onClick={() => setActiveView('display')}
                  className="text-left cursor-pointer"
                >
                  <div className="text-base font-display font-extrabold tracking-tight text-[#EADBBF] whitespace-nowrap">
                    BUDDY QUEUE
                  </div>
                  <div className="text-[11px] text-[#EADBBF]/65 whitespace-nowrap">
                    Informa Cilegon Mall
                  </div>
                </button>
              ) : (
                <div className="text-left select-none min-w-0">
                  <div className="text-base font-display font-extrabold tracking-tight text-[#EADBBF] whitespace-nowrap">
                    BUDDY QUEUE
                  </div>
                  <div className="text-[11px] text-[#EADBBF]/70 truncate">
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
          <nav className="space-y-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  title={item.label}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl text-sm font-semibold transition-colors duration-75 cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#FF3B1A] text-white shadow-[0_8px_18px_-6px_rgba(255,59,26,0.55)]'
                      : 'text-[#EADBBF]/85 hover:bg-[#EADBBF]/12 hover:text-[#EADBBF]'
                  } ${sidebarCollapsed ? 'justify-center px-0' : ''}`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {!sidebarCollapsed && <span>{item.label}</span>}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Actions: Video Tutorial + PDF Manual + Login (Public) vs Logout (SMT / Admin) */}
        <div className="pt-3 border-t border-[#EADBBF]/18 space-y-2">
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
                BUDDY QUEUE
              </div>
              <div className="text-[10px] text-[#EADBBF]/70 truncate">
                Informa Cilegon Mall
              </div>
            </button>
          ) : (
            <div className="text-left select-none min-w-0">
              <div className="text-sm font-display font-extrabold tracking-tight text-[#EADBBF] truncate">
                BUDDY QUEUE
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

      {/* Persistent Sync Reconnect Notice (only shown after 2 consecutive failures) */}
      {syncError && (
        <div
          className={`bg-[#FFE4DE] border-b border-[#FF3B1A]/45 px-4 py-2 text-xs text-[#7A1806] font-medium flex flex-wrap items-center justify-center gap-3 ${desktopOffsetClass}`}
          role="alert"
        >
          <span>Menghubungkan ulang sinkronisasi server: {syncError}</span>
          <button
            type="button"
            onClick={() => void loadSnapshotNow()}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FF3B1A] text-white font-bold cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            Coba Lagi
          </button>
        </div>
      )}

      {/* Main Content (bottom padding on mobile keeps content clear of bottom tab bar) */}
      <main className={`flex-1 transition-all duration-200 pb-24 ${activeView === 'display' || activeView === 'capaian' ? 'md:pb-0' : 'md:pb-4'} ${desktopOffsetClass}`}>
        {!snapshot ? (
          <div className="min-h-[60vh] flex items-center justify-center px-6">
            <div className="text-center space-y-2 rounded-3xl glass-panel px-8 py-7">
              <div className="text-sm font-bold text-[#FF3B1A]">
                Memuat Data Antrian Informa Cilegon...
              </div>
              <div className="text-xs text-[#233A2B]/75">
                Menyinkronkan data Google Sheets &amp; posisi rotasi L1-A · L1-B · L2-A
              </div>
            </div>
          </div>
        ) : activeView === 'display' ? (
          <PublicQueueDisplay
            snapshot={snapshot}
            onReplayTeaser={() => setShowIntro(true)}
            onRefresh={() => loadSnapshotNow(true)}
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
      </main>

      {/* Mobile Floating Glass Bottom Navigation Bar */}
      <nav
        aria-label="Navigasi Mobile"
        className="md:hidden fixed bottom-2.5 left-3 right-3 z-30 rounded-2xl glass-sidebar px-2 py-1.5 flex items-center justify-around gap-1 no-print"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveView(item.id)}
              className={`flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-xl text-[10px] font-bold transition-colors cursor-pointer min-w-0 ${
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

      {/* Toast Notification (top-right on desktop so it never covers WIB clock or bottom slots) */}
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

      {/* Auth Modal (opened only when logged out or clicking Login) */}
      <AuthModal
        open={authModalOpen}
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

