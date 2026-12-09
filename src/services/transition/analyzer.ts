import type { UnifiedTrack } from '../../types/provider';
import type { TransitionAnalysisSource, TransitionEventType, TransitionNode } from './types';

const DEFAULT_DURATION_MS = 180_000;
const EMBEDDING_DIM = 16;
const CHROMA_DIM = 12;

export type TransitionAnalysisTrackInput = Pick<UnifiedTrack, 'id' | 'durationMs' | 'name' | 'artist'>;
type TrackSeedInput = TransitionAnalysisTrackInput;

// Analiz saglayicisi: bir parca icin node uretebiliyorsa dizi, uretemiyorsa null doner.
// Servis saglayicilari oncelik sirasiyla dener; ilk sonuc veren kullanilir.
export interface TransitionAnalysisProvider {
  id: string;
  source: TransitionAnalysisSource;
  analyze(track: TransitionAnalysisTrackInput): TransitionNode[] | null;
}

function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function normalizeDuration(durationMs: number): number {
  if (!durationMs || durationMs < 30_000) return DEFAULT_DURATION_MS;
  return durationMs;
}

function seededUnit(seed: number, offset: number): number {
  const value = Math.sin(seed * 0.0001 + offset * 12.9898) * 43758.5453;
  return value - Math.floor(value);
}

function seededVector(seed: number, size: number): number[] {
  const vector = Array.from({ length: size }, (_, index) => seededUnit(seed, index) * 2 - 1);
  const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0)) || 1;
  return vector.map((value) => value / norm);
}

function pickEventType(seed: number, index: number): TransitionEventType {
  const eventTypes: TransitionEventType[] = [
    'vocal-hit',
    'build-up',
    'drop',
    'bass-hit',
    'percussive-hit',
    'silence-break',
    'scream-hit',
    'other',
  ];
  return eventTypes[(seed + index) % eventTypes.length];
}

function buildNode(
  track: TrackSeedInput,
  durationMs: number,
  ratio: number,
  index: number,
  rootSeed: number
): TransitionNode {
  const timeMs = Math.round(durationMs * ratio);
  const seed = hashString(`${rootSeed}:${timeMs}:${index}`);
  const bpmLocal = 90 + Math.round(seededUnit(seed, 100) * 80);
  const loudnessRms = -18 + seededUnit(seed, 200) * 12;

  return {
    id: `${track.id}:${timeMs}:${index}`,
    trackId: track.id,
    timeMs,
    eventType: pickEventType(rootSeed, index),
    eventConfidence: 0.55 + seededUnit(seed, 300) * 0.45,
    embedding: seededVector(seed, EMBEDDING_DIM),
    bpmLocal,
    chroma: seededVector(seed ^ 0x9e3779b9, CHROMA_DIM),
    loudnessRms,
    analysisSource: 'synthetic',
  };
}

// DIKKAT: Bu uretici sesi okumaz. Moment zamanlari sabit oranlardir; BPM, loudness, olay tipi,
// embedding ve chroma sarki kimliginin hash'inden turetilir. Cikti 'synthetic' olarak etiketlenir.
export function extractTransitionNodesV1(track: TrackSeedInput): TransitionNode[] {
  const durationMs = normalizeDuration(track.durationMs);
  const rootSeed = hashString(`${track.id}|${track.name}|${track.artist}`);

  // Fixed anchor ratios to approximate intro/build/hook/outro moments.
  const anchorRatios = [0.14, 0.32, 0.52, 0.72, 0.9];
  return anchorRatios.map((ratio, index) =>
    buildNode(track, durationMs, ratio, index, rootSeed)
  );
}

export const syntheticAnalysisProvider: TransitionAnalysisProvider = {
  id: 'synthetic-heuristic-v1',
  source: 'synthetic',
  analyze: (track) => extractTransitionNodesV1(track),
};
