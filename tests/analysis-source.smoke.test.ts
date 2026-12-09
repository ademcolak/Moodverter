import assert from 'node:assert/strict';
import test, { before, beforeEach } from 'node:test';
import {
  analyzeTrack,
  analyzeTrackWithHeuristicV1,
  buildEvaluationProgressReport,
  clearTransitionData,
  clearTransitionRelevanceMap,
  formatAnalysisSourceSummary,
  getAnalysisQueue,
  getAnalysisSourceSummary,
  getAnalysisState,
  getAnalyzedNodes,
  getBaselineRunHistory,
  getTransitionAnalysisProviderIds,
  registerTransitionAnalysisProvider,
  runBaselineEvaluation,
  summarizeAnalysisSources,
  upsertAnalyzedNodes,
  type TransitionNode,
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

function track(id: string, durationMs = 180_000) {
  return { id, name: `Name ${id}`, artist: `Artist ${id}`, durationMs };
}

function audioNodes(trackId: string, count = 3): TransitionNode[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `${trackId}:audio:${index}`,
    trackId,
    timeMs: 20_000 + index * 30_000,
    eventType: 'percussive-hit' as const,
    eventConfidence: 0.7,
    embedding: Array.from({ length: 16 }, (_, dim) => (dim === index ? 1 : 0.1)),
    bpmLocal: 120,
    chroma: Array.from({ length: 12 }, (_, dim) => (dim === index ? 1 : 0.05)),
    loudnessRms: -11,
    analysisSource: 'audio' as const,
  }));
}

test('sentetik uretici her node ve analiz durumunu synthetic olarak etiketler', async () => {
  const state = await analyzeTrackWithHeuristicV1(track('src-synth-1'));
  const nodes = getAnalyzedNodes('src-synth-1');

  assert.equal(state.status, 'ready');
  assert.equal(state.source, 'synthetic');
  assert.ok(nodes.length > 0);
  assert.ok(nodes.every((node) => node.analysisSource === 'synthetic'));
  assert.deepEqual(getTransitionAnalysisProviderIds(), ['synthetic-heuristic-v1']);
});

test('kaynak alani olmayan eski kayitlar hydrate sirasinda synthetic sayilir ve yeniden kuyruga girmez', () => {
  const trackId = 'src-legacy-1';
  localStorage.setItem('moodverter_transition_analysis_states', JSON.stringify({
    [trackId]: { trackId, status: 'ready', updatedAt: '2026-06-01T00:00:00.000Z', version: 2 },
  }));
  localStorage.setItem('moodverter_transition_nodes', JSON.stringify({
    [trackId]: audioNodes(trackId, 2).map((node) => {
      const legacy: Partial<TransitionNode> = { ...node };
      delete legacy.analysisSource;
      return legacy;
    }),
  }));

  const state = getAnalysisState(trackId);
  const nodes = getAnalyzedNodes(trackId);

  assert.equal(state?.status, 'ready');
  assert.equal(state?.source, 'synthetic');
  assert.equal(nodes.length, 2);
  assert.ok(nodes.every((node) => node.analysisSource === 'synthetic'));
  assert.deepEqual(getAnalysisQueue(), []);
});

test('analiz surumu eskiyince sentetik parca yeniden kuyruga girer, audio parca korunur', () => {
  const staleSynthetic = 'src-stale-synth';
  const staleAudio = 'src-stale-audio';
  localStorage.setItem('moodverter_transition_analysis_states', JSON.stringify({
    [staleSynthetic]: { trackId: staleSynthetic, status: 'ready', updatedAt: '2026-02-09T00:00:00.000Z', version: 1 },
    [staleAudio]: { trackId: staleAudio, status: 'ready', updatedAt: '2026-02-09T00:00:00.000Z', version: 1, source: 'audio' },
  }));
  localStorage.setItem('moodverter_transition_nodes', JSON.stringify({
    [staleSynthetic]: audioNodes(staleSynthetic, 2).map((node) => ({ ...node, analysisSource: 'synthetic' })),
    [staleAudio]: audioNodes(staleAudio, 2),
  }));

  assert.equal(getAnalysisState(staleSynthetic)?.status, 'pending');
  assert.equal(getAnalyzedNodes(staleSynthetic).length, 0);
  assert.deepEqual(getAnalysisQueue(), [staleSynthetic]);

  assert.equal(getAnalysisState(staleAudio)?.status, 'ready');
  assert.equal(getAnalysisState(staleAudio)?.source, 'audio');
  assert.equal(getAnalyzedNodes(staleAudio).length, 2);
});

test('yeniden kuyruga giren parca tekrar analiz edilince ready ve synthetic olur', async () => {
  const trackId = 'src-requeue-1';
  localStorage.setItem('moodverter_transition_analysis_states', JSON.stringify({
    [trackId]: { trackId, status: 'ready', updatedAt: '2026-02-09T00:00:00.000Z', version: 1 },
  }));
  localStorage.setItem('moodverter_transition_nodes', JSON.stringify({ [trackId]: [] }));

  assert.equal(getAnalysisState(trackId)?.status, 'pending');
  const state = await analyzeTrackWithHeuristicV1(track(trackId));

  assert.equal(state.status, 'ready');
  assert.equal(state.source, 'synthetic');
  assert.deepEqual(getAnalysisQueue(), []);
  assert.equal(getAnalyzedNodes(trackId).length, 5);
});

test('kayitli saglayici sentetikten once denenir, null donerse sentetige dusulur', async () => {
  const unregister = registerTransitionAnalysisProvider({
    id: 'test-audio-provider',
    source: 'audio',
    analyze: (input) => (input.id === 'src-prov-audio' ? audioNodes(input.id) : null),
  });

  try {
    assert.deepEqual(getTransitionAnalysisProviderIds(), ['test-audio-provider', 'synthetic-heuristic-v1']);
    const audioState = await analyzeTrack(track('src-prov-audio'));
    const fallbackState = await analyzeTrack(track('src-prov-fallback'));

    assert.equal(audioState.source, 'audio');
    assert.ok(getAnalyzedNodes('src-prov-audio').every((node) => node.analysisSource === 'audio'));
    assert.equal(fallbackState.source, 'synthetic');
    assert.ok(getAnalyzedNodes('src-prov-fallback').every((node) => node.analysisSource === 'synthetic'));
  } finally {
    unregister();
  }
  assert.deepEqual(getTransitionAnalysisProviderIds(), ['synthetic-heuristic-v1']);
});

test('audio node u olan parca yeniden analizde sentetikle ezilmez; force ile ezilir', async () => {
  upsertAnalyzedNodes('src-keep-audio', audioNodes('src-keep-audio'));

  const kept = await analyzeTrackWithHeuristicV1(track('src-keep-audio'));
  assert.equal(kept.source, 'audio');
  assert.equal(getAnalyzedNodes('src-keep-audio').length, 3);

  const forced = await analyzeTrack(track('src-keep-audio'), { force: true });
  assert.equal(forced.source, 'synthetic');
  assert.ok(getAnalyzedNodes('src-keep-audio').every((node) => node.analysisSource === 'synthetic'));
});

test('baseline sonucu analiz kaynagini yazar: synthetic, sonra mixed', async () => {
  await analyzeTrackWithHeuristicV1(track('src-base-seed'));
  await analyzeTrackWithHeuristicV1(track('src-base-a', 185_000));
  await analyzeTrackWithHeuristicV1(track('src-base-b', 190_000));

  const syntheticRun = await runBaselineEvaluation({
    seedTrackIds: ['src-base-seed'],
    scopeId: 'analysis-source-scope',
    limit: 5,
  });
  assert.deepEqual(syntheticRun.analysisSourceSummary, {
    label: 'synthetic',
    syntheticTrackCount: 3,
    audioTrackCount: 0,
    mixed: false,
  });
  assert.equal(syntheticRun.benchmarkMeta.analysisSource, 'synthetic');

  upsertAnalyzedNodes('src-base-b', audioNodes('src-base-b'));
  const mixedRun = await runBaselineEvaluation({
    seedTrackIds: ['src-base-seed'],
    scopeId: 'analysis-source-scope',
    limit: 5,
  });
  assert.equal(mixedRun.analysisSourceSummary.label, 'mixed');
  assert.equal(mixedRun.analysisSourceSummary.mixed, true);
  assert.equal(mixedRun.analysisSourceSummary.audioTrackCount, 1);
  assert.equal(mixedRun.analysisSourceSummary.syntheticTrackCount, 2);
  assert.equal(mixedRun.benchmarkMeta.analysisSource, 'mixed');
  assert.equal(getAnalysisSourceSummary().label, 'mixed');
  assert.equal(getAnalysisSourceSummary(['src-base-b']).label, 'audio');

  const history = getBaselineRunHistory(2);
  assert.deepEqual(history.map((run) => run.analysisSourceSummary.label), ['mixed', 'synthetic']);
});

test('regression gate farkli analiz kaynagiyla uretilmis kosuyu karsilastirmaya almaz', async () => {
  await analyzeTrackWithHeuristicV1(track('src-reg-seed'));
  await analyzeTrackWithHeuristicV1(track('src-reg-a', 185_000));
  await analyzeTrackWithHeuristicV1(track('src-reg-b', 190_000));

  const candidatesRun = await runBaselineEvaluation({
    seedTrackIds: ['src-reg-seed'],
    scopeId: 'analysis-source-regression',
    limit: 5,
    relevantTargetsBySeed: { 'src-reg-seed': ['src-reg-a', 'src-reg-b'] },
  });
  assert.equal(candidatesRun.hitAt5, 1);

  // Tum havuz audio'ya cevrilir ve etiket bilerek iskalanir: Hit@K duser ama kaynak degistigi icin
  // onceki sentetik kosuyla kiyaslanmaz.
  ['src-reg-seed', 'src-reg-a', 'src-reg-b'].forEach((id) => upsertAnalyzedNodes(id, audioNodes(id)));
  const audioRun = await runBaselineEvaluation({
    seedTrackIds: ['src-reg-seed'],
    scopeId: 'analysis-source-regression',
    limit: 5,
    relevantTargetsBySeed: { 'src-reg-seed': ['src-reg-missing'] },
    enforceRegressionGate: true,
  });
  assert.equal(audioRun.analysisSourceSummary.label, 'audio');
  assert.equal(audioRun.hitAt5, 0);
  assert.equal(audioRun.regressionDetected, false);

  // Ayni kaynakla ikinci kosuda dusus yoksa kapı gecer; kiyas artik audio kosusuyla yapilir.
  const audioRunAgain = await runBaselineEvaluation({
    seedTrackIds: ['src-reg-seed'],
    scopeId: 'analysis-source-regression',
    limit: 5,
    relevantTargetsBySeed: { 'src-reg-seed': ['src-reg-missing'] },
    enforceRegressionGate: true,
  });
  assert.equal(audioRunAgain.regressionGatePassed, true);
});

test('kaynak alani olmayan eski baseline kosulari synthetic olarak okunur', () => {
  localStorage.setItem('moodverter_transition_baseline_runs', JSON.stringify([{
    runAt: '2026-03-01T00:00:00.000Z',
    seedTrackIds: ['legacy-seed-1', 'legacy-seed-2'],
    scopeLabel: 'benchmark',
    scopeId: 'legacy-scope',
    hitAt3: 0.5,
    hitAt5: 0.5,
  }]));

  const [run] = getBaselineRunHistory(1);
  assert.equal(run.analysisSourceSummary.label, 'synthetic');
  assert.equal(run.analysisSourceSummary.mixed, false);
  assert.equal(run.benchmarkMeta.analysisSource, 'synthetic');
});

test('degerlendirme raporu seed kaynaklarini ve karisik durumu yazar', () => {
  const report = buildEvaluationProgressReport({
    seedTrackIds: ['rep-a', 'rep-b', 'rep-c'],
    analysisStates: {
      'rep-a': { trackId: 'rep-a', status: 'ready', updatedAt: '2026-06-01T00:00:00.000Z', version: 2, source: 'audio' },
      'rep-b': { trackId: 'rep-b', status: 'ready', updatedAt: '2026-06-01T00:00:00.000Z', version: 2 },
      'rep-c': { trackId: 'rep-c', status: 'pending', updatedAt: '2026-06-01T00:00:00.000Z', version: 2 },
    },
    relevanceMap: {},
  });

  assert.deepEqual(report.rows.map((row) => row.analysisSource), ['audio', 'synthetic', null]);
  assert.deepEqual(report.analysisSourceSummary, {
    label: 'mixed',
    syntheticTrackCount: 1,
    audioTrackCount: 1,
    mixed: true,
  });
  assert.equal(summarizeAnalysisSources([]).label, 'none');
  assert.match(formatAnalysisSourceSummary(report.analysisSourceSummary), /karışık/);
});
