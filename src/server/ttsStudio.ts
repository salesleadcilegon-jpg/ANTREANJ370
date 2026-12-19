import { GoogleGenAI } from '@google/genai/web';
import {
  buildStationAnnouncementText,
  normalizeAnnouncementScript,
} from '../utils/voiceText';

export type StudioVoiceId = 'Kore' | 'Zephyr' | 'Puck' | 'Charon' | 'Fenrir';

const VALID_VOICES = new Set<StudioVoiceId>(['Kore', 'Zephyr', 'Puck', 'Charon', 'Fenrir']);

// Module-scope v1beta audio client per Gemini Speech & Audio guidelines (pure-ESM entry for Vercel)
let audioAiSingleton: GoogleGenAI | null = null;

function getAudioAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  if (!audioAiSingleton) {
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

interface CachedTtsEntry {
  audioBase64: string;
  mimeType: string;
  modelUsed: string;
}

const ttsAudioCache = new Map<string, CachedTtsEntry>();
const MAX_CACHE_ENTRIES = 200;
let rateLimitedUntilMs = 0;
const RATE_LIMIT_COOLDOWN_MS = 10 * 60 * 1000;
const QUOTA_EXCEEDED_MESSAGE =
  'Kuota Voice Studio harian sudah habis (Free Tier: 10 permintaan/hari). Bel bandara tetap diputar agar suara konsisten tanpa suara AI kaku.';

export function formatNaturalStationAnnouncement(smtName: string): string {
  return buildStationAnnouncementText(smtName);
}

const AIRPORT_PA_STYLE =
  'Clear, warm, natural Indonesian female airport announcer at Soekarno-Hatta Terminal 3. Native Indonesian pronunciation with crisp vowels and natural word stress. Pronounce every Indonesian name smoothly as whole words, NEVER spell out individual letters. Calm, smiling hospitality tone, steady unhurried pace, gentle pause at the comma.';

export async function synthesizeVoiceStudioAnnouncement(params: {
  text: string;
  voice?: string;
}): Promise<
  | { ok: true; audioBase64: string; mimeType: string; cached: boolean; modelUsed: string }
  | { ok: false; status: number; error: string }
> {
  const normalizedText = normalizeAnnouncementScript(params.text).slice(0, 280);
  if (!normalizedText) {
    return { ok: false, status: 400, error: 'Teks pengumuman tidak boleh kosong.' };
  }

  const voiceName: StudioVoiceId =
    params.voice && VALID_VOICES.has(params.voice as StudioVoiceId)
      ? (params.voice as StudioVoiceId)
      : 'Zephyr';

  const cacheKey = `${voiceName}::v3::${normalizedText}`;
  const hit = ttsAudioCache.get(cacheKey);
  if (hit) {
    return {
      ok: true,
      audioBase64: hit.audioBase64,
      mimeType: hit.mimeType,
      cached: true,
      modelUsed: hit.modelUsed,
    };
  }

  if (Date.now() < rateLimitedUntilMs) {
    return {
      ok: false,
      status: 429,
      error: QUOTA_EXCEEDED_MESSAGE,
    };
  }

  const client = getAudioAiClient();
  if (!client) {
    return {
      ok: false,
      status: 503,
      error: 'GEMINI_API_KEY belum terkonfigurasi di server untuk Voice Studio.',
    };
  }

  // Primary: gemini-3.8-flash-lite-tts with explicit language: 'id-ID' for low latency
  // and consistent Indonesian pronunciation (never spells names as English acronyms).
  const attempts: Array<{ model: string; input: unknown; speech_config: unknown }> = [
    {
      model: 'gemini-3.8-flash-lite-tts',
      input: [
        {
          type: 'text',
          text: normalizedText,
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
          voice: voiceName,
        },
      ],
    },
    {
      model: 'gemini-3.8-flash-tts',
      input: [
        {
          type: 'text',
          text: normalizedText,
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
            voice: voiceName,
          },
        ],
      },
    },
  ];

  let lastError = 'Gagal menghasilkan audio Voice Studio.';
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
        } as never
      );

      const audio = interaction.output_audio;
      if (!audio?.data) {
        lastError = `Voice Studio (${attempt.model}) tidak mengembalikan data audio.`;
        continue;
      }

      const mimeType = audio.mime_type || 'audio/wav';
      if (ttsAudioCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = ttsAudioCache.keys().next().value;
        if (oldestKey) ttsAudioCache.delete(oldestKey);
      }
      ttsAudioCache.set(cacheKey, {
        audioBase64: audio.data,
        mimeType,
        modelUsed: attempt.model,
      });

      return {
        ok: true,
        audioBase64: audio.data,
        mimeType,
        cached: false,
        modelUsed: attempt.model,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : lastError;
      lastError = msg;
      // Fail fast on quota exhaustion or invalid credentials so audio never stalls
      if (/429|rate limit|resource_exhausted|quota/i.test(msg)) {
        rateLimitedUntilMs = Date.now() + RATE_LIMIT_COOLDOWN_MS;
        return {
          ok: false,
          status: 429,
          error: QUOTA_EXCEEDED_MESSAGE,
        };
      }
      if (/403|permission_denied|api_key_invalid|401/i.test(msg)) {
        return {
          ok: false,
          status: 403,
          error: 'API Key Voice Studio tidak valid atau ditolak server.',
        };
      }
    }
  }

  return { ok: false, status: 502, error: lastError };
}
