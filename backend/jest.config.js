/**
 * Two projects: fast, I/O-free unit tests, and integration tests that drive the real HTTP
 * stack, services, WebSocket gateway and scheduler against an isolated PostgreSQL database.
 *
 * The integration project rebuilds its database schema from the production migrations before
 * each run (global setup), and runs serially because suites share that database.
 *
 * @type {import('jest').Config}
 */
const shared = {
  testEnvironment: 'node',
  transform: {},
};

export default {
  projects: [
    { ...shared, displayName: 'unit', testMatch: ['<rootDir>/tests/unit/**/*.test.js'] },
    {
      ...shared,
      displayName: 'integration',
      testMatch: ['<rootDir>/tests/integration/**/*.test.js'],
      globalSetup: '<rootDir>/tests/integration/global-setup.js',
      setupFilesAfterEnv: ['<rootDir>/tests/integration/setup.js'],
    },
  ],
  coverageProvider: 'v8',
  collectCoverageFrom: [
    'src/**/*.js',
    // Process wiring (signals, ports, start-up order) is exercised by the container cold start
    // and the end-to-end suite rather than in-process tests.
    '!src/server.js',
    // Type declarations only (JSDoc typedefs); no executable code.
    '!src/domain/anomalies/types.js',
  ],
  coverageThreshold: {
    global: { statements: 85, lines: 85, functions: 85, branches: 80 },
  },
  coverageDirectory: 'coverage',
  coverageReporters: ['text', 'text-summary', 'json-summary', 'lcov'],
};
