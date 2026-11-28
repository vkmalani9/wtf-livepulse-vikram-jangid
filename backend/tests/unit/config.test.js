import { ConfigError, loadConfig } from '../../src/config/index.js';

const BASE_ENV = { DATABASE_URL: 'postgres://app:pw@db:5432/livepulse' };

describe('loadConfig', () => {
  it('applies documented defaults', () => {
    const config = loadConfig(BASE_ENV);
    expect(config.port).toBe(3001);
    expect(config.env).toBe('development');
    expect(config.allowedOrigins).toEqual(['http://localhost:3000', 'http://localhost:5173']);
    expect(config.anomalies.demoHours).toBe('off');
    expect(config.log).toEqual({ level: 'info', format: 'json' });
  });

  it('falls back to the application URL when no admin URL is configured', () => {
    const config = loadConfig(BASE_ENV);
    expect(config.database.adminUrl).toBe(BASE_ENV.DATABASE_URL);
  });

  it('parses comma-separated origins and numeric settings', () => {
    const config = loadConfig({
      ...BASE_ENV,
      ALLOWED_ORIGINS: 'http://localhost:3000, http://127.0.0.1:3000',
      PORT: '4000',
      DB_POOL_MAX: '4',
    });
    expect(config.allowedOrigins).toEqual(['http://localhost:3000', 'http://127.0.0.1:3000']);
    expect(config.port).toBe(4000);
    expect(config.database.poolMax).toBe(4);
  });

  it('returns an immutable object', () => {
    const config = loadConfig(BASE_ENV);
    expect(Object.isFrozen(config)).toBe(true);
    expect(Object.isFrozen(config.database)).toBe(true);
  });

  it('rejects invalid input without echoing secret values', () => {
    const sentinel = 'sentinel-value-that-must-not-appear';
    expect(() => loadConfig({ DATABASE_URL: sentinel })).toThrow(ConfigError);
    try {
      loadConfig({ DATABASE_URL: sentinel, PORT: '70000', ANOMALY_DEMO_HOURS: 'sometimes' });
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError);
      const message = /** @type {Error} */ (error).message;
      expect(message).toContain('DATABASE_URL');
      expect(message).toContain('PORT');
      expect(message).toContain('ANOMALY_DEMO_HOURS');
      expect(message).not.toContain(sentinel);
    }
  });

  it('requires a database URL', () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
  });
});
