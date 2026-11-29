import { z } from 'zod';
import { API_ENDPOINTS, ErrorEnvelope } from '@livepulse/contracts/api';

const ERROR_DESCRIPTIONS = Object.freeze({
  400: 'Validation failed',
  403: 'Not allowed for this resource',
  404: 'Not found',
  409: 'Conflicts with the current state',
  413: 'Request body too large',
  429: 'Rate limit exceeded',
  500: 'Unexpected server error',
});

/** @param {import('zod').ZodType} schema @param {'input' | 'output'} io */
const jsonSchema = (schema, io) => {
  const { $schema: _dialect, ...rest } = /** @type {Record<string, unknown>} */ (
    z.toJSONSchema(schema, { io, unrepresentable: 'any' })
  );
  return rest;
};

/** `/api/gyms/:id/live` → `/api/gyms/{id}/live` @param {string} path */
const toOpenApiPath = (path) => path.replace(/:(\w+)/g, '{$1}');

/**
 * @param {'path' | 'query'} location
 * @param {import('zod').ZodType | undefined} schema
 */
const parametersFrom = (location, schema) => {
  if (!schema) {
    return [];
  }
  const shape = /** @type {{ properties?: Record<string, object>, required?: string[] }} */ (
    jsonSchema(schema, 'input')
  );
  return Object.entries(shape.properties ?? {}).map(([name, property]) => ({
    name,
    in: location,
    required: location === 'path' || (shape.required ?? []).includes(name),
    schema: property,
  }));
};

/**
 * Builds an OpenAPI 3.1 document from the contract endpoint catalogue. Request schemas are
 * rendered as clients send them (before coercion and defaults); response schemas as the server
 * returns them.
 *
 * @returns {Record<string, any>}
 */
export function buildOpenApiDocument() {
  /** @type {Record<string, Record<string, object>>} */
  const paths = {};
  for (const endpoint of API_ENDPOINTS) {
    const path = toOpenApiPath(endpoint.path);
    const errors = [400, ...(endpoint.errors ?? []), ...(endpoint.body ? [413] : []), 429, 500];
    paths[path] ??= {};
    paths[path][endpoint.method] = {
      tags: [endpoint.tag],
      summary: endpoint.summary,
      parameters: [
        ...parametersFrom('path', endpoint.params),
        ...parametersFrom('query', endpoint.query),
      ],
      ...(endpoint.body && {
        requestBody: {
          required: true,
          content: { 'application/json': { schema: jsonSchema(endpoint.body, 'input') } },
        },
      }),
      responses: {
        200: {
          description: 'Success',
          content: { 'application/json': { schema: jsonSchema(endpoint.response, 'output') } },
        },
        ...Object.fromEntries(
          [...new Set(errors)].map((status) => [
            status,
            {
              description:
                ERROR_DESCRIPTIONS[/** @type {keyof typeof ERROR_DESCRIPTIONS} */ (status)],
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorEnvelope' } },
              },
            },
          ]),
        ),
      },
    };
  }

  paths['/livez'] = {
    get: {
      tags: ['Operations'],
      summary: 'Liveness: the process can serve requests',
      responses: { 200: { description: 'Alive' } },
    },
  };
  paths['/readyz'] = {
    get: {
      tags: ['Operations'],
      summary: 'Readiness: database reachable, seed present, realtime listener connected',
      responses: { 200: { description: 'Ready' }, 503: { description: 'A check is failing' } },
    },
  };

  return {
    openapi: '3.1.0',
    info: {
      title: 'WTF LivePulse API',
      version: '1.0.0',
      description:
        'Read models and controls for the LivePulse operations dashboard. Live updates are ' +
        'delivered over the WebSocket at `/ws` (see docs/api/realtime-protocol.md). All ' +
        'timestamps are ISO-8601 with offset; money is in rupees.',
    },
    servers: [{ url: '/' }],
    paths,
    components: { schemas: { ErrorEnvelope: jsonSchema(ErrorEnvelope, 'output') } },
  };
}
