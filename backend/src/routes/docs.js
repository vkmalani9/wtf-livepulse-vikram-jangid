import { Router } from 'express';
import { buildOpenApiDocument } from '../platform/http/openapi.js';

/** @param {unknown} value */
const escapeHtml = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (char) =>
      /** @type {Record<string, string>} */ ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[char],
  );

/**
 * @param {Record<string, any>} schema
 * @returns {string}
 */
const typeLabel = (schema) => {
  if (schema.enum)
    return schema.enum.map((/** @type {unknown} */ value) => JSON.stringify(value)).join(' | ');
  if (schema.const !== undefined) return JSON.stringify(schema.const);
  if (schema.anyOf) return schema.anyOf.map(typeLabel).join(' | ');
  if (schema.format) return `${schema.type} (${schema.format})`;
  if (schema.type === 'array') return `${typeLabel(schema.items ?? {})}[]`;
  return schema.type ?? 'any';
};

/** @param {Array<Record<string, any>>} parameters */
const parameterTable = (parameters) =>
  parameters.length === 0
    ? ''
    : `<table><thead><tr><th>Parameter</th><th>In</th><th>Type</th><th>Required</th></tr></thead><tbody>${parameters
        .map(
          (parameter) =>
            `<tr><td><code>${escapeHtml(parameter.name)}</code></td><td>${parameter.in}</td><td><code>${escapeHtml(typeLabel(parameter.schema))}</code>${parameter.schema.default !== undefined ? ` (default ${escapeHtml(JSON.stringify(parameter.schema.default))})` : ''}</td><td>${parameter.required ? 'yes' : 'no'}</td></tr>`,
        )
        .join('')}</tbody></table>`;

/** @param {string} title @param {unknown} schema */
const schemaBlock = (title, schema) =>
  `<details><summary>${title}</summary><pre>${escapeHtml(JSON.stringify(schema, null, 2))}</pre></details>`;

/** @param {Record<string, any>} document */
function renderReference(document) {
  const operations = Object.entries(document.paths).flatMap(([path, methods]) =>
    Object.entries(methods).map(([method, operation]) => ({ path, method, operation })),
  );
  const sections = operations
    .map(({ path, method, operation }) => {
      const success = operation.responses[200]?.content?.['application/json']?.schema;
      const statuses = Object.keys(operation.responses).join(', ');
      return `<section>
  <h3><span class="method ${method}">${method.toUpperCase()}</span> <code>${escapeHtml(path)}</code></h3>
  <p>${escapeHtml(operation.summary)} <span class="tag">${escapeHtml(operation.tags[0])}</span></p>
  ${parameterTable(operation.parameters ?? [])}
  ${operation.requestBody ? schemaBlock('Request body', operation.requestBody.content['application/json'].schema) : ''}
  ${success ? schemaBlock('Response 200', success) : ''}
  <p class="statuses">Status codes: ${statuses}</p>
</section>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(document.info.title)} reference</title>
<style>
  body { font: 15px/1.5 system-ui, sans-serif; margin: 0 auto; max-width: 960px; padding: 32px 20px; color: #141010; }
  h1 { margin-bottom: 4px; } code, pre { font-family: ui-monospace, Consolas, monospace; font-size: 13px; }
  section { border: 1px solid #e3dede; border-radius: 8px; padding: 4px 18px 10px; margin: 16px 0; }
  .method { display: inline-block; min-width: 56px; text-align: center; border-radius: 4px; padding: 1px 8px; color: #fff; font-size: 13px; }
  .get { background: #1f6f43; } .post { background: #1d4f91; } .patch { background: #9a5b00; }
  .tag { font-size: 12px; border: 1px solid #ccc; border-radius: 10px; padding: 0 8px; margin-left: 6px; color: #555; }
  table { border-collapse: collapse; margin: 8px 0; } th, td { border-bottom: 1px solid #eee; padding: 4px 12px 4px 0; text-align: left; }
  pre { background: #f7f5f5; padding: 12px; overflow: auto; border-radius: 6px; } .statuses { color: #555; font-size: 13px; }
</style>
</head>
<body>
<h1>${escapeHtml(document.info.title)}</h1>
<p>${escapeHtml(document.info.description)}</p>
<p>Machine-readable document: <a href="/api/openapi.json">/api/openapi.json</a> (OpenAPI ${document.openapi}). Errors use one envelope: <code>{ "error": { "code", "message", "requestId", "details?" } }</code>.</p>
${sections}
</body>
</html>`;
}

/**
 * API reference generated from the shared contracts: `/api/openapi.json` for tooling and
 * `/api/docs` as a static page (no scripts, so it works under the strict content security
 * policy). Both are built once at start-up.
 *
 * @returns {import('express').Router}
 */
export function docsRouter() {
  const document = buildOpenApiDocument();
  const page = renderReference(document);
  const router = Router();
  router.get('/openapi.json', (_req, res) => {
    res.set('Cache-Control', 'public, max-age=300').json(document);
  });
  router.get('/docs', (_req, res) => {
    res.set('Cache-Control', 'public, max-age=300').type('html').send(page);
  });
  return router;
}
