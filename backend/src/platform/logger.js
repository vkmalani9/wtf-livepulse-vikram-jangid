import pino from 'pino';

/**
 * Paths scrubbed from every log line. Connection strings embed passwords, and request headers
 * may carry credentials once an authentication layer is added.
 */
const REDACTED_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'headers.authorization',
  'headers.cookie',
  '*.password',
  '*.connectionString',
  'config.database.appUrl',
  'config.database.adminUrl',
];

/**
 * Creates the process-wide structured logger.
 *
 * @param {{ level: string, format: 'json' | 'pretty' }} options
 * @returns {import('pino').Logger}
 */
export function createLogger({ level, format }) {
  return pino({
    level,
    base: { service: 'livepulse-backend' },
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: { paths: REDACTED_PATHS, censor: '[redacted]' },
    ...(format === 'pretty'
      ? {
          transport: {
            target: 'pino-pretty',
            options: {
              colorize: true,
              translateTime: 'SYS:HH:MM:ss',
              ignore: 'pid,hostname,service',
            },
          },
        }
      : {}),
  });
}

/** Logger that discards output, for tests and tooling. */
export const silentLogger = pino({ level: 'silent' });
