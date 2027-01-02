import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Pause, Play } from 'lucide-react';
import type { PublicQueueSnapshot } from '../types/buddyQueue';
import { normalizePhotoUrl } from '../utils/photoUrl';
import { pickRandomTeaserSmts } from '../utils/smtSpotlight';
import smtRizkyFallback from '../assets/images/smt_rizky_portrait_1797516624465.jpg';
import smtNadiaFallback from '../assets/images/smt_nadia_portrait_1797516627407.jpg';
import smtFajarFallback from '../assets/images/smt_fajar_portrait_1797516628524.jpg';
import smtSitiFallback from '../assets/images/smt_siti_portrait_1797516628817.jpg';
import smtBagasFallback from '../assets/images/smt_bagas_portrait_1797516628001.jpg';
import smtDewiFallback from '../assets/images/smt_dewi_portrait_1797516630924.jpg';

interface ShowroomIntro3DProps {
  snapshot?: PublicQueueSnapshot | null;
  onComplete: () => void;
}

interface CinemaSlide {
  employeeId: string;
  smtName: string;
  role: string;
  specialty: string;
  photoUrl: string;
  fallbackUrl: string;
}

const FALLBACK_PORTRAIT_URLS = [
  smtRizkyFallback,
  smtNadiaFallback,
  smtFajarFallback,
  smtSitiFallback,
  smtBagasFallback,
  smtDewiFallback,
];

const TEASER_DURATION_MS = 12000;
const INTRO_TITLE_END_MS = 1750;
const FINALE_START_MS = 10200;

function formatSecondsMMSS(ms: number): string {
  const sec = Math.min(12, Math.max(0, Math.floor(ms / 1000)));
  return `00:${String(sec).padStart(2, '0')}`;
}

export function ShowroomIntro3D({ snapshot, onComplete }: ShowroomIntro3DProps) {
  const prefersReducedMotion = useReducedMotion();
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const [elapsedMs, setElapsedMs] = useState(0);
  const [paused, setPaused] = useState(false);
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});
  const pausedRef = useRef(false);
  pausedRef.current = paused;

  // Lock a fresh random ordering per playback so photos rotate randomly every visit/replay
  const [shuffledOrder, setShuffledOrder] = useState<string[]>([]);
  const masterKey = (snapshot?.smtMaster ?? []).map((s) => s.employeeId).join('|');
  useEffect(() => {
    const activeSmts = (snapshot?.smtMaster ?? []).filter((s) => s.activeStatus === 'ACTIVE');
    if (activeSmts.length === 0) return;
    if (shuffledOrder.length > 0) return;
    const picked = pickRandomTeaserSmts(activeSmts, 8);
    setShuffledOrder(picked.map((s) => s.employeeId));
  }, [masterKey, shuffledOrder.length, snapshot?.smtMaster]);

  const slides = useMemo<CinemaSlide[]>(() => {
    const activeSmts = (snapshot?.smtMaster ?? []).filter((s) => s.activeStatus === 'ACTIVE');
    if (activeSmts.length === 0) return [];
    const byId = new Map(activeSmts.map((s) => [s.employeeId, s]));
    const ordered =
      shuffledOrder.length > 0
        ? shuffledOrder
            .map((id) => byId.get(id))
            .filter((s): s is NonNullable<typeof s> => Boolean(s))
        : pickRandomTeaserSmts(activeSmts, 8);

    return ordered.map((s, idx) => {
      const fallback = FALLBACK_PORTRAIT_URLS[idx % FALLBACK_PORTRAIT_URLS.length];
      const resolved = normalizePhotoUrl(s.photoUrl);
      return {
        employeeId: s.employeeId,
        smtName: s.smtName,
        role: s.role || 'Sales Marketing Team',
        specialty: s.specialty || 'Informa Cilegon Mall',
        photoUrl: resolved || fallback,
        fallbackUrl: fallback,
      };
    });
  }, [snapshot?.smtMaster, shuffledOrder]);

  const finishNow = () => {
    if (!completedRef.current) {
      completedRef.current = true;
      onCompleteRef.current();
    }
  };

  useEffect(() => {
    let lastTs = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const delta = Math.min(80, now - lastTs);
      lastTs = now;

      if (!pausedRef.current && !completedRef.current) {
        setElapsedMs((prev) => {
          const next = Math.min(TEASER_DURATION_MS, prev + delta);
          if (next >= TEASER_DURATION_MS && !completedRef.current) {
            completedRef.current = true;
            window.setTimeout(() => onCompleteRef.current(), 0);
          }
          return next;
        });
      }

      if (!completedRef.current) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const phase: 'intro' | 'reel' | 'finale' =
    elapsedMs < INTRO_TITLE_END_MS
      ? 'intro'
      : elapsedMs >= FINALE_START_MS
        ? 'finale'
        : 'reel';

  const reelSpanMs = FINALE_START_MS - INTRO_TITLE_END_MS;
  const slideDurationMs = reelSpanMs / Math.max(1, slides.length);
  const activeSlideIndex = Math.min(
    slides.length - 1,
    Math.max(0, Math.floor((elapsedMs - INTRO_TITLE_END_MS) / slideDurationMs)),
  );
  const activeSlide: CinemaSlide | null = slides[activeSlideIndex] ?? slides[0] ?? null;
  const resolveSrc = (slide: CinemaSlide) =>
    failedUrls[slide.photoUrl] ? slide.fallbackUrl : slide.photoUrl;

  const progressPct = Math.min(100, (elapsedMs / TEASER_DURATION_MS) * 100);

  const jumpToSlide = (idx: number) => {
    const targetMs = INTRO_TITLE_END_MS + idx * slideDurationMs + 10;
    setElapsedMs(Math.min(FINALE_START_MS - 100, Math.max(INTRO_TITLE_END_MS, targetMs)));
  };

  return (
    <div
      data-testid="showroom-intro-3d"
      className="fixed inset-0 z-50 bg-[#0B120E] text-[#EADBBF] overflow-hidden select-none flex flex-col justify-between"
    >
      {/* Blurred Ambient Cinema Backdrop */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        {activeSlide && (
          <AnimatePresence mode="sync">
            <motion.img
              key={`bg-${activeSlide.employeeId}-${phase}`}
              src={resolveSrc(activeSlide)}
              alt=""
              referrerPolicy="no-referrer"
              onError={() =>
                setFailedUrls((prev) =>
                  prev[activeSlide.photoUrl] ? prev : { ...prev, [activeSlide.photoUrl]: true },
                )
              }
              initial={{ opacity: 0 }}
              animate={{ opacity: phase === 'intro' ? 0.22 : 0.34 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.7 }}
              className="absolute inset-0 w-full h-full object-cover object-top scale-110 blur-2xl"
            />
          </AnimatePresence>
        )}
        <div className="cinema-vignette absolute inset-0" />
        <div
          className="absolute -bottom-32 -left-24 w-[420px] h-[420px] rounded-full opacity-25"
          style={{
            background: 'radial-gradient(circle, rgba(255,59,26,0.55) 0%, transparent 70%)',
          }}
        />
      </div>

      {/* Top Cinema Letterbox Bar */}
      <div className="relative z-30 h-14 sm:h-16 px-4 sm:px-8 bg-[#070B08]/92 border-b border-[#EADBBF]/12 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-2 h-2 rounded-full bg-[#FF3B1A] shrink-0" />
          <span className="text-[11px] sm:text-xs font-mono-tabular font-bold tracking-[0.22em] text-[#EADBBF]/90 uppercase truncate">
            Informa Cilegon Center Mall · SMT Feature
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setPaused((v) => !v)}
            aria-label={paused ? 'Lanjutkan Teaser' : 'Jeda Teaser'}
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-[#EADBBF]/25 text-[#EADBBF]/85 hover:text-[#EADBBF] hover:border-[#FF3B1A] transition-colors cursor-pointer"
          >
            {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={finishNow}
            aria-label="Skip Teaser"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#FF3B1A] hover:bg-[#e53214] text-white text-xs font-bold tracking-wide transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>Lewati Teaser</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Center Dramatic Stage */}
      <div className="relative z-20 flex-1 flex items-center justify-center px-5 sm:px-10 py-6 overflow-hidden">
        <AnimatePresence mode="wait">
          {phase === 'intro' ? (
            <motion.div
              key="cinema-intro-title"
              initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 18 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: prefersReducedMotion ? 0 : -14 }}
              transition={{ duration: 0.55, ease: 'easeOut' }}
              className="text-center max-w-2xl space-y-5"
            >
              <div className="text-[11px] sm:text-xs font-mono-tabular font-bold tracking-[0.38em] text-[#FF3B1A] uppercase">
                Sales Marketing Team Showcase
              </div>
              <h1 className="text-4xl sm:text-6xl md:text-7xl font-display font-extrabold tracking-tight text-[#EADBBF] leading-[0.95]">
                {snapshot?.reminderAccount?.storeName?.trim() || 'ANTREAN INFORMA CILEGON'}
              </h1>
              <div className="w-20 h-[2px] bg-[#FF3B1A] mx-auto" />
              <p className="text-xs sm:text-sm tracking-[0.26em] uppercase text-[#EADBBF]/75 font-medium">
                Disiplin Rotasi · Presisi Pelayanan · Informa Cilegon
              </p>
            </motion.div>
          ) : phase === 'reel' && activeSlide ? (
            <motion.div
              key={`cinema-slide-${activeSlide.employeeId}`}
              initial={{ opacity: 0, x: prefersReducedMotion ? 0 : 22 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: prefersReducedMotion ? 0 : -22 }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
              className="w-full max-w-5xl grid grid-cols-1 md:grid-cols-12 gap-6 sm:gap-10 items-center"
            >
              {/* Dramatic Portrait Frame */}
              <div className="md:col-span-6 flex justify-center md:justify-end">
                <div className="relative w-full max-w-[290px] sm:max-w-[340px] md:max-w-[390px] aspect-[3/4] max-h-[54vh] md:max-h-[62vh] overflow-hidden rounded-2xl border border-[#EADBBF]/25 shadow-[0_32px_70px_-15px_rgba(0,0,0,0.85)] bg-[#142019]">
                  <motion.img
                    key={`img-${activeSlide.employeeId}`}
                    src={resolveSrc(activeSlide)}
                    alt={`Potret ${activeSlide.smtName}`}
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setFailedUrls((prev) =>
                        prev[activeSlide.photoUrl]
                          ? prev
                          : { ...prev, [activeSlide.photoUrl]: true },
                      )
                    }
                    initial={{ scale: prefersReducedMotion ? 1 : 1.0 }}
                    animate={{ scale: prefersReducedMotion ? 1 : 1.08 }}
                    transition={{ duration: Math.max(1.8, slideDurationMs / 1000 + 0.6), ease: 'linear' }}
                    className="w-full h-full object-cover object-top"
                  />
                  {/* Bottom film shadow inside portrait frame */}
                  <div
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3"
                    style={{
                      background:
                        'linear-gradient(to top, rgba(11,18,14,0.88) 0%, rgba(11,18,14,0) 100%)',
                    }}
                  />
                  <div className="absolute top-3.5 left-3.5 text-[11px] font-mono-tabular font-bold tracking-[0.2em] text-[#EADBBF] bg-[#0B120E]/70 px-2.5 py-1 rounded-md border border-[#EADBBF]/20">
                    {activeSlide.employeeId}
                  </div>
                  <div className="md:hidden absolute bottom-3.5 left-3.5 right-3.5">
                    <div className="text-[10px] font-mono-tabular font-bold tracking-[0.22em] text-[#FF3B1A] uppercase">
                      {String(activeSlideIndex + 1).padStart(2, '0')} /{' '}
                      {String(slides.length).padStart(2, '0')} · {activeSlide.role}
                    </div>
                    <div className="text-xl font-display font-extrabold text-[#EADBBF] tracking-tight truncate">
                      {activeSlide.smtName}
                    </div>
                  </div>
                </div>
              </div>

              {/* Dramatic Editorial Credits Column */}
              <div className="md:col-span-6 text-center md:text-left space-y-4">
                <div className="hidden md:flex items-center gap-3">
                  <span className="text-4xl lg:text-5xl font-mono-tabular font-extrabold text-[#FF3B1A] leading-none">
                    {String(activeSlideIndex + 1).padStart(2, '0')}
                  </span>
                  <span className="h-[1px] w-10 bg-[#EADBBF]/40" />
                  <span className="text-xs font-mono-tabular tracking-[0.26em] text-[#EADBBF]/65 uppercase">
                    OF {String(slides.length).padStart(2, '0')}
                  </span>
                </div>

                <div>
                  <p className="hidden md:block text-xs font-mono-tabular font-bold tracking-[0.28em] text-[#FF3B1A] uppercase mb-2">
                    {activeSlide.role}
                  </p>
                  <h2 className="hidden md:block text-4xl lg:text-5xl font-display font-extrabold text-[#EADBBF] tracking-tight leading-[1.05]">
                    {activeSlide.smtName}
                  </h2>
                </div>

                <div className="w-12 h-[2px] bg-[#FF3B1A] mx-auto md:mx-0" />

                <p className="text-sm sm:text-base text-[#EADBBF]/80 font-medium tracking-wide">
                  {activeSlide.specialty}
                </p>

                <p className="text-[11px] font-mono-tabular tracking-[0.2em] uppercase text-[#EADBBF]/50">
                  Informa Cilegon · Siap Melayani Customer
                </p>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="cinema-finale"
              initial={{ opacity: 0, scale: prefersReducedMotion ? 1 : 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.5 }}
              className="w-full max-w-5xl text-center space-y-6"
            >
              <div className="flex items-center justify-center gap-2 sm:gap-3 overflow-hidden px-2">
                {slides.slice(0, 6).map((s) => (
                  <div
                    key={`fin-${s.employeeId}`}
                    className="w-12 h-16 sm:w-20 sm:h-28 md:w-24 md:h-32 rounded-xl overflow-hidden border border-[#EADBBF]/25 shadow-xl shrink-0"
                  >
                    <img
                      src={resolveSrc(s)}
                      alt={s.smtName}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedUrls((prev) =>
                          prev[s.photoUrl] ? prev : { ...prev, [s.photoUrl]: true },
                        )
                      }
                      className="w-full h-full object-cover object-top"
                    />
                  </div>
                ))}
              </div>
              <div className="space-y-2">
                <div className="text-[11px] font-mono-tabular font-bold tracking-[0.34em] text-[#FF3B1A] uppercase">
                  {slides.length} Sales Marketing Team
                </div>
                <h2 className="text-3xl sm:text-5xl font-display font-extrabold tracking-tight text-[#EADBBF]">
                  READY TO SERVE.
                </h2>
              </div>
              <button
                type="button"
                onClick={finishNow}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#EADBBF] text-[#0B120E] hover:bg-white text-xs sm:text-sm font-bold tracking-wide transition-colors cursor-pointer"
              >
                <span>Masuk Display Antrian</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Bottom Cinema Letterbox Scrubber Bar */}
      <div className="relative z-30 px-4 sm:px-8 py-4 bg-[#070B08]/92 border-t border-[#EADBBF]/12">
        <div className="max-w-5xl mx-auto space-y-2.5">
          <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[#EADBBF]/75">
            <span className="truncate font-semibold text-[#EADBBF]">
              {phase === 'intro' || !activeSlide
                ? 'Opening Credits'
                : phase === 'finale'
                  ? 'Ensemble · Informa Cilegon'
                  : `${String(activeSlideIndex + 1).padStart(2, '0')} / ${String(slides.length).padStart(2, '0')} · ${activeSlide.smtName}`}
            </span>
            <span className="shrink-0">{formatSecondsMMSS(elapsedMs)} / 00:12</span>
          </div>

          <div className="h-[2px] w-full bg-[#EADBBF]/15 overflow-hidden">
            <div
              className="h-full bg-[#FF3B1A]"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="flex items-center justify-between gap-2 pt-0.5">
            <div className="flex items-center gap-1.5 flex-wrap">
              {slides.map((s, idx) => {
                const isCurrent = phase === 'reel' && idx === activeSlideIndex;
                return (
                  <button
                    key={`dot-${s.employeeId}`}
                    type="button"
                    onClick={() => jumpToSlide(idx)}
                    aria-label={`Lihat potret ${s.smtName}`}
                    className={`h-1.5 rounded-full transition-all cursor-pointer ${
                      isCurrent
                        ? 'w-7 bg-[#FF3B1A]'
                        : 'w-2 bg-[#EADBBF]/30 hover:bg-[#EADBBF]/60'
                    }`}
                  />
                );
              })}
            </div>
            <span className="hidden sm:inline text-[10px] font-mono-tabular tracking-[0.2em] text-[#EADBBF]/45 uppercase">
              L1-A · L1-B · L2-A
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
