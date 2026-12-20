import { GoogleGenAI } from '@google/genai/web';
import { EdgeTTS } from 'node-edge-tts';
import {
  buildStationAnnouncementText,
  normalizeAnnouncementScript,
} from '../utils/voiceText';
import { getWibParts } from '../utils/wibTime';

export type StudioVoiceId = 'gemini-airport' | 'id-ID-GadisNeural' | 'id-ID-ArdiNeural';

export type TtsProvider = 'gemini-studio' | 'edge-tts';

export const DEFAULT_STUDIO_VOICE: StudioVoiceId = 'gemini-airport';
export const MAX_GEMINI_DAILY_CREDITS = 10;

const EDGE_OUTPUT_FORMAT = 'audio-24khz-48kbitrate-mono-mp3';
const AIRPORT_PA_STYLE =
  'Clear, warm, natural Indonesian female airport announcer at Soekarno-Hatta Terminal 3. Native Indonesian pronunciation with crisp vowels and natural word stress. Pronounce every Indonesian name smoothly as whole words, NEVER spell out individual letters. Calm, smiling hospitality tone, steady unhurried pace, gentle pause at the comma.';

let audioAiSingleton: GoogleGenAI | null = null;
let lastKeySignature = '';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  if (!audioAiSingleton || lastKeySignature !== apiKey) {
    lastKeySignature = apiKey;
    audioAiSingleton = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        timeout: 8000,
        retryOptions: {
          attempts: 1,
        },
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return audioAiSingleton;
}

// Daily WIB Gemini credit tracking (max 10/day on Free Tier; auto-falls back to GadisNeural)
let creditDateWib = '';
let geminiCallsUsedToday = 0;
let geminiExhaustedToday = false;

function refreshDailyCreditWindow(): void {
  const today = getWibParts(new Date()).date;
  if (creditDateWib !== today) {
    creditDateWib = today;
    geminiCallsUsedToday = 0;
    geminiExhaustedToday = false;
  }
}

export function getGeminiCreditsRemaining(): number {
  refreshDailyCreditWindow();
  if (geminiExhaustedToday) return 0;
  if (!process.env.GEMINI_API_KEY?.trim()) return 0;
  return Math.max(0, MAX_GEMINI_DAILY_CREDITS - geminiCallsUsedToday);
}

export function resolveStudioVoice(rawVoice?: string): StudioVoiceId {
  const normalized = (rawVoice || '').trim().toLowerCase();
  if (
    normalized === 'id-id-ardineural' ||
    normalized === 'ardi' ||
    normalized === 'puck' ||
    normalized === 'charon' ||
    normalized === 'fenrir'
  ) {
    return 'id-ID-ArdiNeural';
  }
  if (normalized === 'id-id-gadisneural' || normalized === 'gadis') {
    return 'id-ID-GadisNeural';
  }
  if (
    normalized === 'gemini-airport' ||
    normalized === 'bandara' ||
    normalized === 'zephyr' ||
    normalized === 'kore'
  ) {
    return 'gemini-airport';
  }
  return DEFAULT_STUDIO_VOICE;
}

interface CachedAudioEntry {
  audioBuffer: Buffer;
  mimeType: string;
  voiceUsed: StudioVoiceId;
  provider: TtsProvider;
}

const ttsAudioCache = new Map<string, CachedAudioEntry>();
const MAX_CACHE_ENTRIES = 250;

export function formatNaturalStationAnnouncement(smtName: string): string {
  return buildStationAnnouncementText(smtName);
}

function cachePut(key: string, entry: CachedAudioEntry): void {
  if (ttsAudioCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = ttsAudioCache.keys().next().value;
    if (oldestKey) ttsAudioCache.delete(oldestKey);
  }
  ttsAudioCache.set(key, entry);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function synthesizeViaGeminiAirport(
  text: string,
): Promise<
  | { ok: true; audioBuffer: Buffer; mimeType: string }
  | { ok: false; quotaExhausted: boolean; error: string }
> {
  refreshDailyCreditWindow();
  if (geminiExhaustedToday || geminiCallsUsedToday >= MAX_GEMINI_DAILY_CREDITS) {
    return {
      ok: false,
      quotaExhausted: true,
      error: 'Kuota suara Bandara Halus (10x/hari) sudah habis — otomatis beralih ke Gadis.',
    };
  }

  const client = getGeminiClient();
  if (!client) {
    return {
      ok: false,
      quotaExhausted: true,
      error: 'Suara Bandara Halus belum memiliki API Key — otomatis menggunakan Gadis.',
    };
  }

  const attempts: Array<{ model: string; input: unknown; speech_config: unknown }> = [
    {
      model: 'gemini-3.8-flash-lite-tts',
      input: [
        {
          type: 'text',
          text,
          annotations: [
            {
              type: 'speech_metadata',
              style: AIRPORT_PA_STYLE,
            },
          ],
        },
      ],
      speech_config: [
        {
          language: 'id-ID',
          voice: 'Zephyr',
        },
      ],
    },
    {
      model: 'gemini-3.8-flash-tts',
      input: [
        {
          type: 'text',
          text,
          annotations: [
            {
              type: 'speech_metadata',
              speaker: 'Announcer',
              style: AIRPORT_PA_STYLE,
            },
          ],
        },
      ],
      speech_config: {
        speakers: [
          {
            speaker: 'Announcer',
            voice: 'Zephyr',
          },
        ],
      },
    },
  ];

  let lastError = 'Gagal menghasilkan audio Gemini Airport.';
  for (const attempt of attempts) {
    try {
      const interaction = await client.interactions.create(
        {
          model: attempt.model,
          input: attempt.input as never,
          response_format: { type: 'audio' },
          generation_config: {
            speech_config: attempt.speech_config as never,
          },
          store: false,
        },
        {
          retries: { strategy: 'none' },
          timeout_ms: 8000,
        } as never,
      );

      const audio = interaction.output_audio;
      if (!audio?.data) {
        lastError = `Gemini TTS (${attempt.model}) tidak mengembalikan data audio.`;
        continue;
      }

      geminiCallsUsedToday += 1;
      const mimeType = audio.mime_type || 'audio/wav';
      const audioBuffer = Buffer.from(audio.data, 'base64');
      if (audioBuffer.length === 0) {
        lastError = 'Buffer audio Gemini kosong.';
        continue;
      }
      return { ok: true, audioBuffer, mimeType };
    } catch (err) {
      const msg = err instanceof Error ? err.message : lastError;
      lastError = msg;
      if (/429|rate limit|resource_exhausted|quota/i.test(msg)) {
        geminiExhaustedToday = true;
        return {
          ok: false,
          quotaExhausted: true,
          error: 'Kuota suara Bandara Halus (10x/hari) sudah habis — otomatis beralih ke Gadis.',
        };
      }
      if (/403|permission_denied|api_key_invalid|401/i.test(msg)) {
        geminiExhaustedToday = true;
        return {
          ok: false,
          quotaExhausted: true,
          error: 'API Key Gemini ditolak — otomatis beralih ke Gadis.',
        };
      }
    }
  }

  return { ok: false, quotaExhausted: false, error: lastError };
}

async function synthesizeViaEdgeOnce(
  text: string,
  voice: 'id-ID-GadisNeural' | 'id-ID-ArdiNeural',
): Promise<Buffer> {
  const tts = new EdgeTTS({
    voice,
    lang: 'id-ID',
    outputFormat: EDGE_OUTPUT_FORMAT,
    rate: '-4%',
    pitch: '+0Hz',
    timeout: 12000,
  });

  const chunks: Buffer[] = [];
  for await (const chunk of tts.streamAudio(text)) {
    if (Buffer.isBuffer(chunk)) {
      chunks.push(chunk);
    }
  }
  const mp3 = Buffer.concat(chunks);
  if (mp3.length === 0) {
    throw new Error('Microsoft Edge TTS tidak mengembalikan data audio MP3.');
  }
  return mp3;
}

async function synthesizeWithEdgeFallback(
  normalizedText: string,
  voice: 'id-ID-GadisNeural' | 'id-ID-ArdiNeural',
): Promise<
  | { ok: true; audioBuffer: Buffer; mimeType: 'audio/mpeg'; cached: boolean }
  | { ok: false; status: number; error: string }
> {
  const edgeCacheKey = `edge-tts::${voice}::mp3::${normalizedText}`;
  const hit = ttsAudioCache.get(edgeCacheKey);
  if (hit) {
    return { ok: true, audioBuffer: hit.audioBuffer, mimeType: 'audio/mpeg', cached: true };
  }

  let lastError = 'Gagal menghasilkan audio Microsoft Edge TTS.';
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const audioBuffer = await synthesizeViaEdgeOnce(normalizedText, voice);
      cachePut(edgeCacheKey, {
        audioBuffer,
        mimeType: 'audio/mpeg',
        voiceUsed: voice,
        provider: 'edge-tts',
      });
      return { ok: true, audioBuffer, mimeType: 'audio/mpeg', cached: false };
    } catch (err) {
      lastError = err instanceof Error && err.message ? err.message : lastError;
      if (attempt === 0) {
        await sleep(250);
      }
    }
  }

  return {
    ok: false,
    status: 502,
    error: `Koneksi Microsoft Edge TTS bermasalah: ${lastError}`,
  };
}

export async function synthesizeVoiceStudioAnnouncement(params: {
  text: string;
  voice?: string;
}): Promise<
  | {
      ok: true;
      audioBuffer: Buffer;
      mimeType: string;
      cached: boolean;
      voiceUsed: StudioVoiceId;
      provider: TtsProvider;
      fallbackUsed?: 'edge-gadis';
      geminiRemaining?: number;
    }
  | { ok: false; status: number; error: string }
> {
  const normalizedText = normalizeAnnouncementScript(params.text).slice(0, 320);
  if (!normalizedText) {
    return { ok: false, status: 400, error: 'Teks pengumuman tidak boleh kosong.' };
  }

  const requestedVoice = resolveStudioVoice(params.voice);

  if (requestedVoice === 'gemini-airport') {
    const geminiCacheKey = `gemini-studio::gemini-airport::${normalizedText}`;
    const geminiHit = ttsAudioCache.get(geminiCacheKey);
    if (geminiHit) {
      return {
        ok: true,
        audioBuffer: geminiHit.audioBuffer,
        mimeType: geminiHit.mimeType,
        cached: true,
        voiceUsed: 'gemini-airport',
        provider: 'gemini-studio',
        geminiRemaining: getGeminiCreditsRemaining(),
      };
    }

    const geminiRes = await synthesizeViaGeminiAirport(normalizedText);
    if (geminiRes.ok) {
      cachePut(geminiCacheKey, {
        audioBuffer: geminiRes.audioBuffer,
        mimeType: geminiRes.mimeType,
        voiceUsed: 'gemini-airport',
        provider: 'gemini-studio',
      });
      return {
        ok: true,
        audioBuffer: geminiRes.audioBuffer,
        mimeType: geminiRes.mimeType,
        cached: false,
        voiceUsed: 'gemini-airport',
        provider: 'gemini-studio',
        geminiRemaining: getGeminiCreditsRemaining(),
      };
    }

    // Automatically fall back to Microsoft Edge TTS Gadis (id-ID-GadisNeural) — zero delay, zero robotic voice
    const edgeRes = await synthesizeWithEdgeFallback(normalizedText, 'id-ID-GadisNeural');
    if (edgeRes.ok) {
      return {
        ok: true,
        audioBuffer: edgeRes.audioBuffer,
        mimeType: edgeRes.mimeType,
        cached: edgeRes.cached,
        voiceUsed: 'id-ID-GadisNeural',
        provider: 'edge-tts',
        fallbackUsed: 'edge-gadis',
        geminiRemaining: 0,
      };
    }
    return edgeRes;
  }

  const edgeRes = await synthesizeWithEdgeFallback(normalizedText, requestedVoice);
  if (!edgeRes.ok) return edgeRes;

  return {
    ok: true,
    audioBuffer: edgeRes.audioBuffer,
    mimeType: edgeRes.mimeType,
    cached: edgeRes.cached,
    voiceUsed: requestedVoice,
    provider: 'edge-tts',
  };
}
