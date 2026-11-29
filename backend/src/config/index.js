import { z } from 'zod';

const csv = z.string().transform((raw) =>
  raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean),
);

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  DATABASE_URL: z.string().url(),
  ADMIN_DATABASE_URL: z.string().url().optional(),
  // zod applies defaults to the parsed output, so the default is the list itself.
  ALLOWED_ORIGINS: csv.default(['http://localhost:3000', 'http://localhost:5173']),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  LOG_FORMAT: z.enum(['json', 'pretty']).default('json'),
  ANOMALY_DEMO_HOURS: z.enum(['off', 'always']).default('off'),
  DB_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  DB_STATEMENT_TIMEOUT_MS: z.coerce.number().int().min(100).default(2_000),
  DB_CONNECT_ATTEMPTS: z.coerce.number().int().min(1).default(12),
  SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().min(1_000).default(10_000),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(1),
});

/**
 * @typedef {object} AppConfig
 * @property {'development' | 'test' | 'production'} env
 * @property {number} port
 * @property {{ appUrl: string, adminUrl: string, poolMax: number, statementTimeoutMs: number, connectAttempts: number }} database
 * @property {readonly string[]} allowedOrigins
 * @property {{ level: string, format: 'json' | 'pretty' }} log
 * @property {{ demoHours: 'off' | 'always' }} anomalies
 * @property {number} shutdownTimeoutMs
 * @property {number} trustProxyHops
 */

/** Raised when the environment does not describe a runnable configuration. */
export class ConfigError extends Error {
  /**
   * @param {string[]} problems Human-readable problems; never contains variable values.
   */
  constructor(problems) {
    super(`Invalid configuration: ${problems.join('; ')}`);
    this.name = 'ConfigError';
    this.problems = problems;
  }
}

/**
 * Parses and validates the process environment once at boot.
 *
 * Validation messages name the offending variable but never echo its value, because several
 * variables carry credentials.
 *
 * @param {Record<string, string | undefined>} [env]
 * @returns {Readonly<AppConfig>}
 * @throws {ConfigError}
 */
export function loadConfig(env = process.env) {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map(
      (issue) => `${issue.path.join('.') || 'environment'}: ${issue.message}`,
    );
    throw new ConfigError(problems);
  }
  const values = parsed.data;
  return Object.freeze({
    env: values.NODE_ENV,
    port: values.PORT,
    database: Object.freeze({
      appUrl: values.DATABASE_URL,
      adminUrl: values.ADMIN_DATABASE_URL ?? values.DATABASE_URL,
      poolMax: values.DB_POOL_MAX,
      statementTimeoutMs: values.DB_STATEMENT_TIMEOUT_MS,
      connectAttempts: values.DB_CONNECT_ATTEMPTS,
    }),
    allowedOrigins: Object.freeze([...values.ALLOWED_ORIGINS]),
    log: Object.freeze({ level: values.LOG_LEVEL, format: values.LOG_FORMAT }),
    anomalies: Object.freeze({ demoHours: values.ANOMALY_DEMO_HOURS }),
    shutdownTimeoutMs: values.SHUTDOWN_TIMEOUT_MS,
    trustProxyHops: values.TRUST_PROXY_HOPS,
  });
}
