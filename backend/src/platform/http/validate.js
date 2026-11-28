import { ValidationError, detailsFromZodIssues } from '../errors.js';

/**
 * @typedef {object} RequestSchemas
 * @property {import('zod').ZodTypeAny} [params]
 * @property {import('zod').ZodTypeAny} [query]
 * @property {import('zod').ZodTypeAny} [body]
 */

/**
 * Validates request parts against contract schemas and exposes the parsed values on
 * `res.locals.valid`. Handlers read only parsed values, so defaults and coercions defined in
 * the contracts apply uniformly and raw input never reaches a query.
 *
 * Parts without a schema are rejected when non-empty, which keeps undocumented input out.
 *
 * @param {RequestSchemas} schemas
 * @returns {import('express').RequestHandler}
 */
export function validate(schemas) {
  return (req, res, next) => {
    /** @type {Record<string, unknown>} */
    const valid = {};
    /** @type {import('../errors.js').ErrorDetail[]} */
    const details = [];

    for (const part of /** @type {const} */ (['params', 'query', 'body'])) {
      const schema = schemas[part];
      const input = req[part];
      if (!schema) {
        if (part !== 'params' && hasContent(input)) {
          details.push({ path: part, issue: 'Not accepted by this endpoint' });
        }
        continue;
      }
      const result = schema.safeParse(input ?? {});
      if (result.success) {
        valid[part] = result.data;
      } else {
        details.push(...detailsFromZodIssues(result.error.issues, part));
      }
    }

    if (details.length > 0) {
      next(new ValidationError(details));
      return;
    }
    res.locals.valid = valid;
    next();
  };
}

/** @param {unknown} value */
function hasContent(value) {
  return value !== null && typeof value === 'object' && Object.keys(value).length > 0;
}
