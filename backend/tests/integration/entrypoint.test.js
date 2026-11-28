import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const backendRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

/**
 * Runs the container entry point as a real process.
 *
 * @param {Record<string, string>} env
 * @returns {Promise<{ code: number | null, stderr: string }>}
 */
function runEntrypoint(env) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(process.execPath, ['src/app.js'], {
      cwd: backendRoot,
      env: { PATH: process.env.PATH ?? '', ...env },
    });
    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += String(chunk);
    });
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error('entry point did not exit'));
    }, 15_000);
    child.on('exit', (code) => {
      clearTimeout(timer);
      resolvePromise({ code, stderr });
    });
  });
}

describe('node src/app.js', () => {
  it('loads the server module and exits with an explanation when configuration is invalid', async () => {
    const secret = 'entrypoint-sentinel-value';
    const { code, stderr } = await runEntrypoint({ DATABASE_URL: secret });
    expect(code).toBe(1);
    expect(stderr).toContain('LivePulse backend failed to start: Invalid configuration');
    expect(stderr).toContain('DATABASE_URL');
    expect(stderr).not.toContain(secret);
  });
});
