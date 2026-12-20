import { EdgeTTS } from 'node-edge-tts';
import {
  buildStationAnnouncementText,
  normalizeAnnouncementScript,
} from '../utils/voiceText';

export type StudioVoiceId =
  | 'id-ID-GadisNeural'
  | 'id-ID-ArdiNeural'
  | 'cartesia-galang'
  | 'cartesia-siti';

export type TtsProvider = 'edge-tts' | 'cartesia-sonic';

export const DEFAULT_STUDIO_VOICE: StudioVoiceId = 'id-ID-GadisNeural';

const EDGE_OUTPUT_FORMAT = 'audio-24khz-48kbitrate-mono-mp3';
const CARTESIA_API_BASE = 'https://api.cartesia.ai';
const CARTESIA_API_VERSION = '2026-08-14';
const DEFAULT_CARTESIA_MODEL = 'sonic-3.6';

export function resolveStudioVoice(rawVoice?: string): StudioVoiceId {
  const normalized = (rawVoice || '').trim().toLowerCase();
  if (
    normalized === 'cartesia-galang' ||
    normalized === 'galang' ||
    normalized === 'galangid'
  ) {
    return 'cartesia-galang';
  }
  if (
    normalized === 'cartesia-siti' ||
    normalized === 'siti' ||
    normalized === 'sitiid'
  ) {
    return 'cartesia-siti';
  }
  if (
    normalized === 'id-id-ardineural' ||
    normalized === 'ardi' ||
    normalized === 'puck' ||
    normalized === 'charon' ||
    normalized === 'fenrir'
  ) {
    return 'id-ID-ArdiNeural';
  }
  return 'id-ID-GadisNeural';
}

interface CachedMp3Entry {
  audioBuffer: Buffer;
  mimeType: 'audio/mpeg';
  voiceUsed: StudioVoiceId;
  provider: TtsProvider;
}

const ttsAudioCache = new Map<string, CachedMp3Entry>();
const cartesiaVoiceUuidCache = new Map<'galang' | 'siti', string>();
const MAX_CACHE_ENTRIES = 250;

export function formatNaturalStationAnnouncement(smtName: string): string {
  return buildStationAnnouncementText(smtName);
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

interface CartesiaVoiceItem {
  id?: string;
  name?: string;
  language?: string;
}

function getCartesiaHeaders(apiKey: string, includeJsonContentType = false): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    'X-API-Key': apiKey,
    'Cartesia-Version': CARTESIA_API_VERSION,
  };
  if (includeJsonContentType) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}

async function resolveCartesiaVoiceUuid(
  target: 'galang' | 'siti',
  apiKey: string,
): Promise<string> {
  const envOverride =
    target === 'galang'
      ? process.env.CARTESIA_VOICE_GALANG_ID?.trim()
      : process.env.CARTESIA_VOICE_SITI_ID?.trim();
  if (envOverride) {
    cartesiaVoiceUuidCache.set(target, envOverride);
    return envOverride;
  }

  const cached = cartesiaVoiceUuidCache.get(target);
  if (cached) return cached;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const url = new URL(`${CARTESIA_API_BASE}/voices`);
    url.searchParams.set('limit', '100');
    url.searchParams.set('q', target);

    const resp = await fetch(url.toString(), {
      method: 'GET',
      headers: getCartesiaHeaders(apiKey),
      signal: controller.signal,
    });
    if (!resp.ok) {
      // Fallback: try unfiltered /voices list
      const allResp = await fetch(`${CARTESIA_API_BASE}/voices`, {
        method: 'GET',
        headers: getCartesiaHeaders(apiKey),
        signal: controller.signal,
      });
      if (!allResp.ok) {
        const errBody = await allResp.text().catch(() => '');
        throw new Error(
          `Gagal mengambil daftar suara Cartesia (${allResp.status}): ${errBody.slice(0, 140)}`,
        );
      }
      const rawAll = (await allResp.json()) as CartesiaVoiceItem[] | { data?: CartesiaVoiceItem[] };
      const allList = Array.isArray(rawAll) ? rawAll : Array.isArray(rawAll.data) ? rawAll.data : [];
      const foundAll = pickCartesiaVoiceMatch(allList, target);
      if (foundAll) {
        cartesiaVoiceUuidCache.set(target, foundAll);
        return foundAll;
      }
      throw new Error(
        `Suara Cartesia "${target}" tidak ditemukan di library akun Anda. Isi CARTESIA_VOICE_${target.toUpperCase()}_ID di env server jika memakai ID khusus.`,
      );
    }

    const raw = (await resp.json()) as CartesiaVoiceItem[] | { data?: CartesiaVoiceItem[] };
    const list = Array.isArray(raw) ? raw : Array.isArray(raw.data) ? raw.data : [];
    const matched = pickCartesiaVoiceMatch(list, target);
    if (!matched) {
      throw new Error(
        `Suara Cartesia "${target}" tidak ditemukan. Isi CARTESIA_VOICE_${target.toUpperCase()}_ID di env server.`,
      );
    }
    cartesiaVoiceUuidCache.set(target, matched);
    return matched;
  } finally {
    clearTimeout(timer);
  }
}

function pickCartesiaVoiceMatch(list: CartesiaVoiceItem[], target: 'galang' | 'siti'): string | null {
  const exactIndonesian = list.find((v) => {
    const name = (v.name || '').toLowerCase();
    const lang = (v.language || '').toLowerCase();
    return Boolean(v.id) && lang.startsWith('id') && name.includes(target);
  });
  if (exactIndonesian?.id) return exactIndonesian.id;

  const byName = list.find((v) => {
    const name = (v.name || '').toLowerCase();
    return Boolean(v.id) && name.includes(target);
  });
  return byName?.id ?? null;
}

async function synthesizeViaCartesiaOnce(
  text: string,
  target: 'galang' | 'siti',
  apiKey: string,
): Promise<Buffer> {
  const voiceId = await resolveCartesiaVoiceUuid(target, apiKey);
  const modelId = process.env.CARTESIA_MODEL_ID?.trim() || DEFAULT_CARTESIA_MODEL;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const resp = await fetch(`${CARTESIA_API_BASE}/tts/bytes`, {
      method: 'POST',
      headers: getCartesiaHeaders(apiKey, true),
      body: JSON.stringify({
        model_id: modelId,
        transcript: text,
        language: 'id',
        voice: {
          mode: 'id',
          id: voiceId,
        },
        output_format: {
          container: 'mp3',
          encoding: 'mp3',
          sample_rate: 44100,
        },
      }),
      signal: controller.signal,
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      throw new Error(`Cartesia Sonic error (${resp.status}): ${errText.slice(0, 180)}`);
    }

    const arrayBuf = await resp.arrayBuffer();
    const mp3 = Buffer.from(arrayBuf);
    if (mp3.length === 0) {
      throw new Error('Cartesia Sonic tidak mengembalikan data audio MP3.');
    }
    return mp3;
  } finally {
    clearTimeout(timer);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function synthesizeVoiceStudioAnnouncement(params: {
  text: string;
  voice?: string;
}): Promise<
  | {
      ok: true;
      audioBuffer: Buffer;
      mimeType: 'audio/mpeg';
      cached: boolean;
      voiceUsed: StudioVoiceId;
      provider: TtsProvider;
    }
  | { ok: false; status: number; error: string }
> {
  const normalizedText = normalizeAnnouncementScript(params.text).slice(0, 320);
  if (!normalizedText) {
    return { ok: false, status: 400, error: 'Teks pengumuman tidak boleh kosong.' };
  }

  const voiceUsed = resolveStudioVoice(params.voice);
  const provider: TtsProvider =
    voiceUsed === 'cartesia-galang' || voiceUsed === 'cartesia-siti'
      ? 'cartesia-sonic'
      : 'edge-tts';
  const cacheKey = `${provider}::${voiceUsed}::mp3::${normalizedText}`;

  const hit = ttsAudioCache.get(cacheKey);
  if (hit) {
    return {
      ok: true,
      audioBuffer: hit.audioBuffer,
      mimeType: hit.mimeType,
      cached: true,
      voiceUsed: hit.voiceUsed,
      provider: hit.provider,
    };
  }

  if (provider === 'cartesia-sonic') {
    const apiKey = process.env.CARTESIA_API_KEY?.trim();
    if (!apiKey) {
      const label = voiceUsed === 'cartesia-galang' ? 'Galang' : 'Siti';
      return {
        ok: false,
        status: 503,
        error: `CARTESIA_API_KEY belum diatur di server/Vercel untuk suara ${label} (Cartesia Sonic). Gunakan Gadis atau Ardi (Edge TTS) yang langsung aktif tanpa API key.`,
      };
    }

    const target: 'galang' | 'siti' = voiceUsed === 'cartesia-galang' ? 'galang' : 'siti';
    let lastError = 'Gagal menghasilkan audio Cartesia Sonic.';
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const audioBuffer = await synthesizeViaCartesiaOnce(normalizedText, target, apiKey);
        if (ttsAudioCache.size >= MAX_CACHE_ENTRIES) {
          const oldestKey = ttsAudioCache.keys().next().value;
          if (oldestKey) ttsAudioCache.delete(oldestKey);
        }
        ttsAudioCache.set(cacheKey, {
          audioBuffer,
          mimeType: 'audio/mpeg',
          voiceUsed,
          provider,
        });
        return {
          ok: true,
          audioBuffer,
          mimeType: 'audio/mpeg',
          cached: false,
          voiceUsed,
          provider,
        };
      } catch (err) {
        lastError = err instanceof Error && err.message ? err.message : lastError;
        if (/401|403|tidak ditemukan/i.test(lastError)) {
          return { ok: false, status: 502, error: lastError };
        }
        if (attempt === 0) await sleep(250);
      }
    }
    return { ok: false, status: 502, error: lastError };
  }

  const edgeVoice: 'id-ID-GadisNeural' | 'id-ID-ArdiNeural' =
    voiceUsed === 'id-ID-ArdiNeural' ? 'id-ID-ArdiNeural' : 'id-ID-GadisNeural';
  let lastError = 'Gagal menghasilkan audio Microsoft Edge TTS.';
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const audioBuffer = await synthesizeViaEdgeOnce(normalizedText, edgeVoice);
      if (ttsAudioCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = ttsAudioCache.keys().next().value;
        if (oldestKey) ttsAudioCache.delete(oldestKey);
      }
      ttsAudioCache.set(cacheKey, {
        audioBuffer,
        mimeType: 'audio/mpeg',
        voiceUsed,
        provider,
      });
      return {
        ok: true,
        audioBuffer,
        mimeType: 'audio/mpeg',
        cached: false,
        voiceUsed,
        provider,
      };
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
