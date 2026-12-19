import { GoogleGenAI } from '@google/genai/web';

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
const MAX_CACHE_ENTRIES = 60;

export function formatNaturalStationAnnouncement(smtName: string): string {
  const cleanName = smtName.trim() || 'petugas SMT';
  return `Kepada ${cleanName}, agar bersiap untuk menyambut customer di entrance utama.`;
}

/**
 * Adds gentle conversational pause pacing for natural Indonesian airport PA delivery.
 */
function shapeIndonesianAirportScript(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  // Ensure soft natural breathing pause right after "Kepada [Nama],"
  return trimmed.replace(/^(Kepada\s+[^,]+),?\s+(agar\s+)/i, '$1, ... $2');
}

const AIRPORT_PA_STYLE =
  'Speak like a real, warm, experienced female airport public address announcer at Soekarno-Hatta International Airport Terminal 3 in Indonesia. Native Indonesian pronunciation with soft natural vowels, gentle smiling warmth, poised hospitality tone, unhurried steady tempo, natural breath pauses at commas, relaxed human intonation, NOT robotic, NOT news-anchor stiff, NOT monotone.';

export async function synthesizeVoiceStudioAnnouncement(params: {
  text: string;
  voice?: string;
}): Promise<
  | { ok: true; audioBase64: string; mimeType: string; cached: boolean; modelUsed: string }
  | { ok: false; status: number; error: string }
> {
  const cleanText = params.text.trim().slice(0, 280);
  if (!cleanText) {
    return { ok: false, status: 400, error: 'Teks pengumuman tidak boleh kosong.' };
  }

  const voiceName: StudioVoiceId =
    params.voice && VALID_VOICES.has(params.voice as StudioVoiceId)
      ? (params.voice as StudioVoiceId)
      : 'Zephyr';

  const cacheKey = `${voiceName}::v2::${cleanText}`;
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

  const client = getAudioAiClient();
  if (!client) {
    return {
      ok: false,
      status: 503,
      error: 'GEMINI_API_KEY belum terkonfigurasi di server untuk Voice Studio.',
    };
  }

  const shapedScript = shapeIndonesianAirportScript(cleanText);
  const attempts: Array<{ model: string; input: unknown; speech_config: unknown }> = [
    {
      model: 'gemini-3.8-flash-tts',
      input: [
        {
          type: 'text',
          text: shapedScript,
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
    {
      model: 'gemini-3.8-flash-lite-tts',
      input: [
        {
          type: 'text',
          text: cleanText,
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
  ];

  let lastError = 'Gagal menghasilkan audio Voice Studio.';
  for (const attempt of attempts) {
    try {
      const interaction = await client.interactions.create({
        model: attempt.model,
        input: attempt.input as never,
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: attempt.speech_config as never,
        },
        store: false,
      });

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
      lastError = err instanceof Error ? err.message : lastError;
    }
  }

  return { ok: false, status: 502, error: lastError };
}
