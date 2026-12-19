import { apiSynthesizeVoiceOver } from '../../services/apiClient';
import {
  buildStationAnnouncementText,
  normalizeAnnouncementScript,
} from '../../utils/voiceText';

export type VoiceStudioPersona = 'Zephyr' | 'Kore' | 'Puck';

export interface AudioSettings {
  activated: boolean;
  announcementEnabled: boolean;
  bellEnabled: boolean;
  transitionSoundEnabled: boolean;
  volume: number; // 0 to 1
  voicePersona: VoiceStudioPersona;
}

const AUDIO_PREFS_KEY = 'buddy_queue_audio_prefs_v1';
const IDB_NAME = 'buddy_queue_tts_v3';
const IDB_STORE = 'wavs';
const IDB_VERSION = 1;

export function loadSavedAudioPrefs(): Omit<AudioSettings, 'activated'> {
  const defaults: Omit<AudioSettings, 'activated'> = {
    announcementEnabled: true,
    bellEnabled: true,
    transitionSoundEnabled: true,
    volume: 0.85,
    voicePersona: 'Zephyr',
  };
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(AUDIO_PREFS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<Omit<AudioSettings, 'activated'>>;
    const voice: VoiceStudioPersona =
      parsed.voicePersona === 'Kore' || parsed.voicePersona === 'Puck' || parsed.voicePersona === 'Zephyr'
        ? parsed.voicePersona
        : defaults.voicePersona;
    return {
      announcementEnabled:
        typeof parsed.announcementEnabled === 'boolean'
          ? parsed.announcementEnabled
          : defaults.announcementEnabled,
      bellEnabled: typeof parsed.bellEnabled === 'boolean' ? parsed.bellEnabled : defaults.bellEnabled,
      transitionSoundEnabled:
        typeof parsed.transitionSoundEnabled === 'boolean'
          ? parsed.transitionSoundEnabled
          : defaults.transitionSoundEnabled,
      volume:
        typeof parsed.volume === 'number' && Number.isFinite(parsed.volume)
          ? Math.max(0.1, Math.min(1, parsed.volume))
          : defaults.volume,
      voicePersona: voice,
    };
  } catch {
    return defaults;
  }
}

export function saveAudioPrefs(settings: AudioSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      AUDIO_PREFS_KEY,
      JSON.stringify({
        announcementEnabled: settings.announcementEnabled,
        bellEnabled: settings.bellEnabled,
        transitionSoundEnabled: settings.transitionSoundEnabled,
        volume: settings.volume,
        voicePersona: settings.voicePersona,
      }),
    );
  } catch {
    // Ignore storage quota errors
  }
}

// Persistent IndexedDB cache so every natural airport WAV survives refresh & flaky mall Wi-Fi
function openTtsDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGetWav(key: string): Promise<string | null> {
  const db = await openTtsDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => {
        const val = req.result;
        resolve(typeof val === 'string' && val.length > 0 ? val : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbPutWav(key: string, base64Wav: string): Promise<void> {
  const db = await openTtsDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(base64Wav, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

function delayMs(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export type AnnouncementEngineResult = {
  played: boolean;
  engine: 'voicestudio' | 'chime-only' | 'skipped';
  cached?: boolean;
  reason?: string;
};

interface FetchTtsOutcome {
  wav: string | null;
  status: number;
  error?: string;
  nonRetryable?: boolean;
}

interface QueuedAnnouncement {
  eventId: string;
  message: string;
  settings: AudioSettings;
  resolve: (result: AnnouncementEngineResult) => void;
}

class AnnouncementAudioEngine {
  private audioCtx: AudioContext | null = null;
  private seenEventIds = new Set<string>();
  private clientWavCache = new Map<string, string>();
  private decodedBufferCache = new Map<string, AudioBuffer>();
  private inFlightFetches = new Map<
    string,
    Promise<{ wav: string | null; cached: boolean; reason?: string }>
  >();
  private activeVoiceSource: AudioBufferSourceNode | null = null;
  private activeHtmlAudio: HTMLAudioElement | null = null;
  private playbackQueue: QueuedAnnouncement[] = [];
  private isProcessingQueue = false;
  private isPrewarming = false;
  private rateLimitedUntilMs = 0;
  private lastRateLimitReason =
    'Kuota Voice Studio harian sudah habis (Free Tier: 10 permintaan/hari). Bel bandara tetap diputar agar suara konsisten tanpa suara AI kaku.';

  private ensureAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.audioCtx) {
      this.audioCtx = new AudioCtx();
    }
    if (this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  public async activate(): Promise<boolean> {
    if (typeof window === 'undefined') return false;
    try {
      const ctx = this.ensureAudioContext();
      if (ctx) {
        if (ctx.state === 'suspended') {
          await ctx.resume().catch(() => {});
        }
        // Play a 1-sample silent buffer to firmly unlock iOS/Android Chrome Web Audio
        try {
          const silent = ctx.createBuffer(1, 1, 22050);
          const src = ctx.createBufferSource();
          src.buffer = silent;
          src.connect(ctx.destination);
          src.start(0);
        } catch {
          // Ignore unlock errors
        }
      }
      return true;
    } catch {
      return false;
    }
  }

  private buildCacheKey(message: string, voicePersona: VoiceStudioPersona): string {
    const normalized = normalizeAnnouncementScript(message);
    return `${voicePersona}::v3::${normalized}`;
  }

  private async fetchWithTimeout(
    normalizedMessage: string,
    voicePersona: VoiceStudioPersona,
    timeoutMs: number,
  ): Promise<FetchTtsOutcome> {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: normalizedMessage, voice: voicePersona }),
        signal: controller.signal,
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        audioBase64?: string;
        error?: string;
      };
      if (resp.ok && data.ok && data.audioBase64) {
        return { wav: data.audioBase64, status: resp.status };
      }
      const nonRetryable =
        resp.status === 429 ||
        resp.status === 400 ||
        resp.status === 401 ||
        resp.status === 403 ||
        resp.status === 503;
      return {
        wav: null,
        status: resp.status,
        error: data.error || `Request Voice Studio gagal (${resp.status}).`,
        nonRetryable,
      };
    } catch {
      return { wav: null, status: 0, error: 'Koneksi Voice Studio timeout atau terputus.' };
    } finally {
      window.clearTimeout(timer);
    }
  }

  private async getOrFetchStudioWav(
    rawMessage: string,
    voicePersona: VoiceStudioPersona,
    priority: 'urgent' | 'cache-only' = 'urgent',
  ): Promise<{ wav: string | null; cached: boolean; reason?: string }> {
    const normalizedMsg = normalizeAnnouncementScript(rawMessage);
    if (!normalizedMsg) return { wav: null, cached: false };
    const key = this.buildCacheKey(normalizedMsg, voicePersona);

    // 1. RAM cache (instant 0ms)
    const memCached = this.clientWavCache.get(key);
    if (memCached) return { wav: memCached, cached: true };

    // 2. Deduplicate concurrent fetches
    const existingFlight = this.inFlightFetches.get(key);
    if (existingFlight) return existingFlight;

    const task = (async (): Promise<{ wav: string | null; cached: boolean; reason?: string }> => {
      // 3. Persistent IndexedDB cache (0ms offline/reload survival)
      const idbCached = await idbGetWav(key);
      if (idbCached) {
        this.rememberWav(key, idbCached, false);
        void this.decodeAndCacheBuffer(key, idbCached);
        return { wav: idbCached, cached: true };
      }

      // Cache-only warm-up never hits upstream API so Free Tier daily quota is preserved
      if (priority === 'cache-only') {
        return { wav: null, cached: false };
      }

      // Fast-fail during active 429 cooldown so playback is instant (no stalled retries)
      if (Date.now() < this.rateLimitedUntilMs) {
        return { wav: null, cached: false, reason: this.lastRateLimitReason };
      }

      // 4. Server Voice Studio TTS (gemini-3.8-flash-lite-tts id-ID)
      const timeouts = [10000, 14000];
      let lastReason: string | undefined;

      for (let i = 0; i < timeouts.length; i++) {
        const outcome = await this.fetchWithTimeout(normalizedMsg, voicePersona, timeouts[i]);
        if (outcome.wav) {
          this.rememberWav(key, outcome.wav, true);
          void this.decodeAndCacheBuffer(key, outcome.wav);
          return { wav: outcome.wav, cached: false };
        }
        lastReason = outcome.error;
        if (outcome.status === 429) {
          // Pause upstream calls for 10 minutes after hitting quota limit
          this.rateLimitedUntilMs = Date.now() + 10 * 60 * 1000;
          if (outcome.error) this.lastRateLimitReason = outcome.error;
          return { wav: null, cached: false, reason: this.lastRateLimitReason };
        }
        if (outcome.nonRetryable) {
          return { wav: null, cached: false, reason: lastReason };
        }
        if (i < timeouts.length - 1) {
          await delayMs(400);
        }
      }

      try {
        const lastChance = await apiSynthesizeVoiceOver(normalizedMsg, voicePersona);
        if (lastChance.ok && lastChance.audioBase64) {
          this.rememberWav(key, lastChance.audioBase64, true);
          void this.decodeAndCacheBuffer(key, lastChance.audioBase64);
          return { wav: lastChance.audioBase64, cached: false };
        }
      } catch (err) {
        if (err instanceof Error && err.message) {
          lastReason = err.message;
        }
      }

      return { wav: null, cached: false, reason: lastReason };
    })().finally(() => {
      this.inFlightFetches.delete(key);
    });

    this.inFlightFetches.set(key, task);
    return task;
  }

  private rememberWav(key: string, base64Wav: string, persistIdb: boolean): void {
    if (this.clientWavCache.size >= 160) {
      const first = this.clientWavCache.keys().next().value;
      if (first) {
        this.clientWavCache.delete(first);
        this.decodedBufferCache.delete(first);
      }
    }
    this.clientWavCache.set(key, base64Wav);
    if (persistIdb) {
      void idbPutWav(key, base64Wav);
    }
  }

  private async decodeAndCacheBuffer(cacheKey: string, base64Wav: string): Promise<AudioBuffer | null> {
    const existing = this.decodedBufferCache.get(cacheKey);
    if (existing) return existing;
    const ctx = this.ensureAudioContext();
    if (!ctx) return null;
    try {
      const binary = atob(base64Wav);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const audioBuffer = await ctx.decodeAudioData(bytes.buffer.slice(0));
      this.decodedBufferCache.set(cacheKey, audioBuffer);
      return audioBuffer;
    } catch {
      return null;
    }
  }

  /**
   * Hydrates already-cached IndexedDB clips into RAM for upcoming SMTs (zero API quota spent).
   */
  public async prewarmUpcoming(
    smtNames: string[],
    voicePersona: VoiceStudioPersona,
  ): Promise<void> {
    if (typeof window === 'undefined' || this.isPrewarming) return;
    const uniqueNames = Array.from(
      new Set(smtNames.map((n) => n.trim()).filter(Boolean)),
    ).slice(0, 10);
    if (uniqueNames.length === 0) return;

    this.isPrewarming = true;
    try {
      for (const name of uniqueNames) {
        const msg = buildStationAnnouncementText(name);
        const key = this.buildCacheKey(msg, voicePersona);
        if (!this.clientWavCache.has(key)) {
          await this.getOrFetchStudioWav(msg, voicePersona, 'cache-only');
        } else if (!this.decodedBufferCache.has(key)) {
          const wav = this.clientWavCache.get(key);
          if (wav) await this.decodeAndCacheBuffer(key, wav);
        }
      }
    } finally {
      this.isPrewarming = false;
    }
  }

  /**
   * Authentic Indonesian Airport / KAI Train Station 4-note tubular PA chime
   * (E5 -> G#5 -> B5 -> E6) with warm hall feedback tail.
   */
  public playServiceBell(volume = 0.85): Promise<void> {
    return new Promise((resolve) => {
      const ctx = this.ensureAudioContext();
      if (!ctx) {
        resolve();
        return;
      }
      try {
        const now = ctx.currentTime;

        const masterGain = ctx.createGain();
        masterGain.gain.setValueAtTime(1, now);
        masterGain.connect(ctx.destination);

        const echoDelay = ctx.createDelay(1.0);
        echoDelay.delayTime.setValueAtTime(0.18, now);
        const echoFilter = ctx.createBiquadFilter();
        echoFilter.type = 'lowpass';
        echoFilter.frequency.setValueAtTime(1900, now);
        const echoFeedback = ctx.createGain();
        echoFeedback.gain.setValueAtTime(0.24, now);

        echoDelay.connect(echoFilter);
        echoFilter.connect(echoFeedback);
        echoFeedback.connect(echoDelay);
        echoFilter.connect(masterGain);

        const notes = [
          { freq: 659.25, start: 0.0, duration: 0.48 },   // E5
          { freq: 830.61, start: 0.2, duration: 0.48 },   // G#5
          { freq: 987.77, start: 0.4, duration: 0.54 },   // B5
          { freq: 1318.51, start: 0.6, duration: 0.88 },  // E6
        ];

        const peak = Math.max(0.03, Math.min(0.45, volume * 0.34));

        for (const n of notes) {
          const fundamental = ctx.createOscillator();
          const harmonic2 = ctx.createOscillator();
          const harmonic3 = ctx.createOscillator();
          const noteGain = ctx.createGain();
          const h2Gain = ctx.createGain();
          const h3Gain = ctx.createGain();

          fundamental.type = 'sine';
          fundamental.frequency.setValueAtTime(n.freq, now + n.start);

          harmonic2.type = 'sine';
          harmonic2.frequency.setValueAtTime(n.freq * 2, now + n.start);

          harmonic3.type = 'triangle';
          harmonic3.frequency.setValueAtTime(n.freq * 3, now + n.start);

          noteGain.gain.setValueAtTime(0.0001, now + n.start);
          noteGain.gain.linearRampToValueAtTime(peak, now + n.start + 0.015);
          noteGain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.duration);

          h2Gain.gain.setValueAtTime(0.0001, now + n.start);
          h2Gain.gain.linearRampToValueAtTime(peak * 0.25, now + n.start + 0.01);
          h2Gain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.duration * 0.48);

          h3Gain.gain.setValueAtTime(0.0001, now + n.start);
          h3Gain.gain.linearRampToValueAtTime(peak * 0.09, now + n.start + 0.008);
          h3Gain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.duration * 0.22);

          fundamental.connect(noteGain);
          harmonic2.connect(h2Gain);
          harmonic3.connect(h3Gain);
          h2Gain.connect(noteGain);
          h3Gain.connect(noteGain);

          noteGain.connect(masterGain);
          noteGain.connect(echoDelay);

          fundamental.start(now + n.start);
          harmonic2.start(now + n.start);
          harmonic3.start(now + n.start);
          fundamental.stop(now + n.start + n.duration + 0.1);
          harmonic2.stop(now + n.start + n.duration + 0.1);
          harmonic3.stop(now + n.start + n.duration + 0.1);
        }

        window.setTimeout(resolve, 1300);
      } catch {
        resolve();
      }
    });
  }

  /**
   * Gentle 2-tone closing chime (G#5 -> E5) played after the PA announcement concludes.
   */
  public playTransitionChime(volume = 0.65): void {
    const ctx = this.ensureAudioContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const notes = [
        { freq: 830.61, start: 0.0, duration: 0.42 },
        { freq: 659.25, start: 0.22, duration: 0.72 },
      ];
      const peak = Math.max(0.02, Math.min(0.28, volume * 0.22));
      for (const n of notes) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(n.freq, now + n.start);
        gain.gain.setValueAtTime(0.0001, now + n.start);
        gain.gain.linearRampToValueAtTime(peak, now + n.start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + n.start);
        osc.stop(now + n.start + n.duration + 0.05);
      }
    } catch {
      // Ignore audio errors
    }
  }

  private stopCurrentVoicePlayback(): void {
    if (this.activeVoiceSource) {
      try {
        this.activeVoiceSource.stop();
      } catch {
        // Ignore already stopped
      }
      this.activeVoiceSource = null;
    }
    if (this.activeHtmlAudio) {
      try {
        this.activeHtmlAudio.pause();
        this.activeHtmlAudio.currentTime = 0;
      } catch {
        // Ignore
      }
      this.activeHtmlAudio = null;
    }
  }

  /**
   * Plays natural Indonesian Voice Studio WAV audio through a subtle PA terminal hall filter.
   * Uses pre-decoded AudioBuffer from RAM when available for zero-latency playback.
   */
  private async playStudioWav(
    cacheKey: string,
    base64Wav: string,
    volume: number,
  ): Promise<void> {
    this.stopCurrentVoicePlayback();

    const ctx = this.ensureAudioContext();
    if (ctx) {
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }
      try {
        const audioBuffer =
          this.decodedBufferCache.get(cacheKey) ??
          (await this.decodeAndCacheBuffer(cacheKey, base64Wav));

        if (audioBuffer) {
          await new Promise<void>((resolve) => {
            const source = ctx.createBufferSource();
            source.buffer = audioBuffer;
            this.activeVoiceSource = source;

            const voiceGain = ctx.createGain();
            voiceGain.gain.setValueAtTime(
              Math.max(0.1, Math.min(1.3, volume * 1.08)),
              ctx.currentTime,
            );

            // Natural Indonesian airport PA broadcast EQ: gentle low-cut + warm chest + airy clarity
            const highpass = ctx.createBiquadFilter();
            highpass.type = 'highpass';
            highpass.frequency.setValueAtTime(105, ctx.currentTime);
            highpass.Q.setValueAtTime(0.7, ctx.currentTime);

            const warmLowMid = ctx.createBiquadFilter();
            warmLowMid.type = 'peaking';
            warmLowMid.frequency.setValueAtTime(240, ctx.currentTime);
            warmLowMid.Q.setValueAtTime(1.1, ctx.currentTime);
            warmLowMid.gain.setValueAtTime(2.2, ctx.currentTime);

            const presence = ctx.createBiquadFilter();
            presence.type = 'peaking';
            presence.frequency.setValueAtTime(3100, ctx.currentTime);
            presence.Q.setValueAtTime(1.2, ctx.currentTime);
            presence.gain.setValueAtTime(1.8, ctx.currentTime);

            const hallDelay = ctx.createDelay(0.5);
            hallDelay.delayTime.setValueAtTime(0.085, ctx.currentTime);
            const hallFilter = ctx.createBiquadFilter();
            hallFilter.type = 'bandpass';
            hallFilter.frequency.setValueAtTime(1350, ctx.currentTime);
            hallFilter.Q.setValueAtTime(0.85, ctx.currentTime);
            const hallGain = ctx.createGain();
            hallGain.gain.setValueAtTime(0.085, ctx.currentTime);

            source.connect(highpass);
            highpass.connect(warmLowMid);
            warmLowMid.connect(presence);
            presence.connect(voiceGain);
            voiceGain.connect(ctx.destination);

            voiceGain.connect(hallDelay);
            hallDelay.connect(hallFilter);
            hallFilter.connect(hallGain);
            hallGain.connect(ctx.destination);

            source.onended = () => {
              if (this.activeVoiceSource === source) {
                this.activeVoiceSource = null;
              }
              resolve();
            };
            source.start(0);
          });
          return;
        }
      } catch {
        // Fallback to HTMLAudioElement below if Web Audio decode fails
      }
    }

    await new Promise<void>((resolve) => {
      const audio = new Audio(`data:audio/wav;base64,${base64Wav}`);
      audio.volume = Math.max(0, Math.min(1, volume));
      this.activeHtmlAudio = audio;
      audio.onended = () => {
        if (this.activeHtmlAudio === audio) this.activeHtmlAudio = null;
        resolve();
      };
      audio.onerror = () => {
        if (this.activeHtmlAudio === audio) this.activeHtmlAudio = null;
        resolve();
      };
      void audio.play().catch(() => resolve());
    });
  }

  private async processQueue(): Promise<void> {
    if (this.isProcessingQueue) return;
    this.isProcessingQueue = true;

    try {
      while (this.playbackQueue.length > 0) {
        const item = this.playbackQueue.shift()!;
        const { settings } = item;
        const normalizedMsg = normalizeAnnouncementScript(item.message);
        const voicePersona: VoiceStudioPersona = settings.voicePersona || 'Zephyr';
        const cacheKey = this.buildCacheKey(normalizedMsg, voicePersona);

        // Fetch from RAM / IndexedDB / Voice Studio server in parallel with the station chime
        const studioPromise = this.getOrFetchStudioWav(normalizedMsg, voicePersona, 'urgent');

        if (settings.bellEnabled) {
          await this.playServiceBell(settings.volume);
        }

        const { wav: studioWav, cached, reason } = await studioPromise;

        if (studioWav) {
          await this.playStudioWav(cacheKey, studioWav, settings.volume);
          if (settings.transitionSoundEnabled) {
            this.playTransitionChime(settings.volume);
          }
          item.resolve({ played: true, engine: 'voicestudio', cached });
        } else {
          // NEVER switch to robotic browser speechSynthesis (inconsistent & spells names wrong).
          // Keep audio quality consistent by playing clean airport chime only.
          if (settings.transitionSoundEnabled) {
            this.playTransitionChime(settings.volume);
          }
          item.resolve({ played: true, engine: 'chime-only', cached: false, reason });
        }
      }
    } finally {
      this.isProcessingQueue = false;
    }
  }

  public announceEvent(
    eventId: string,
    message: string,
    settings: AudioSettings,
    force = false,
  ): Promise<AnnouncementEngineResult> {
    if (!settings.activated || !settings.announcementEnabled) {
      return Promise.resolve({ played: false, engine: 'skipped' });
    }
    if (!force && this.seenEventIds.has(eventId)) {
      return Promise.resolve({ played: false, engine: 'skipped' });
    }

    this.seenEventIds.add(eventId);
    if (this.seenEventIds.size > 120) {
      const oldest = this.seenEventIds.values().next().value;
      if (oldest) this.seenEventIds.delete(oldest);
    }

    if (this.playbackQueue.length >= 2) {
      const dropped = this.playbackQueue.shift();
      dropped?.resolve({ played: false, engine: 'skipped' });
    }

    return new Promise((resolve) => {
      this.playbackQueue.push({ eventId, message, settings, resolve });
      void this.processQueue();
    });
  }

  public markSeenWithoutPlaying(eventId: string): void {
    this.seenEventIds.add(eventId);
  }
}

export const announcementEngine = new AnnouncementAudioEngine();
