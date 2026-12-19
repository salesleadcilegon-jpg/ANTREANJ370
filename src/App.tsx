/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  LogIn,
  Menu,
  MonitorPlay,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import type { AuthSessionUser, PublicQueueSnapshot } from './types/buddyQueue';
import { fetchSnapshot } from './services/apiClient';
import { announcementEngine, type AudioSettings } from './features/announcements/announcementEngine';
import { ShowroomIntro3D } from './components/ShowroomIntro3D';
import { AuthModal } from './components/AuthModal';
import { PublicQueueDisplay } from './pages/PublicQueueDisplay';
import { SmtOperationPanel } from './pages/SmtOperationPanel';
import { AnalyticsDashboard } from './pages/AnalyticsDashboard';
import { AdminConsole } from './pages/AdminConsole';

type AppView = 'display' | 'smt' | 'dashboard' | 'admin';

const NAV_ITEMS: Array<{ id: AppView; label: string; icon: typeof MonitorPlay }> = [
  { id: 'display', label: '3D Display', icon: MonitorPlay },
  { id: 'smt', label: 'Panel SMT', icon: UserCheck },
  { id: 'dashboard', label: 'Dashboard', icon: BarChart3 },
  { id: 'admin', label: 'Admin', icon: ShieldCheck },
];

export default function App() {
  const [showIntro, setShowIntro] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    if (params.get('teaser') === '1') return true;
    if (params.get('autostart') === '1') return false;
    return sessionStorage.getItem('buddy_queue_intro_seen') !== '1';
  });

  const [activeView, setActiveView] = useState<AppView>('display');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [snapshot, setSnapshot] = useState<PublicQueueSnapshot | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalDefaultTab, setAuthModalDefaultTab] = useState<'SMT' | 'ADMIN' | 'DISPLAY'>('SMT');
  const [authUser, setAuthUser] = useState<AuthSessionUser>({
    role: 'DISPLAY',
    displayName: 'Public 3D Display',
  });
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [audioSettings, setAudioSettings] = useState<AudioSettings>({
    activated: false,
    announcementEnabled: true,
    bellEnabled: true,
    transitionSoundEnabled: true,
    volume: 0.85,
    voicePersona: 'Zephyr',
  });

  const audioSettingsRef = useRef(audioSettings);
  audioSettingsRef.current = audioSettings;
  const initialSnapshotLoadedRef = useRef(false);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setToast({ type, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(id);
  }, [toast]);

  const consecutiveFailuresRef = useRef(0);

  const handleSnapshotIncoming = useCallback((next: PublicQueueSnapshot) => {
    consecutiveFailuresRef.current = 0;
    setSnapshot(next);
    setSyncError(null);

    if (next.latestAnnouncement) {
      if (!initialSnapshotLoadedRef.current) {
        initialSnapshotLoadedRef.current = true;
        announcementEngine.markSeenWithoutPlaying(next.latestAnnouncement.eventId);
      } else {
        void announcementEngine.announceEvent(
          next.latestAnnouncement.eventId,
          next.latestAnnouncement.message,
          audioSettingsRef.current,
        );
      }
    }
  }, []);

  const loadSnapshotNow = useCallback(async () => {
    try {
      const snap = await fetchSnapshot();
      handleSnapshotIncoming(snap);
    } catch (err) {
      consecutiveFailuresRef.current += 1;
      // Avoid flashing error notification banners on a single transient polling hiccup
      if (consecutiveFailuresRef.current >= 2) {
        setSyncError(err instanceof Error ? err.message : 'Koneksi sinkronisasi terputus.');
      }
    }
  }, [handleSnapshotIncoming]);

  useEffect(() => {
    let active = true;
    const poll = async () => {
      if (!active) return;
      await loadSnapshotNow();
    };
    void poll();
    const interval = window.setInterval(() => {
      void poll();
    }, 3000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [loadSnapshotNow]);

  const handleFinishIntro = useCallback(() => {
    if (typeof window !== 'undefined') {
      sessionStorage.setItem('buddy_queue_intro_seen', '1');
    }
    setShowIntro(false);
  }, []);

  const handleUpdateAudio = useCallback((patch: Partial<AudioSettings>) => {
    setAudioSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const openLoginFor = useCallback((tab: 'SMT' | 'ADMIN' | 'DISPLAY') => {
    setAuthModalDefaultTab(tab);
    setAuthModalOpen(true);
  }, []);

  const handleAuthenticated = useCallback(
    (user: AuthSessionUser) => {
      setAuthUser(user);
      showToast('success', `Berhasil masuk sebagai ${user.displayName} (${user.role}).`);
    },
    [showToast],
  );

  const desktopOffsetClass = sidebarCollapsed ? 'md:pl-[104px]' : 'md:pl-[256px]';

  return (
    <div
      className="min-h-screen bg-[#EADBBF] text-[#233A2B] flex flex-col"
      data-state={snapshot?.settings.systemStatus ?? 'LOADING'}
    >
      {showIntro && <ShowroomIntro3D snapshot={snapshot} onComplete={handleFinishIntro} />}

      {/* Desktop Floating Glassmorphism Left Sidebar (Deep Pine contrast rail over #EADBBF base) */}
      <aside
        aria-label="Navigasi Utama"
        className={`hidden md:flex fixed left-4 top-4 bottom-4 z-30 flex-col justify-between rounded-3xl glass-sidebar p-3.5 transition-all duration-200 no-print ${
          sidebarCollapsed ? 'w-[76px]' : 'w-[228px]'
        }`}
      >
        <div className="space-y-6">
          {/* Brand + Collapse Toggle */}
          <div className="flex items-center justify-between gap-2 px-1.5 pt-1">
            {!sidebarCollapsed && (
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
            )}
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

          {/* 4 Concise Nav Links (NO Denah Toko) */}
          <nav className="space-y-1.5">
            {NAV_ITEMS.map((item) => {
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

        {/* Bottom Operator Auth Trigger */}
        <div className="pt-3 border-t border-[#EADBBF]/18">
          <button
            type="button"
            onClick={() => openLoginFor(activeView === 'admin' ? 'ADMIN' : 'SMT')}
            title="Masuk Operator"
            className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-2xl bg-[#16261B]/80 border border-[#EADBBF]/22 hover:border-[#FF3B1A]/75 text-xs font-bold text-[#EADBBF] transition-colors cursor-pointer whitespace-nowrap ${
              sidebarCollapsed ? 'justify-center px-0' : ''
            }`}
          >
            {authUser.role === 'DISPLAY' ? (
              <LogIn className="w-4 h-4 text-[#FF3B1A] shrink-0" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-[#FF3B1A] shrink-0" />
            )}
            {!sidebarCollapsed && (
              <span className="truncate">
                {authUser.role === 'DISPLAY'
                  ? 'Masuk Operator'
                  : `${authUser.role} · ${authUser.displayName.split(' ')[0]}`}
              </span>
            )}
          </button>
        </div>
      </aside>

      {/* Mobile Floating Glass Top Bar */}
      <header className="md:hidden sticky top-3 z-30 mx-3 mt-3 rounded-2xl glass-sidebar px-4 py-2.5 no-print">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setActiveView('display')}
            className="text-base font-display font-extrabold tracking-tight text-[#EADBBF] whitespace-nowrap cursor-pointer"
          >
            BUDDY QUEUE
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openLoginFor(activeView === 'admin' ? 'ADMIN' : 'SMT')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FF3B1A] text-white text-xs font-bold whitespace-nowrap cursor-pointer"
            >
              {authUser.role === 'DISPLAY' ? (
                <LogIn className="w-3.5 h-3.5" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5" />
              )}
              <span>
                {authUser.role === 'DISPLAY'
                  ? 'Masuk'
                  : authUser.displayName.split(' ')[0]}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="p-2 rounded-xl border border-[#EADBBF]/20 text-[#EADBBF] hover:bg-white/10 cursor-pointer"
              aria-label="Toggle Menu Navigasi"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav className="mt-2.5 pt-2.5 border-t border-[#EADBBF]/15 flex flex-wrap gap-2">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveView(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap ${
                  activeView === item.id
                    ? 'bg-[#FF3B1A] text-white'
                    : 'bg-[#16261B] text-[#EADBBF]/85'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>
        )}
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

      {/* Main Content */}
      <main className={`flex-1 transition-all duration-200 ${desktopOffsetClass}`}>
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
            audioSettings={audioSettings}
            onUpdateAudioSettings={handleUpdateAudio}
            onReplayTeaser={() => setShowIntro(true)}
          />
        ) : activeView === 'smt' ? (
          <SmtOperationPanel
            snapshot={snapshot}
            authUser={authUser}
            onSnapshotUpdate={handleSnapshotIncoming}
            onRequireLogin={() => openLoginFor('SMT')}
            onNotify={showToast}
          />
        ) : activeView === 'dashboard' ? (
          <AnalyticsDashboard snapshot={snapshot} />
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

      {/* Toast Notification */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            className={`fixed bottom-6 right-6 z-50 max-w-sm rounded-2xl border px-4 py-3 text-sm font-medium shadow-2xl ${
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
        smtList={snapshot?.smtMaster ?? []}
        currentUser={authUser}
        defaultTab={authModalDefaultTab}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={handleAuthenticated}
      />
    </div>
  );
}
