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

class AnnouncementAudioEngine {
  private audioCtx: AudioContext | null = null;
  private lastAnnouncedEventId: string | null = null;
  private clientWavCache = new Map<string, string>();
  private activeVoiceSource: AudioBufferSourceNode | null = null;
  private activeHtmlAudio: HTMLAudioElement | null = null;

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
      void this.audioCtx.resume();
    }
    return this.audioCtx;
  }

  public async activate(): Promise<boolean> {
    if (typeof window === 'undefined') return false;
    try {
      const ctx = this.ensureAudioContext();
      if (ctx && ctx.state === 'suspended') {
        await ctx.resume();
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

        // Subtle airport/station concourse echo bus
        const masterGain = ctx.createGain();
        masterGain.gain.setValueAtTime(1, now);
        masterGain.connect(ctx.destination);

        const echoDelay = ctx.createDelay(1.0);
        echoDelay.delayTime.setValueAtTime(0.18, now);
        const echoFilter = ctx.createBiquadFilter();
        echoFilter.type = 'lowpass';
        echoFilter.frequency.setValueAtTime(1900, now);
        const echoFeedback = ctx.createGain();
        echoFeedback.gain.setValueAtTime(0.26, now);

        echoDelay.connect(echoFilter);
        echoFilter.connect(echoFeedback);
        echoFeedback.connect(echoDelay);
        echoFilter.connect(masterGain);

        const notes = [
          { freq: 659.25, start: 0.0, duration: 0.55 },   // E5
          { freq: 830.61, start: 0.24, duration: 0.55 },  // G#5
          { freq: 987.77, start: 0.48, duration: 0.62 },  // B5
          { freq: 1318.51, start: 0.72, duration: 1.05 }, // E6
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
          fundamental.stop(now + n.start + n.duration + 0.12);
          harmonic2.stop(now + n.start + n.duration + 0.12);
          harmonic3.stop(now + n.start + n.duration + 0.12);
        }

        window.setTimeout(resolve, 1650);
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
   */
  private async playStudioWavBase64(base64Wav: string, volume: number): Promise<void> {
    this.stopCurrentVoicePlayback();

    const ctx = this.ensureAudioContext();
    if (ctx) {
      try {
        const binary = atob(base64Wav);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }
        const audioBuffer = await ctx.decodeAudioData(bytes.buffer.slice(0));

        await new Promise<void>((resolve) => {
          const source = ctx.createBufferSource();
          source.buffer = audioBuffer;
          this.activeVoiceSource = source;

          const voiceGain = ctx.createGain();
          voiceGain.gain.setValueAtTime(Math.max(0.1, Math.min(1.3, volume * 1.08)), ctx.currentTime);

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

          // Subtle terminal concourse ambiance (light 85ms echo so voice blends naturally with the chime)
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
          source.start();
        });
        return;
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

  public async announceEvent(
    eventId: string,
    message: string,
    settings: AudioSettings,
    force = false,
  ): Promise<{ played: boolean; engine: 'voicestudio' | 'fallback' | 'skipped' }> {
    if (!settings.activated || !settings.announcementEnabled) {
      return { played: false, engine: 'skipped' };
    }
    if (!force && this.lastAnnouncedEventId === eventId) {
      return { played: false, engine: 'skipped' };
    }

    this.lastAnnouncedEventId = eventId;

    // Fetch/cache natural Voice Studio WAV in parallel while playing the station chime
    const voicePersona: VoiceStudioPersona = settings.voicePersona || 'Zephyr';
    const cacheKey = `${voicePersona}::${message}`;
    const studioPromise = (async (): Promise<string | null> => {
      const cached = this.clientWavCache.get(cacheKey);
      if (cached) return cached;
      try {
        const res = await apiSynthesizeVoiceOver(message, voicePersona);
        if (res.ok && res.audioBase64) {
          if (this.clientWavCache.size >= 40) {
            const first = this.clientWavCache.keys().next().value;
            if (first) this.clientWavCache.delete(first);
          }
          this.clientWavCache.set(cacheKey, res.audioBase64);
          return res.audioBase64;
        }
      } catch {
        // Fallback below if Voice Studio API is unavailable
      }
      return null;
    })();

    if (settings.bellEnabled) {
      await this.playServiceBell(settings.volume);
    }

    const studioWav = await studioPromise;
    let engine: 'voicestudio' | 'fallback' = 'voicestudio';

    if (studioWav) {
      await this.playStudioWavBase64(studioWav, settings.volume);
    } else {
      engine = 'fallback';
      await this.speakFallbackIndonesian(message, settings.volume);
    }

    if (settings.transitionSoundEnabled) {
      this.playTransitionChime(settings.volume);
    }

    return { played: true, engine };
  }

  public markSeenWithoutPlaying(eventId: string): void {
    this.lastAnnouncedEventId = eventId;
  }
}

export const announcementEngine = new AnnouncementAudioEngine();
