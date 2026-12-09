// Ses ozelligi JSON'unu servis durumuna aktarir: gecerli parcalar 'audio' node olarak kaydedilir,
// digerleri mevcut (sentetik) analizleriyle kalir.
import {
  audioFeaturesTrackToNodes,
  parseAudioFeaturesDocument,
  type AudioFeaturesRejectedTrack,
} from './audio-features';
import { getAnalysisSourceSummary, upsertAnalyzedNodes } from './service';
import type { AnalysisSourceSummary } from './types';

export interface AudioFeaturesImportOptions {
  // Verilirse yalniz bu kimlikler ice aktarilir (kutuphanede olmayan parca aday havuzuna girmesin).
  knownTrackIds?: Iterable<string>;
}

export interface AudioFeaturesImportSummary {
  ok: boolean;
  errors: string[];
  importedTrackIds: string[];
  skippedUnknownTrackIds: string[];
  rejectedTracks: AudioFeaturesRejectedTrack[];
  nodeCount: number;
  analysisSourceSummary: AnalysisSourceSummary;
}

export function importAudioFeatures(
  raw: unknown,
  options: AudioFeaturesImportOptions = {}
): AudioFeaturesImportSummary {
  const parsed = parseAudioFeaturesDocument(raw);
  if (!parsed.ok) {
    return {
      ok: false,
      errors: parsed.errors,
      importedTrackIds: [],
      skippedUnknownTrackIds: [],
      rejectedTracks: [],
      nodeCount: 0,
      analysisSourceSummary: getAnalysisSourceSummary(),
    };
  }

  const knownTrackIds = options.knownTrackIds ? new Set(options.knownTrackIds) : null;
  const importedTrackIds: string[] = [];
  const skippedUnknownTrackIds: string[] = [];
  let nodeCount = 0;

  parsed.document.tracks.forEach((track) => {
    if (knownTrackIds && !knownTrackIds.has(track.trackId)) {
      skippedUnknownTrackIds.push(track.trackId);
      return;
    }
    const nodes = audioFeaturesTrackToNodes(track);
    upsertAnalyzedNodes(track.trackId, nodes, 'ready');
    importedTrackIds.push(track.trackId);
    nodeCount += nodes.length;
  });

  return {
    ok: true,
    errors: [],
    importedTrackIds,
    skippedUnknownTrackIds,
    rejectedTracks: parsed.document.rejectedTracks,
    nodeCount,
    analysisSourceSummary: getAnalysisSourceSummary(),
  };
}
