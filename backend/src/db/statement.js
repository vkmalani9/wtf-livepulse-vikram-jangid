/**
 * Named statements for the request path.
 *
 * node-postgres sends a query with a `name` as a server-side prepared statement: PostgreSQL
 * parses and plans it once per pooled connection and later executions reuse that work. Unnamed
 * queries are re-planned on every call, which for the multi-join read models costs more than
 * executing them. Names are stable and unique, and each name always maps to the same text.
 *
 * @param {string} name
 * @param {string} text
 */
export function statement(name, text) {
  const prepared = Object.freeze({ name, text });
  /**
   * @param {unknown[]} [values]
   * @returns {import('pg').QueryConfig}
   */
  return (values = []) => ({ ...prepared, values });
}
