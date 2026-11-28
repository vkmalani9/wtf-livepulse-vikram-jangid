/**
 * Runs Jest with native ES module support. Jest resolves from the workspace root, so the binary
 * is located through Node resolution rather than a relative path; this keeps `npm test` working
 * on every platform without shell-specific environment syntax.
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const jestManifestPath = require.resolve('jest/package.json');
const jestManifest = require(jestManifestPath);
const jestBinField =
  typeof jestManifest.bin === 'string' ? jestManifest.bin : jestManifest.bin.jest;
const jestBin = resolve(dirname(jestManifestPath), jestBinField);
const backendRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const child = spawn(
  process.execPath,
  [
    '--experimental-vm-modules',
    '--disable-warning=ExperimentalWarning',
    jestBin,
    ...process.argv.slice(2),
  ],
  { cwd: backendRoot, stdio: 'inherit' },
);

child.on('exit', (code, signal) => {
  process.exit(signal ? 1 : (code ?? 1));
});
