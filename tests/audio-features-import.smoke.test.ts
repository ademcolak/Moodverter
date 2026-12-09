import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test, { before, beforeEach } from 'node:test';
import {
  analyzeTrackWithHeuristicV1,
  audioFeaturesTrackToNodes,
  buildEvaluationProgressReport,
  clearTransitionData,
  clearTransitionRelevanceMap,
  findTransitionCandidates,
  getAnalysisState,
  getAnalyzedNodes,
  importAudioFeatures,
  parseAudioFeaturesDocument,
  runBaselineEvaluation,
  type AnalysisState,
} from '../src/services/transition';
import { installBrowserMocks, resetBrowserMocks } from './helpers/browser-mocks';

before(() => {
  installBrowserMocks();
});

beforeEach(() => {
  resetBrowserMocks();
  clearTransitionData();
  clearTransitionRelevanceMap();
});

type JsonRecord = Record<string, any>;

function unitVector(size: number, hotIndex: number): number[] {
  return Array.from({ length: size }, (_, index) => (index === hotIndex % size ? 1 : 0));
}

function buildMoment(timeMs: number, overrides: JsonRecord = {}): JsonRecord {
  return {
    timeMs,
    onsetStrength: 0.8,
    loudnessRmsDb: -12.5,
    bpmLocal: 124,
    eventType: 'percussive-hit',
    eventConfidence: 0.8,
    atSectionBoundary: false,
    chroma: unitVector(12, 9),
    embedding: unitVector(16, 3),
    ...overrides,
  };
}

function buildTrack(trackId: string, overrides: JsonRecord = {}): JsonRecord {
  return {
    trackId,
    durationMs: 200_000,
    tempoBpm: 124,
    beatTimesMs: [0, 484, 968],
    sectionBoundariesMs: [60_000],
    loudnessRmsDb: -13,
    moments: [buildMoment(31_500), buildMoment(92_250, { eventType: 'drop' }), buildMoment(150_000)],
    ...overrides,
  };
}

function buildDocument(tracks: JsonRecord[], overrides: JsonRecord = {}): JsonRecord {
  return {
    schema: 'moodverter.audio-features',
    schemaVersion: 1,
    extractor: { name: 'test', version: '0.0.0', embeddingDim: 16, chromaDim: 12 },
    tracks,
    failures: [],
    ...overrides,
  };
}

function track(id: string, durationMs = 200_000) {
  return { id, name: `Name ${id}`, artist: `Artist ${id}`, durationMs };
}

async function loadExtractorSample(): Promise<unknown> {
  const workspaceRoot = path.resolve(__dirname, '..', '..');
  const raw = await fs.readFile(
    path.join(workspaceRoot, 'tools', 'audio-features', 'sample-output.json'),
    'utf-8'
  );
  return JSON.parse(raw) as unknown;
}

test('cikaricinin ornek ciktisi dogrulanir ve audio node lara cevrilir', async () => {
  const parsed = parseAudioFeaturesDocument(await loadExtractorSample());
  assert.equal(parsed.ok, true);
  if (!parsed.ok) throw new Error('parse failed');

  assert.deepEqual(parsed.document.tracks.map((item) => item.trackId), ['sample-click-120', 'sample-silence-100']);
  assert.deepEqual(parsed.document.rejectedTracks, []);
  assert.equal(parsed.document.extractorName, 'moodverter-audio-features');

  const nodes = audioFeaturesTrackToNodes(parsed.document.tracks[1]);
  assert.ok(nodes.length >= 3);
  assert.ok(nodes.every((node) => node.analysisSource === 'audio'));
  assert.ok(nodes.every((node) => node.embedding.length === 16 && node.chroma.length === 12));
  assert.ok(nodes.every((node) => Math.abs(node.bpmLocal - 100) <= 3));
  assert.equal(nodes[0].eventType, 'silence-break');
  assert.equal(new Set(nodes.map((node) => node.id)).size, nodes.length);
});

test('ust duzey sema ve surum hatalari dosyayi reddeder', () => {
  const cases: Array<[unknown, RegExp]> = [
    [null, /JSON nesnesi/],
    [[buildTrack('a')], /JSON nesnesi/],
    [buildDocument([buildTrack('a')], { schema: 'baska.sema' }), /schema/],
    [buildDocument([buildTrack('a')], { schemaVersion: 2 }), /schemaVersion: 2/],
    [buildDocument([buildTrack('a')], { extractor: { embeddingDim: 13, chromaDim: 12 } }), /embeddingDim/],
    [buildDocument([buildTrack('a')], { extractor: undefined }), /extractor/],
    [buildDocument([], { tracks: { a: 1 } }), /tracks/],
  ];

  cases.forEach(([raw, pattern]) => {
    const parsed = parseAudioFeaturesDocument(raw);
    assert.equal(parsed.ok, false);
    if (parsed.ok) throw new Error('expected failure');
    assert.match(parsed.errors.join(' | '), pattern);
  });
});

test('bozuk parca reddedilir, gecerli parcalar korunur', () => {
  const parsed = parseAudioFeaturesDocument(buildDocument([
    buildTrack('ok-1'),
    buildTrack('bad-chroma', { moments: [buildMoment(1000, { chroma: [1, 0, 0] })] }),
    buildTrack('bad-embedding', { moments: [buildMoment(1000, { embedding: [...unitVector(15, 0), 'x'] })] }),
    buildTrack('bad-event', { moments: [buildMoment(1000, { eventType: 'guitar-solo' })] }),
    buildTrack('bad-time', { moments: [buildMoment(900_000)] }),
    buildTrack('bad-confidence', { moments: [buildMoment(1000, { eventConfidence: 1.4 })] }),
    buildTrack('bad-loudness', { moments: [buildMoment(1000, { loudnessRmsDb: null })] }),
    buildTrack('no-moments', { moments: [] }),
    buildTrack('no-tempo', { tempoBpm: 0, moments: [buildMoment(1000, { bpmLocal: 0 })] }),
    buildTrack('ok-1'),
    { durationMs: 1000 },
    buildTrack('ok-2'),
  ]));

  assert.equal(parsed.ok, true);
  if (!parsed.ok) throw new Error('parse failed');
  assert.deepEqual(parsed.document.tracks.map((item) => item.trackId), ['ok-1', 'ok-2']);
  assert.deepEqual(
    parsed.document.rejectedTracks.map((item) => item.trackId),
    [
      'bad-chroma', 'bad-embedding', 'bad-event', 'bad-time', 'bad-confidence',
      'bad-loudness', 'no-moments', 'no-tempo', 'ok-1', 'tracks[10]',
    ]
  );
  assert.match(parsed.document.rejectedTracks[7].reason, /tempo/);
  assert.match(parsed.document.rejectedTracks[8].reason, /yinelenen/);
});

test('moment siniri onset gucune gore uygulanir, bpmLocal 0 ise parca temposu kullanilir', () => {
  const moments = Array.from({ length: 20 }, (_, index) => buildMoment(5000 + index * 7000, {
    onsetStrength: index / 20,
    bpmLocal: index === 19 ? 0 : 124,
  }));
  const parsed = parseAudioFeaturesDocument(buildDocument([buildTrack('many', { tempoBpm: 98, moments })]));
  assert.equal(parsed.ok, true);
  if (!parsed.ok) throw new Error('parse failed');

  const nodes = audioFeaturesTrackToNodes(parsed.document.tracks[0], 4);
  assert.deepEqual(nodes.map((node) => node.timeMs), [117_000, 124_000, 131_000, 138_000]);
  assert.equal(nodes[3].bpmLocal, 98);
  assert.equal(nodes[0].loudnessRms, -12.5);
});

test('kaynak onceligi: audio ozelligi olan parca audio, olmayan sentetik kalir', async () => {
  await analyzeTrackWithHeuristicV1(track('prio-a'));
  await analyzeTrackWithHeuristicV1(track('prio-b'));
  await analyzeTrackWithHeuristicV1(track('prio-c'));
  assert.equal(getAnalysisState('prio-a')?.source, 'synthetic');

  const summary = importAudioFeatures(
    buildDocument([buildTrack('prio-a'), buildTrack('prio-b'), buildTrack('not-in-library')]),
    { knownTrackIds: ['prio-a', 'prio-b', 'prio-c'] }
  );

  assert.equal(summary.ok, true);
  assert.deepEqual(summary.importedTrackIds, ['prio-a', 'prio-b']);
  assert.deepEqual(summary.skippedUnknownTrackIds, ['not-in-library']);
  assert.equal(summary.nodeCount, 6);
  assert.equal(summary.analysisSourceSummary.label, 'mixed');
  assert.equal(getAnalyzedNodes('not-in-library').length, 0);

  assert.equal(getAnalysisState('prio-a')?.source, 'audio');
  assert.deepEqual(getAnalyzedNodes('prio-a').map((node) => node.timeMs), [31_500, 92_250, 150_000]);
  assert.equal(getAnalysisState('prio-c')?.source, 'synthetic');

  // Kutuphaneye yeniden ekleme / otomatik analiz audio node'lari ezmemeli.
  const again = await analyzeTrackWithHeuristicV1(track('prio-a'));
  assert.equal(again.source, 'audio');
  assert.ok(getAnalyzedNodes('prio-a').every((node) => node.analysisSource === 'audio'));

  const candidates = await findTransitionCandidates({ trackId: 'prio-a', limit: 10 });
  assert.ok(candidates.length > 0);
  assert.ok(candidates.every((candidate) => [31_500, 92_250, 150_000].includes(candidate.sourceTimeMs)));
  const audioTarget = candidates.find((candidate) => candidate.targetTrackId === 'prio-b');
  if (!audioTarget) throw new Error('audio hedef adayi bulunamadi');
  assert.ok([31_500, 92_250, 150_000].includes(audioTarget.targetTimeMs));
});

test('gecersiz dosya servis durumunu degistirmez', async () => {
  await analyzeTrackWithHeuristicV1(track('keep-a'));
  const before = getAnalyzedNodes('keep-a');

  const summary = importAudioFeatures(buildDocument([buildTrack('keep-a')], { schemaVersion: 99 }));

  assert.equal(summary.ok, false);
  assert.ok(summary.errors.length > 0);
  assert.deepEqual(summary.importedTrackIds, []);
  assert.equal(summary.analysisSourceSummary.label, 'synthetic');
  assert.deepEqual(getAnalyzedNodes('keep-a'), before);
  assert.equal(getAnalysisState('keep-a')?.source, 'synthetic');
});

test('ice aktarma sonrasi baseline ve degerlendirme raporu kaynagi yazar', async () => {
  const ids = ['rep-seed', 'rep-a', 'rep-b'];
  for (const id of ids) {
    await analyzeTrackWithHeuristicV1(track(id));
  }
  importAudioFeatures(buildDocument([buildTrack('rep-seed'), buildTrack('rep-a')]));

  const mixedRun = await runBaselineEvaluation({ seedTrackIds: ['rep-seed'], scopeId: 'audio-import', limit: 5 });
  assert.equal(mixedRun.analysisSourceSummary.label, 'mixed');
  assert.equal(mixedRun.analysisSourceSummary.audioTrackCount, 2);
  assert.equal(mixedRun.benchmarkMeta.analysisSource, 'mixed');

  importAudioFeatures(buildDocument([buildTrack('rep-b')]));
  const audioRun = await runBaselineEvaluation({ seedTrackIds: ['rep-seed'], scopeId: 'audio-import', limit: 5 });
  assert.deepEqual(audioRun.analysisSourceSummary, {
    label: 'audio',
    syntheticTrackCount: 0,
    audioTrackCount: 3,
    mixed: false,
  });

  const analysisStates: Record<string, AnalysisState> = {};
  ids.forEach((id) => {
    const state = getAnalysisState(id);
    if (state) analysisStates[id] = state;
  });
  const report = buildEvaluationProgressReport({ seedTrackIds: ids, analysisStates, relevanceMap: {} });
  assert.equal(report.analysisSourceSummary.label, 'audio');
  assert.ok(report.rows.every((row) => row.analysisSource === 'audio'));
});

test('audio node lar depolamadan geri okununca kaynagini korur', async () => {
  importAudioFeatures(buildDocument([buildTrack('persist-a')]));
  const stored = JSON.parse(localStorage.getItem('moodverter_transition_nodes') ?? '{}') as JsonRecord;
  const storedStates = JSON.parse(localStorage.getItem('moodverter_transition_analysis_states') ?? '{}') as JsonRecord;

  clearTransitionData();
  localStorage.setItem('moodverter_transition_nodes', JSON.stringify(stored));
  localStorage.setItem('moodverter_transition_analysis_states', JSON.stringify(storedStates));

  assert.equal(getAnalysisState('persist-a')?.source, 'audio');
  assert.ok(getAnalyzedNodes('persist-a').every((node) => node.analysisSource === 'audio'));
});
