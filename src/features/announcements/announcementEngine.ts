import { apiSynthesizeVoiceOver, type StudioVoiceId } from '../../services/apiClient';
import {
  buildStationAnnouncementText,
  normalizeAnnouncementScript,
} from '../../utils/voiceText';

export type VoiceStudioPersona = StudioVoiceId;

export interface AudioSettings {
  activated: boolean;
  announcementEnabled: boolean;
  bellEnabled: boolean;
  transitionSoundEnabled: boolean;
  volume: number; // 0 to 1
  voicePersona: VoiceStudioPersona;
}

const AUDIO_PREFS_KEY = 'buddy_queue_audio_prefs_v1';
const IDB_NAME = 'buddy_queue_tts_edge_v1';
const IDB_STORE = 'mp3s';
const IDB_VERSION = 1;

function normalizeVoicePersona(raw: unknown): VoiceStudioPersona {
  if (typeof raw === 'string') {
    const lower = raw.trim().toLowerCase();
    if (lower === 'cartesia-galang' || lower === 'galang' || lower === 'galangid') {
      return 'cartesia-galang';
    }
    if (lower === 'cartesia-siti' || lower === 'siti' || lower === 'sitiid') {
      return 'cartesia-siti';
    }
    if (lower === 'id-id-ardineural' || lower === 'ardi' || lower === 'puck') {
      return 'id-ID-ArdiNeural';
    }
  }
  return 'id-ID-GadisNeural';
}

export function loadSavedAudioPrefs(): Omit<AudioSettings, 'activated'> {
  const defaults: Omit<AudioSettings, 'activated'> = {
    announcementEnabled: true,
    bellEnabled: true,
    transitionSoundEnabled: true,
    volume: 0.85,
    voicePersona: 'id-ID-GadisNeural',
  };
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(AUDIO_PREFS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<Omit<AudioSettings, 'activated'>>;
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
      voicePersona: normalizeVoicePersona(parsed.voicePersona),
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

// Persistent IndexedDB cache for Edge TTS MP3 buffers (0ms instant replay across reloads)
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

async function idbGetMp3(key: string): Promise<ArrayBuffer | null> {
  const db = await openTtsDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => {
        const val = req.result;
        if (val instanceof ArrayBuffer && val.byteLength > 0) {
          resolve(val);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbPutMp3(key: string, mp3Buffer: ArrayBuffer): Promise<void> {
  const db = await openTtsDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(mp3Buffer.slice(0), key);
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

interface FetchMp3Outcome {
  mp3: ArrayBuffer | null;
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
  private clientMp3Cache = new Map<string, ArrayBuffer>();
  private decodedBufferCache = new Map<string, AudioBuffer>();
  private inFlightFetches = new Map<
    string,
    Promise<{ mp3: ArrayBuffer | null; cached: boolean; reason?: string }>
  >();
  private activeVoiceSource: AudioBufferSourceNode | null = null;
  private activeHtmlAudio: HTMLAudioElement | null = null;
  private activeObjectUrl: string | null = null;
  private playbackQueue: QueuedAnnouncement[] = [];
  private isProcessingQueue = false;
  private isPrewarming = false;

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
    return `${normalizeVoicePersona(voicePersona)}::edge-mp3::${normalized}`;
  }

  private async fetchWithTimeout(
    normalizedMessage: string,
    voicePersona: VoiceStudioPersona,
    timeoutMs: number,
  ): Promise<FetchMp3Outcome> {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: normalizedMessage,
          voice: normalizeVoicePersona(voicePersona),
        }),
        signal: controller.signal,
      });

      if (resp.ok) {
        const contentType = resp.headers.get('Content-Type') || '';
        if (contentType.includes('audio/')) {
          const mp3 = await resp.arrayBuffer();
          if (mp3.byteLength > 0) {
            return { mp3, status: resp.status };
          }
        }
        return {
          mp3: null,
          status: resp.status,
          error: 'Server tidak mengembalikan audio MP3 yang valid.',
        };
      }

      const errData = (await resp.json().catch(() => ({}))) as { error?: string };
      return {
        mp3: null,
        status: resp.status,
        error: errData.error || `Request TTS gagal (${resp.status}).`,
        nonRetryable:
          resp.status === 400 ||
          resp.status === 401 ||
          resp.status === 403 ||
          resp.status === 503,
      };
    } catch {
      return { mp3: null, status: 0, error: 'Koneksi Edge TTS timeout atau terputus.' };
    } finally {
      window.clearTimeout(timer);
    }
  }

  private async getOrFetchMp3(
    rawMessage: string,
    voicePersona: VoiceStudioPersona,
  ): Promise<{ mp3: ArrayBuffer | null; cached: boolean; reason?: string }> {
    const normalizedMsg = normalizeAnnouncementScript(rawMessage);
    if (!normalizedMsg) return { mp3: null, cached: false };
    const voice = normalizeVoicePersona(voicePersona);
    const key = this.buildCacheKey(normalizedMsg, voice);

    // 1. RAM cache (instant 0ms)
    const memCached = this.clientMp3Cache.get(key);
    if (memCached) return { mp3: memCached, cached: true };

    // 2. Deduplicate concurrent fetches
    const existingFlight = this.inFlightFetches.get(key);
    if (existingFlight) return existingFlight;

    const task = (async (): Promise<{ mp3: ArrayBuffer | null; cached: boolean; reason?: string }> => {
      // 3. Persistent IndexedDB cache (0ms reload & offline survival)
      const idbCached = await idbGetMp3(key);
      if (idbCached) {
        this.rememberMp3(key, idbCached, false);
        void this.decodeAndCacheBuffer(key, idbCached);
        return { mp3: idbCached, cached: true };
      }

      // 4. Unlimited Microsoft Edge TTS MP3 endpoint (/api/tts)
      const timeouts = [10000, 14000];
      let lastReason: string | undefined;

      for (let i = 0; i < timeouts.length; i++) {
        const outcome = await this.fetchWithTimeout(normalizedMsg, voice, timeouts[i]);
        if (outcome.mp3) {
          this.rememberMp3(key, outcome.mp3, true);
          void this.decodeAndCacheBuffer(key, outcome.mp3);
          return { mp3: outcome.mp3, cached: false };
        }
        lastReason = outcome.error;
        if (outcome.nonRetryable) {
          return { mp3: null, cached: false, reason: lastReason };
        }
        if (i < timeouts.length - 1) {
          await delayMs(350);
        }
      }

      try {
        const lastChance = await apiSynthesizeVoiceOver(normalizedMsg, voice);
        if (lastChance.ok && lastChance.audioBuffer.byteLength > 0) {
          this.rememberMp3(key, lastChance.audioBuffer, true);
          void this.decodeAndCacheBuffer(key, lastChance.audioBuffer);
          return { mp3: lastChance.audioBuffer, cached: false };
        }
      } catch (err) {
        if (err instanceof Error && err.message) {
          lastReason = err.message;
        }
      }

      return { mp3: null, cached: false, reason: lastReason };
    })().finally(() => {
      this.inFlightFetches.delete(key);
    });

    this.inFlightFetches.set(key, task);
    return task;
  }

  private rememberMp3(key: string, mp3: ArrayBuffer, persistIdb: boolean): void {
    if (this.clientMp3Cache.size >= 200) {
      const first = this.clientMp3Cache.keys().next().value;
      if (first) {
        this.clientMp3Cache.delete(first);
        this.decodedBufferCache.delete(first);
      }
    }
    this.clientMp3Cache.set(key, mp3);
    if (persistIdb) {
      void idbPutMp3(key, mp3);
    }
  }

  private async decodeAndCacheBuffer(
    cacheKey: string,
    mp3Buffer: ArrayBuffer,
  ): Promise<AudioBuffer | null> {
    const existing = this.decodedBufferCache.get(cacheKey);
    if (existing) return existing;
    const ctx = this.ensureAudioContext();
    if (!ctx) return null;
    try {
      const audioBuffer = await ctx.decodeAudioData(mp3Buffer.slice(0));
      this.decodedBufferCache.set(cacheKey, audioBuffer);
      return audioBuffer;
    } catch {
      return null;
    }
  }

  /**
   * Gently pre-warms upcoming SMT announcement MP3s so calls play instantaneously (0ms).
   * Safe with unlimited Microsoft Edge TTS (no 10x/day cap).
   */
  public async prewarmUpcoming(
    smtNames: string[],
    voicePersona: VoiceStudioPersona,
  ): Promise<void> {
    if (typeof window === 'undefined' || this.isPrewarming) return;
    const uniqueNames = Array.from(
      new Set(smtNames.map((n) => n.trim()).filter(Boolean)),
    ).slice(0, 5);
    if (uniqueNames.length === 0) return;

    this.isPrewarming = true;
    try {
      const voice = normalizeVoicePersona(voicePersona);
      for (const name of uniqueNames) {
        const msg = buildStationAnnouncementText(name);
        const key = this.buildCacheKey(msg, voice);
        if (!this.clientMp3Cache.has(key)) {
          const res = await this.getOrFetchMp3(msg, voice);
          // Stop background pre-warming immediately if provider reports missing key
          if (!res.mp3 && res.reason && /CARTESIA_API_KEY|belum diatur/i.test(res.reason)) {
            break;
          }
          await delayMs(200);
        } else if (!this.decodedBufferCache.has(key)) {
          const mp3 = this.clientMp3Cache.get(key);
          if (mp3) await this.decodeAndCacheBuffer(key, mp3);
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
          { freq: 659.25, start: 0.0, duration: 0.48 },
          { freq: 830.61, start: 0.2, duration: 0.48 },
          { freq: 987.77, start: 0.4, duration: 0.54 },
          { freq: 1318.51, start: 0.6, duration: 0.88 },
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
    if (this.activeObjectUrl) {
      try {
        URL.revokeObjectURL(this.activeObjectUrl);
      } catch {
        // Ignore
      }
      this.activeObjectUrl = null;
    }
  }

  private async playMp3Buffer(
    cacheKey: string,
    mp3Buffer: ArrayBuffer,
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
          (await this.decodeAndCacheBuffer(cacheKey, mp3Buffer));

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

            // Warm Indonesian airport PA broadcast EQ
            const highpass = ctx.createBiquadFilter();
            highpass.type = 'highpass';
            highpass.frequency.setValueAtTime(105, ctx.currentTime);
            highpass.Q.setValueAtTime(0.7, ctx.currentTime);

            const warmLowMid = ctx.createBiquadFilter();
            warmLowMid.type = 'peaking';
            warmLowMid.frequency.setValueAtTime(240, ctx.currentTime);
            warmLowMid.Q.setValueAtTime(1.1, ctx.currentTime);
            warmLowMid.gain.setValueAtTime(2.0, ctx.currentTime);

            const presence = ctx.createBiquadFilter();
            presence.type = 'peaking';
            presence.frequency.setValueAtTime(3100, ctx.currentTime);
            presence.Q.setValueAtTime(1.2, ctx.currentTime);
            presence.gain.setValueAtTime(1.6, ctx.currentTime);

            const hallDelay = ctx.createDelay(0.5);
            hallDelay.delayTime.setValueAtTime(0.085, ctx.currentTime);
            const hallFilter = ctx.createBiquadFilter();
            hallFilter.type = 'bandpass';
            hallFilter.frequency.setValueAtTime(1350, ctx.currentTime);
            hallFilter.Q.setValueAtTime(0.85, ctx.currentTime);
            const hallGain = ctx.createGain();
            hallGain.gain.setValueAtTime(0.075, ctx.currentTime);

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
        // Fallback to HTMLAudioElement MP3 Blob URL below
      }
    }

    await new Promise<void>((resolve) => {
      const blob = new Blob([mp3Buffer.slice(0)], { type: 'audio/mpeg' });
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.volume = Math.max(0, Math.min(1, volume));
      this.activeHtmlAudio = audio;
      this.activeObjectUrl = url;
      const cleanup = () => {
        if (this.activeHtmlAudio === audio) this.activeHtmlAudio = null;
        if (this.activeObjectUrl === url) {
          URL.revokeObjectURL(url);
          this.activeObjectUrl = null;
        }
        resolve();
      };
      audio.onended = cleanup;
      audio.onerror = cleanup;
      void audio.play().catch(cleanup);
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
        const voicePersona = normalizeVoicePersona(settings.voicePersona);
        const cacheKey = this.buildCacheKey(normalizedMsg, voicePersona);

        // Fetch MP3 from RAM / IndexedDB / Edge TTS server in parallel with the station chime
        const mp3Promise = this.getOrFetchMp3(normalizedMsg, voicePersona);

        if (settings.bellEnabled) {
          await this.playServiceBell(settings.volume);
        }

        const { mp3, cached, reason } = await mp3Promise;

        if (mp3) {
          await this.playMp3Buffer(cacheKey, mp3, settings.volume);
          if (settings.transitionSoundEnabled) {
            this.playTransitionChime(settings.volume);
          }
          item.resolve({ played: true, engine: 'voicestudio', cached });
        } else {
          // Never switch to robotic browser speechSynthesis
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
