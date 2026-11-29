import { randomUUID } from 'node:crypto';

/** Inbound request ids are accepted only in a conservative format to keep logs clean. */
const ACCEPTABLE_REQUEST_ID = /^[A-Za-z0-9_-]{8,64}$/;

/**
 * Assigns each request a correlation id, reusing a well-formed `X-Request-Id` from upstream,
 * and echoes it on the response so clients and logs can be matched.
 *
 * Also reports server processing time in a `Server-Timing` header (`app;dur=<ms>`), measured
 * up to the moment headers are written. Clients and tooling can then separate application
 * time from network and proxy time without access to server logs.
 *
 * @returns {import('express').RequestHandler}
 */
export function requestContext() {
  return (req, res, next) => {
    const startedAt = process.hrtime.bigint();
    const inbound = req.get('x-request-id');
    const id = inbound && ACCEPTABLE_REQUEST_ID.test(inbound) ? inbound : randomUUID();
    res.locals.requestId = id;
    res.setHeader('X-Request-Id', id);

    const writeHead = res.writeHead;
    res.writeHead = /** @type {typeof res.writeHead} */ (
      function writeHeadWithTiming(...args) {
        if (!res.headersSent) {
          const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
          res.setHeader('Server-Timing', `app;dur=${durationMs.toFixed(2)}`);
        }
        return writeHead.apply(this, /** @type {any} */ (args));
      }
    );
    next();
  };
}
