/**
 * Two projects keep fast, I/O-free unit tests separate from integration tests that exercise
 * the HTTP stack and, from the data phase onward, a real PostgreSQL instance.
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
    },
  ],
  coverageProvider: 'v8',
  collectCoverageFrom: ['src/**/*.js'],
  coverageDirectory: 'coverage',
  coverageReporters: ['text-summary', 'json-summary', 'lcov'],
};
