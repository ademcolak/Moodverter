// Cikarici ciktisinin (tools/audio-features) hard gate karsisindaki durumunu ozetler.
// Yalniz sayar: esik degistirmez, depolamaya yazmaz, baseline kosmaz.
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  DEFAULT_HARD_GATE_CONFIG,
  applyHardGate,
  audioFeaturesTrackToNodes,
  parseAudioFeaturesDocument,
  type TransitionNode,
} from '../../src/services/transition';

function increment(counter: Map<string, number>, key: string): void {
  counter.set(key, (counter.get(key) ?? 0) + 1);
}

function formatCounter(counter: Map<string, number>): string {
  if (counter.size === 0) return '-';
  return [...counter.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([key, count]) => `${key}=${count}`)
    .join(', ');
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const inputIndex = argv.indexOf('--input');
  const inputPath = inputIndex >= 0 ? argv[inputIndex + 1]?.trim() : undefined;
  if (!inputPath) {
    console.error('Usage: pnpm run audio:report -- --input <features.json>');
    process.exitCode = 1;
    return;
  }

  const raw = JSON.parse(await fs.readFile(path.resolve(process.cwd(), inputPath), 'utf-8')) as {
    failures?: unknown;
  };
  const parsed = parseAudioFeaturesDocument(raw);
  if (!parsed.ok) {
    console.error(`Gecersiz ses ozellikleri dosyasi: ${parsed.errors.join(' ')}`);
    process.exitCode = 1;
    return;
  }

  const { document } = parsed;
  const minConfidence = DEFAULT_HARD_GATE_CONFIG.minEventConfidence;
  const rawMomentCount = document.tracks.reduce((sum, track) => sum + track.moments.length, 0);
  const nodes: TransitionNode[] = document.tracks.flatMap((track) => audioFeaturesTrackToNodes(track));

  const momentsByEvent = new Map<string, number>();
  const lowConfidenceByEvent = new Map<string, number>();
  nodes.forEach((node) => {
    increment(momentsByEvent, node.eventType);
    if (node.eventConfidence < minConfidence) increment(lowConfidenceByEvent, node.eventType);
  });
  const lowConfidenceCount = [...lowConfidenceByEvent.values()].reduce((sum, count) => sum + count, 0);

  let pairCount = 0;
  let confidencePassCount = 0;
  let hardGatePassCount = 0;
  const reasonCounts = new Map<string, number>();
  const passByEventPair = new Map<string, number>();
  const passBySourceTrack = new Map<string, number>(document.tracks.map((track) => [track.trackId, 0]));
  nodes.forEach((source) => {
    nodes.forEach((target) => {
      if (source.trackId === target.trackId) return;
      pairCount += 1;
      const gate = applyHardGate(source, target);
      gate.reasons.forEach((reason) => increment(reasonCounts, reason));
      if (!gate.reasons.includes('LOW_EVENT_CONFIDENCE')) confidencePassCount += 1;
      if (gate.passed) {
        hardGatePassCount += 1;
        increment(passByEventPair, `${source.eventType}->${target.eventType}`);
        increment(passBySourceTrack, source.trackId);
      }
    });
  });
  const stuckSourceTracks = [...passBySourceTrack.entries()]
    .filter(([, count]) => count === 0)
    .map(([trackId]) => trackId);
  const extractorFailureCount = Array.isArray(raw.failures) ? raw.failures.length : 0;

  console.log(`Ses ozellikleri raporu: ${inputPath}`);
  console.log(`Cikarici: ${document.extractorName} ${document.extractorVersion}`);
  console.log(
    `Parca: ${document.tracks.length} gecerli | ${document.rejectedTracks.length} reddedildi | ${extractorFailureCount} cikarici hatasi`
  );
  document.rejectedTracks.forEach((track) => console.log(`  reddedildi: ${track.trackId} (${track.reason})`));
  console.log(`Moment: ${nodes.length} (dosyada ${rawMomentCount}; uygulama parca basina en cok 16 tutar)`);
  console.log(`Olay tipi basina moment: ${formatCounter(momentsByEvent)}`);
  console.log(
    `Guveni < ${minConfidence} olan moment: ${lowConfidenceCount}/${nodes.length} (${formatCounter(lowConfidenceByEvent)})`
  );
  console.log(`Aday (parcalar arasi kaynak->hedef moment cifti): ${pairCount}`);
  console.log(`  minEventConfidence ${minConfidence} sonrasi kalan: ${confidencePassCount}`);
  console.log(`  tum hard gate sonrasi kalan: ${hardGatePassCount}`);
  console.log(`  ret nedenleri (cift basina birden cok olabilir): ${formatCounter(reasonCounts)}`);
  console.log(`  gecen ciftlerin olay tipi: ${formatCounter(passByEventPair)}`);
  console.log(
    `Hard gate gecen adayi olmayan kaynak parca: ${stuckSourceTracks.length}/${document.tracks.length}`
      + (stuckSourceTracks.length > 0 ? ` (${stuckSourceTracks.join(', ')})` : '')
  );
  console.log(
    'Not: havuz yalniz bu dosyadaki parcalar; uygulamada kutuphanedeki sentetik parcalar da aday olur. '
      + 'Uygulama gate gecemeyen adayi silmez, siralamada sona atar.'
  );
}

void main().catch((error) => {
  console.error('audio:report failed:', error);
  process.exitCode = 1;
});
