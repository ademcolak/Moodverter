import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';

function runCli(args: string[]): Promise<string> {
  const workspaceRoot = path.resolve(__dirname, '..', '..');
  const cliPath = path.resolve(__dirname, '../tools/cli/audio-features-report.cli.js');
  return new Promise((resolve, reject) => {
    execFile(process.execPath, [cliPath, ...args], { cwd: workspaceRoot }, (error, stdout, stderr) => {
      if (error) {
        reject(new Error(`audio-features-report cli failed: ${stderr || error.message}`));
        return;
      }
      resolve(stdout);
    });
  });
}

test('audio-features-report cli counts moments and hard gate survivors for the sample output', async () => {
  const stdout = await runCli(['--input', 'tools/audio-features/sample-output.json']);

  assert.match(stdout, /Olay tipi basina moment: percussive-hit=6, silence-break=1/);
  assert.match(stdout, /Guveni < 0\.45 olan moment: 0\/7/);
  // 3 x 4 moment, iki yonde.
  assert.match(stdout, /kaynak->hedef moment cifti\): 24/);
  assert.match(stdout, /minEventConfidence 0\.45 sonrasi kalan: 24/);
  // 120 ve 100 BPM parcalar tempo kapisinda elenir.
  assert.match(stdout, /tum hard gate sonrasi kalan: 0/);
});
