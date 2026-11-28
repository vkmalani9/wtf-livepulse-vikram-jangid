import { resetTestDatabase } from '../support/database.js';

/** Rebuilds the integration-test schema once per run; the first suite seeds it. */
export default async function globalSetup() {
  await resetTestDatabase();
}
