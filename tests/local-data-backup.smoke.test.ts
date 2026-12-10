import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserMocks, resetBrowserMocks } from './helpers/browser-mocks';
import {
  applyLocalDataBackup,
  collectLocalDataBackup,
  countLocalDataKeys,
  ONE_TIME_DATA_RESET_KEY,
  parseLocalDataBackup,
} from '../src/services/local-data-backup';
import { setBenchmarkSeedTrackIds, getBenchmarkSeedTrackIds } from '../src/services/transition';

installBrowserMocks();

test.beforeEach(() => {
  resetBrowserMocks();
});

test('backup collects app keys only and leaves out the reset marker', () => {
  localStorage.setItem(ONE_TIME_DATA_RESET_KEY, '1');
  localStorage.setItem('someone_else', 'x');
  setBenchmarkSeedTrackIds(['seed-1', 'seed-2']);

  const backup = collectLocalDataBackup(localStorage, new Date('2026-12-10T00:00:00Z'));
  assert.equal(backup.version, 1);
  assert.equal(backup.exportedAt, '2026-12-10T00:00:00.000Z');
  assert.deepEqual(Object.keys(backup.data), ['moodverter_transition_benchmark_seed_ids']);
  assert.equal(countLocalDataKeys(localStorage), 1);
});

test('backup round trip replaces current data, keeps marker and foreign keys', () => {
  localStorage.setItem(ONE_TIME_DATA_RESET_KEY, '1');
  setBenchmarkSeedTrackIds(['seed-1', 'seed-2']);
  const text = JSON.stringify(collectLocalDataBackup(localStorage));

  setBenchmarkSeedTrackIds(['other']);
  localStorage.setItem('moodverter_youtube_recent', '[]');
  localStorage.setItem('someone_else', 'x');

  const parsed = parseLocalDataBackup(text);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  applyLocalDataBackup(localStorage, parsed.backup);

  assert.deepEqual(getBenchmarkSeedTrackIds(), ['seed-1', 'seed-2']);
  assert.equal(localStorage.getItem('moodverter_youtube_recent'), null);
  assert.equal(localStorage.getItem(ONE_TIME_DATA_RESET_KEY), '1');
  assert.equal(localStorage.getItem('someone_else'), 'x');
});

test('backup parse rejects broken and foreign files', () => {
  const valid = { format: 'moodverter-local-data', version: 1, exportedAt: '', data: { moodverter_a: '1' } };
  const cases: Array<[string, RegExp]> = [
    ['{not json', /JSON/],
    [JSON.stringify([{ videoId: 'abc' }]), /yedek dosyası değil/],
    [JSON.stringify({ schemaVersion: 1, tracks: [] }), /yedek dosyası değil/],
    [JSON.stringify({ ...valid, version: 2 }), /sürümü/],
    [JSON.stringify({ ...valid, data: [] }), /veri alanı/],
    [JSON.stringify({ ...valid, data: { other_key: '1' } }), /ait olmayan/],
    [JSON.stringify({ ...valid, data: { moodverter_a: { nested: true } } }), /metin olmayan/],
    [JSON.stringify({ ...valid, data: {} }), /boş/],
    [JSON.stringify({ ...valid, data: { [ONE_TIME_DATA_RESET_KEY]: '1' } }), /boş/],
  ];
  for (const [text, pattern] of cases) {
    const result = parseLocalDataBackup(text);
    assert.equal(result.ok, false, text);
    if (!result.ok) assert.match(result.error, pattern);
  }
  assert.equal(parseLocalDataBackup(JSON.stringify(valid)).ok, true);
});

test('backup apply restores previous data when a write fails', () => {
  setBenchmarkSeedTrackIds(['keep-me']);
  const before = collectLocalDataBackup(localStorage).data;
  const failing = {
    get length() {
      return localStorage.length;
    },
    key: (index: number) => localStorage.key(index),
    getItem: (key: string) => localStorage.getItem(key),
    removeItem: (key: string) => localStorage.removeItem(key),
    setItem: (key: string, value: string) => {
      if (key === 'moodverter_b') throw new Error('quota');
      localStorage.setItem(key, value);
    },
  };

  assert.throws(
    () =>
      applyLocalDataBackup(failing, {
        format: 'moodverter-local-data',
        version: 1,
        exportedAt: '',
        data: { moodverter_a: '1', moodverter_b: '2' },
      }),
    /quota/
  );
  assert.deepEqual(collectLocalDataBackup(localStorage).data, before);
});
