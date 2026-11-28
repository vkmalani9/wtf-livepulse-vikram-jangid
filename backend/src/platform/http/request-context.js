import { randomUUID } from 'node:crypto';

/** Inbound request ids are accepted only in a conservative format to keep logs clean. */
const ACCEPTABLE_REQUEST_ID = /^[A-Za-z0-9_-]{8,64}$/;

/**
 * Assigns each request a correlation id, reusing a well-formed `X-Request-Id` from upstream,
 * and echoes it on the response so clients and logs can be matched.
 *
 * @returns {import('express').RequestHandler}
 */
export function requestContext() {
  return (req, res, next) => {
    const inbound = req.get('x-request-id');
    const id = inbound && ACCEPTABLE_REQUEST_ID.test(inbound) ? inbound : randomUUID();
    res.locals.requestId = id;
    res.setHeader('X-Request-Id', id);
    next();
  };
}
