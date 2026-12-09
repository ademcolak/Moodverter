// Cevrimdisi ses ozelligi JSON'unun (tools/audio-features/extract_features.py ciktisi) dogrulanmasi
// ve 'audio' kaynakli TransitionNode'lara cevrilmesi. Bu modul saftir: depolama ya da servis durumu yok.
import type { TransitionEventType, TransitionNode } from './types';

export const AUDIO_FEATURES_SCHEMA = 'moodverter.audio-features';
export const AUDIO_FEATURES_SCHEMA_VERSION = 1;
export const AUDIO_FEATURES_EMBEDDING_DIM = 16;
export const AUDIO_FEATURES_CHROMA_DIM = 12;
export const AUDIO_FEATURES_MAX_MOMENTS_PER_TRACK = 16;

const EVENT_TYPES: readonly TransitionEventType[] = [
  'scream-hit',
  'drop',
  'vocal-hit',
  'build-up',
  'bass-hit',
  'silence-break',
  'percussive-hit',
  'other',
];

export interface AudioFeaturesMoment {
  timeMs: number;
  onsetStrength: number;
  loudnessRmsDb: number;
  bpmLocal: number;
  eventType: TransitionEventType;
  eventConfidence: number;
  chroma: number[];
  embedding: number[];
}

export interface AudioFeaturesTrack {
  trackId: string;
  durationMs: number;
  tempoBpm: number;
  moments: AudioFeaturesMoment[];
}

export interface AudioFeaturesRejectedTrack {
  trackId: string;
  reason: string;
}

export interface AudioFeaturesDocument {
  schemaVersion: number;
  extractorName: string;
  extractorVersion: string;
  tracks: AudioFeaturesTrack[];
  rejectedTracks: AudioFeaturesRejectedTrack[];
}

export type AudioFeaturesParseResult =
  | { ok: true; document: AudioFeaturesDocument }
  | { ok: false; errors: string[] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isFiniteVector(value: unknown, size: number): value is number[] {
  return Array.isArray(value) && value.length === size && value.every((item) => isFiniteNumber(item));
}

function parseMoment(raw: unknown, index: number, durationMs: number): AudioFeaturesMoment | string {
  const label = `moments[${index}]`;
  if (!isRecord(raw)) return `${label} nesne degil`;
  if (!isFiniteNumber(raw.timeMs) || raw.timeMs < 0 || raw.timeMs > durationMs) {
    return `${label}.timeMs gecersiz ya da sure disinda`;
  }
  if (!isFiniteNumber(raw.onsetStrength) || raw.onsetStrength < 0 || raw.onsetStrength > 1) {
    return `${label}.onsetStrength 0-1 araliginda olmali`;
  }
  if (!isFiniteNumber(raw.loudnessRmsDb) || raw.loudnessRmsDb > 0) {
    return `${label}.loudnessRmsDb gecersiz (dBFS, <= 0)`;
  }
  if (!isFiniteNumber(raw.bpmLocal) || raw.bpmLocal < 0 || raw.bpmLocal > 400) {
    return `${label}.bpmLocal gecersiz`;
  }
  if (typeof raw.eventType !== 'string' || !EVENT_TYPES.includes(raw.eventType as TransitionEventType)) {
    return `${label}.eventType bilinmiyor`;
  }
  if (!isFiniteNumber(raw.eventConfidence) || raw.eventConfidence < 0 || raw.eventConfidence > 1) {
    return `${label}.eventConfidence 0-1 araliginda olmali`;
  }
  if (!isFiniteVector(raw.chroma, AUDIO_FEATURES_CHROMA_DIM)) {
    return `${label}.chroma ${AUDIO_FEATURES_CHROMA_DIM} sayi olmali`;
  }
  if (!isFiniteVector(raw.embedding, AUDIO_FEATURES_EMBEDDING_DIM)) {
    return `${label}.embedding ${AUDIO_FEATURES_EMBEDDING_DIM} sayi olmali`;
  }
  return {
    timeMs: Math.round(raw.timeMs),
    onsetStrength: raw.onsetStrength,
    loudnessRmsDb: raw.loudnessRmsDb,
    bpmLocal: raw.bpmLocal,
    eventType: raw.eventType as TransitionEventType,
    eventConfidence: raw.eventConfidence,
    chroma: [...raw.chroma],
    embedding: [...raw.embedding],
  };
}

function parseTrack(raw: Record<string, unknown>, trackId: string): AudioFeaturesTrack | string {
  if (!isFiniteNumber(raw.durationMs) || raw.durationMs <= 0) return 'durationMs gecersiz';
  if (!isFiniteNumber(raw.tempoBpm) || raw.tempoBpm < 0 || raw.tempoBpm > 400) return 'tempoBpm gecersiz';
  if (!Array.isArray(raw.moments)) return 'moments dizi degil';
  if (raw.moments.length === 0) return 'moment yok';

  const moments: AudioFeaturesMoment[] = [];
  for (let index = 0; index < raw.moments.length; index += 1) {
    const parsed = parseMoment(raw.moments[index], index, raw.durationMs);
    if (typeof parsed === 'string') return parsed;
    moments.push(parsed);
  }
  // Tempo kestirilemeyen parca icin BPM uydurulmaz; parca reddedilir ve sentetikte kalir.
  if (moments.some((moment) => moment.bpmLocal <= 0) && raw.tempoBpm <= 0) {
    return 'tempo kestirilemedi (tempoBpm ve bpmLocal 0)';
  }
  return {
    trackId,
    durationMs: Math.round(raw.durationMs),
    tempoBpm: raw.tempoBpm,
    moments,
  };
}

// Sema + surum dogrulamasi. Ust duzey hata tum dosyayi reddeder; parca duzeyi hata yalniz o parcayi
// `rejectedTracks` icine dusurur (kismi veriyle node uretilmez).
export function parseAudioFeaturesDocument(raw: unknown): AudioFeaturesParseResult {
  if (!isRecord(raw)) {
    return { ok: false, errors: ['Dosya bir JSON nesnesi olmali.'] };
  }

  const errors: string[] = [];
  if (raw.schema !== AUDIO_FEATURES_SCHEMA) {
    errors.push(`schema "${AUDIO_FEATURES_SCHEMA}" olmali.`);
  }
  if (raw.schemaVersion !== AUDIO_FEATURES_SCHEMA_VERSION) {
    errors.push(
      `Desteklenmeyen schemaVersion: ${String(raw.schemaVersion)} (beklenen ${AUDIO_FEATURES_SCHEMA_VERSION}).`
    );
  }
  const extractor = isRecord(raw.extractor) ? raw.extractor : null;
  if (!extractor) {
    errors.push('extractor alani eksik.');
  } else {
    if (extractor.embeddingDim !== AUDIO_FEATURES_EMBEDDING_DIM) {
      errors.push(`extractor.embeddingDim ${AUDIO_FEATURES_EMBEDDING_DIM} olmali.`);
    }
    if (extractor.chromaDim !== AUDIO_FEATURES_CHROMA_DIM) {
      errors.push(`extractor.chromaDim ${AUDIO_FEATURES_CHROMA_DIM} olmali.`);
    }
  }
  if (!Array.isArray(raw.tracks)) {
    errors.push('tracks dizi olmali.');
  }
  if (errors.length > 0 || !Array.isArray(raw.tracks) || !extractor) {
    return { ok: false, errors };
  }

  const tracks: AudioFeaturesTrack[] = [];
  const rejectedTracks: AudioFeaturesRejectedTrack[] = [];
  const seenTrackIds = new Set<string>();
  raw.tracks.forEach((rawTrack, index) => {
    const trackId = isRecord(rawTrack) && typeof rawTrack.trackId === 'string'
      ? rawTrack.trackId.trim()
      : '';
    if (!isRecord(rawTrack) || trackId.length === 0) {
      rejectedTracks.push({ trackId: `tracks[${index}]`, reason: 'trackId eksik' });
      return;
    }
    if (seenTrackIds.has(trackId)) {
      rejectedTracks.push({ trackId, reason: 'yinelenen trackId' });
      return;
    }
    seenTrackIds.add(trackId);
    const parsed = parseTrack(rawTrack, trackId);
    if (typeof parsed === 'string') {
      rejectedTracks.push({ trackId, reason: parsed });
      return;
    }
    tracks.push(parsed);
  });

  return {
    ok: true,
    document: {
      schemaVersion: AUDIO_FEATURES_SCHEMA_VERSION,
      extractorName: typeof extractor.name === 'string' ? extractor.name : 'unknown',
      extractorVersion: typeof extractor.version === 'string' ? extractor.version : 'unknown',
      tracks,
      rejectedTracks,
    },
  };
}

// Parcanin momentlerini 'audio' kaynakli node'lara cevirir. Fazla moment varsa onset gucu en yuksek
// olanlar tutulur (localStorage boyutu icin); cikti zamana gore siralidir.
export function audioFeaturesTrackToNodes(
  track: AudioFeaturesTrack,
  maxMoments: number = AUDIO_FEATURES_MAX_MOMENTS_PER_TRACK
): TransitionNode[] {
  const limit = Math.max(1, Math.floor(maxMoments));
  const kept = track.moments.length > limit
    ? [...track.moments]
        .sort((a, b) => b.onsetStrength - a.onsetStrength || a.timeMs - b.timeMs)
        .slice(0, limit)
    : [...track.moments];

  return kept
    .sort((a, b) => a.timeMs - b.timeMs)
    .map((moment, index) => ({
      id: `${track.trackId}:${moment.timeMs}:a${index}`,
      trackId: track.trackId,
      timeMs: moment.timeMs,
      eventType: moment.eventType,
      eventConfidence: moment.eventConfidence,
      embedding: [...moment.embedding],
      bpmLocal: moment.bpmLocal > 0 ? moment.bpmLocal : track.tempoBpm,
      chroma: [...moment.chroma],
      loudnessRms: moment.loudnessRmsDb,
      analysisSource: 'audio' as const,
    }));
}
