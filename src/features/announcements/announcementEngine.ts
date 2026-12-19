import { apiSynthesizeVoiceOver } from '../../services/apiClient';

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

interface QueuedAnnouncement {
  eventId: string;
  message: string;
  settings: AudioSettings;
  resolve: (result: { played: boolean; engine: 'voicestudio' | 'fallback' | 'skipped' }) => void;
}

class AnnouncementAudioEngine {
  private audioCtx: AudioContext | null = null;
  private seenEventIds = new Set<string>();
  private clientWavCache = new Map<string, string>();
  private decodedBufferCache = new Map<string, AudioBuffer>();
  private inFlightFetches = new Map<string, Promise<string | null>>();
  private activeVoiceSource: AudioBufferSourceNode | null = null;
  private activeHtmlAudio: HTMLAudioElement | null = null;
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
      if (this.isSpeechSupported()) {
        window.speechSynthesis.getVoices();
      }
      return true;
    } catch {
      return false;
    }
  }

  public isSpeechSupported(): boolean {
    return typeof window !== 'undefined' && 'speechSynthesis' in window;
  }

  private buildCacheKey(message: string, voicePersona: VoiceStudioPersona): string {
    return `${voicePersona}::${message.trim()}`;
  }

  private async fetchWithTimeout(
    message: string,
    voicePersona: VoiceStudioPersona,
    timeoutMs: number,
  ): Promise<string | null> {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      // Call fetch directly with AbortController so stalled requests never hang playback
      const resp = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: message, voice: voicePersona }),
        signal: controller.signal,
      });
      if (!resp.ok) return null;
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        audioBase64?: string;
      };
      return data.ok && data.audioBase64 ? data.audioBase64 : null;
    } catch {
      return null;
    } finally {
      window.clearTimeout(timer);
    }
  }

  private async getOrFetchStudioWav(
    message: string,
    voicePersona: VoiceStudioPersona,
  ): Promise<string | null> {
    const cleanMsg = message.trim();
    const key = this.buildCacheKey(cleanMsg, voicePersona);

    const cached = this.clientWavCache.get(key);
    if (cached) return cached;

    const existingFlight = this.inFlightFetches.get(key);
    if (existingFlight) return existingFlight;

    const task = (async (): Promise<string | null> => {
      // Attempt 1 (fast path 6.5s timeout), then Attempt 2 (retry once up to 8s) for reliability
      let audioBase64 = await this.fetchWithTimeout(cleanMsg, voicePersona, 6500);
      if (!audioBase64) {
        audioBase64 = await this.fetchWithTimeout(cleanMsg, voicePersona, 8000);
      }
      if (!audioBase64) {
        try {
          const fallbackRes = await apiSynthesizeVoiceOver(cleanMsg, voicePersona);
          if (fallbackRes.ok && fallbackRes.audioBase64) {
            audioBase64 = fallbackRes.audioBase64;
          }
        } catch {
          // Will fall back to Web Speech only if server TTS truly failed
        }
      }

      if (audioBase64) {
        if (this.clientWavCache.size >= 48) {
          const first = this.clientWavCache.keys().next().value;
          if (first) {
            this.clientWavCache.delete(first);
            this.decodedBufferCache.delete(first);
          }
        }
        this.clientWavCache.set(key, audioBase64);
        // Pre-decode AudioBuffer into RAM immediately for zero-latency playback
        void this.decodeAndCacheBuffer(key, audioBase64);
      }
      return audioBase64;
    })().finally(() => {
      this.inFlightFetches.delete(key);
    });

    this.inFlightFetches.set(key, task);
    return task;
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
   * Background pre-warmer: fetches and decodes WAV audio for the next upcoming SMTs in queue
   * so pressing "SEDANG BUDDY" triggers instant, natural airport PA announcements with zero delay.
   */
  public async prewarmUpcoming(
    smtNames: string[],
    voicePersona: VoiceStudioPersona,
  ): Promise<void> {
    if (typeof window === 'undefined' || this.isPrewarming) return;
    const uniqueNames = Array.from(
      new Set(smtNames.map((n) => n.trim()).filter(Boolean)),
    ).slice(0, 3);
    if (uniqueNames.length === 0) return;

    this.isPrewarming = true;
    try {
      for (const name of uniqueNames) {
        const msg = `Kepada ${name}, agar bersiap untuk menyambut customer di entrance utama.`;
        const key = this.buildCacheKey(msg, voicePersona);
        if (!this.clientWavCache.has(key)) {
          await this.getOrFetchStudioWav(msg, voicePersona);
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

        // Tighter handoff (~1.35s) so voice begins right as the 4th bell note resonates
        window.setTimeout(resolve, 1350);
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
    if (this.isSpeechSupported()) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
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

  public speakFallbackIndonesian(message: string, volume = 0.85): Promise<void> {
    return new Promise((resolve) => {
      if (!this.isSpeechSupported()) {
        resolve();
        return;
      }
      try {
        const synth = window.speechSynthesis;
        synth.cancel();

        const utterance = new SpeechSynthesisUtterance(message);
        utterance.lang = 'id-ID';
        utterance.rate = 0.94;
        utterance.pitch = 1.02;
        utterance.volume = Math.max(0, Math.min(1, volume));

        const voices = synth.getVoices();
        const preferredVoice =
          voices.find((v) => /google.*indonesia/i.test(v.name)) ??
          voices.find((v) => /gadis|damayanti/i.test(v.name)) ??
          voices.find((v) => v.lang.toLowerCase() === 'id-id') ??
          voices.find((v) => v.lang.toLowerCase().startsWith('id'));
        if (preferredVoice) {
          utterance.voice = preferredVoice;
        }

        utterance.onend = () => resolve();
        utterance.onerror = () => resolve();
        synth.speak(utterance);
      } catch {
        resolve();
      }
    });
  }

  private async processQueue(): Promise<void> {
    if (this.isProcessingQueue) return;
    this.isProcessingQueue = true;

    try {
      while (this.playbackQueue.length > 0) {
        const item = this.playbackQueue.shift()!;
        const { message, settings } = item;
        const voicePersona: VoiceStudioPersona = settings.voicePersona || 'Zephyr';
        const cacheKey = this.buildCacheKey(message, voicePersona);

        // Kick off Voice Studio fetch in parallel with the station chime
        const studioPromise = this.getOrFetchStudioWav(message, voicePersona);

        if (settings.bellEnabled) {
          await this.playServiceBell(settings.volume);
        }

        const studioWav = await studioPromise;
        let engine: 'voicestudio' | 'fallback' = 'voicestudio';

        if (studioWav) {
          await this.playStudioWav(cacheKey, studioWav, settings.volume);
        } else {
          engine = 'fallback';
          await this.speakFallbackIndonesian(message, settings.volume);
        }

        if (settings.transitionSoundEnabled) {
          this.playTransitionChime(settings.volume);
        }

        item.resolve({ played: true, engine });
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
  ): Promise<{ played: boolean; engine: 'voicestudio' | 'fallback' | 'skipped' }> {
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

    // Limit backlog to 2 queued announcements so Display stays snappy & never repeats stale names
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

