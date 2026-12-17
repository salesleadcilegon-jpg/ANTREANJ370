import { GoogleGenAI } from '@google/genai/web';

export type StudioVoiceId = 'Kore' | 'Zephyr' | 'Puck' | 'Charon' | 'Fenrir';

const VALID_VOICES = new Set<StudioVoiceId>(['Kore', 'Zephyr', 'Puck', 'Charon', 'Fenrir']);

// Module-scope v1beta audio client per Gemini Speech & Audio guidelines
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
}

const ttsAudioCache = new Map<string, CachedTtsEntry>();
const MAX_CACHE_ENTRIES = 50;

export function formatNaturalStationAnnouncement(smtName: string): string {
  const cleanName = smtName.trim() || 'petugas SMT';
  return `Kepada ${cleanName}, agar bersiap untuk menyambut customer di entrance utama.`;
}

export async function synthesizeVoiceStudioAnnouncement(params: {
  text: string;
  voice?: string;
}): Promise<{ ok: true; audioBase64: string; mimeType: string; cached: boolean } | { ok: false; status: number; error: string }> {
  const cleanText = params.text.trim().slice(0, 280);
  if (!cleanText) {
    return { ok: false, status: 400, error: 'Teks pengumuman tidak boleh kosong.' };
  }

  const voiceName: StudioVoiceId =
    params.voice && VALID_VOICES.has(params.voice as StudioVoiceId)
      ? (params.voice as StudioVoiceId)
      : 'Kore';

  const cacheKey = `${voiceName}::${cleanText}`;
  const hit = ttsAudioCache.get(cacheKey);
  if (hit) {
    return { ok: true, audioBase64: hit.audioBase64, mimeType: hit.mimeType, cached: true };
  }

  const client = getAudioAiClient();
  if (!client) {
    return {
      ok: false,
      status: 503,
      error: 'GEMINI_API_KEY belum terkonfigurasi di server untuk Voice Studio.',
    };
  }

  try {
    const interaction = await client.interactions.create({
      model: 'gemini-3.8-flash-lite-tts',
      input: [
        {
          type: 'text',
          text: cleanText,
          annotations: [
            {
              type: 'speech_metadata',
              style:
                'Warm, natural, friendly Indonesian airport and train station female announcer voice, fluent native Indonesian pronunciation, calm unhurried cadence, hospitality showroom PA style',
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            language: 'id-ID',
            voice: voiceName,
          },
        ],
      },
      store: false,
    });

    const audio = interaction.output_audio;
    if (!audio?.data) {
      return {
        ok: false,
        status: 502,
        error: 'Voice Studio tidak mengembalikan data audio.',
      };
    }

    const mimeType = audio.mime_type || 'audio/wav';
    if (ttsAudioCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = ttsAudioCache.keys().next().value;
      if (oldestKey) ttsAudioCache.delete(oldestKey);
    }
    ttsAudioCache.set(cacheKey, { audioBase64: audio.data, mimeType });

    return { ok: true, audioBase64: audio.data, mimeType, cached: false };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Gagal menghasilkan audio Voice Studio.';
    return { ok: false, status: 502, error: message };
  }
}
