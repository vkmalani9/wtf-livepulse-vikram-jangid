import { jest } from '@jest/globals';

// The first suite seeds ~265k rows into the test database; later suites reuse it.
jest.setTimeout(90_000);
