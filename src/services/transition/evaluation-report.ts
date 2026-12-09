import type { AnalysisSourceSummary, AnalysisState, TransitionAnalysisSource } from './types';
import type { TransitionRelevanceMap } from './relevance';

export interface EvaluationProgressSeedRow {
  seedTrackId: string;
  analysisStatus: AnalysisState['status'] | 'missing';
  // Yalniz analizi 'ready' olan seed icin dolu; kaynak alani olmayan eski kayit 'synthetic' sayilir.
  analysisSource: TransitionAnalysisSource | null;
  relevantTargetCount: number;
  passesLabelGate: boolean;
  readyForBaseline: boolean;
}

export interface EvaluationProgressReport {
  generatedAt: string;
  requiredRelevantTargetsPerSeed: number;
  totalSeedCount: number;
  readySeedCount: number;
  labelGatePassedSeedCount: number;
  seedsNeedingLabels: string[];
  seedsMissingAnalysis: string[];
  analysisSourceSummary: AnalysisSourceSummary;
  rows: EvaluationProgressSeedRow[];
}

interface BuildEvaluationProgressReportInput {
  seedTrackIds: string[];
  analysisStates: Record<string, AnalysisState>;
  relevanceMap: TransitionRelevanceMap;
  requiredRelevantTargetsPerSeed?: number;
}

function nowIsoString(): string {
  return new Date().toISOString();
}

function normalizeId(id: string): string {
  return id.trim();
}

function normalizeSeedTrackIds(ids: string[]): string[] {
  const unique = new Set<string>();
  ids.forEach((id) => {
    const normalized = normalizeId(id);
    if (normalized.length > 0) unique.add(normalized);
  });
  return [...unique];
}

export function summarizeAnalysisSources(
  sources: Array<TransitionAnalysisSource | null | undefined>
): AnalysisSourceSummary {
  let syntheticTrackCount = 0;
  let audioTrackCount = 0;
  sources.forEach((source) => {
    if (source === 'audio') audioTrackCount += 1;
    else if (source === 'synthetic') syntheticTrackCount += 1;
  });
  const mixed = syntheticTrackCount > 0 && audioTrackCount > 0;
  const label = mixed
    ? 'mixed'
    : audioTrackCount > 0
      ? 'audio'
      : syntheticTrackCount > 0
        ? 'synthetic'
        : 'none';
  return { label, syntheticTrackCount, audioTrackCount, mixed };
}

export function formatAnalysisSourceSummary(summary: AnalysisSourceSummary): string {
  switch (summary.label) {
    case 'audio':
      return `ses (${summary.audioTrackCount} parça)`;
    case 'synthetic':
      return `sentetik (${summary.syntheticTrackCount} parça)`;
    case 'mixed':
      return `karışık (${summary.audioTrackCount} ses + ${summary.syntheticTrackCount} sentetik)`;
    default:
      return 'yok';
  }
}

export function buildEvaluationProgressReport(
  input: BuildEvaluationProgressReportInput
): EvaluationProgressReport {
  const requiredRelevantTargetsPerSeed = Math.max(
    1,
    Math.floor(input.requiredRelevantTargetsPerSeed ?? 2)
  );

  const seedTrackIds = normalizeSeedTrackIds(input.seedTrackIds);
  const rows: EvaluationProgressSeedRow[] = seedTrackIds
    .map((seedTrackId) => {
      const analysisState = input.analysisStates[seedTrackId];
      const analysisStatus = analysisState?.status ?? 'missing';
      const analysisSource: TransitionAnalysisSource | null = analysisStatus === 'ready'
        ? (analysisState?.source === 'audio' ? 'audio' : 'synthetic')
        : null;
      const relevantTargetCount = (input.relevanceMap[seedTrackId] ?? []).length;
      const passesLabelGate = relevantTargetCount >= requiredRelevantTargetsPerSeed;
      const readyForBaseline = analysisStatus === 'ready' && passesLabelGate;

      return {
        seedTrackId,
        analysisStatus,
        analysisSource,
        relevantTargetCount,
        passesLabelGate,
        readyForBaseline,
      };
    })
    .sort((a, b) => a.seedTrackId.localeCompare(b.seedTrackId));

  const seedsNeedingLabels = rows
    .filter((row) => !row.passesLabelGate)
    .map((row) => row.seedTrackId);
  const seedsMissingAnalysis = rows
    .filter((row) => row.analysisStatus !== 'ready')
    .map((row) => row.seedTrackId);

  return {
    generatedAt: nowIsoString(),
    requiredRelevantTargetsPerSeed,
    totalSeedCount: rows.length,
    readySeedCount: rows.filter((row) => row.readyForBaseline).length,
    labelGatePassedSeedCount: rows.filter((row) => row.passesLabelGate).length,
    seedsNeedingLabels,
    seedsMissingAnalysis,
    analysisSourceSummary: summarizeAnalysisSources(rows.map((row) => row.analysisSource)),
    rows,
  };
}
