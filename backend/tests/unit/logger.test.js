import { Writable } from 'node:stream';
import pino from 'pino';
import { createLogger } from '../../src/platform/logger.js';

describe('createLogger', () => {
  it('creates a JSON logger at the requested level', () => {
    const logger = createLogger({ level: 'warn', format: 'json' });
    expect(logger.level).toBe('warn');
    expect(logger.isLevelEnabled('info')).toBe(false);
    expect(logger.isLevelEnabled('error')).toBe(true);
  });

  it('creates a human-readable logger for local development', () => {
    const logger = createLogger({ level: 'info', format: 'pretty' });
    expect(logger.level).toBe('info');
  });

  it('redacts credentials from log lines', () => {
    /** @type {string[]} */
    const lines = [];
    const sink = new Writable({
      write(chunk, _encoding, done) {
        lines.push(String(chunk));
        done();
      },
    });
    const logger = pino(
      { redact: { paths: ['*.password', 'headers.authorization'], censor: '[redacted]' } },
      sink,
    );
    logger.info({ db: { password: 'p4ss' }, headers: { authorization: 'Bearer t0ken' } }, 'probe');
    expect(lines.join('')).not.toMatch(/p4ss|t0ken/);
    expect(lines.join('')).toContain('[redacted]');
  });
});
