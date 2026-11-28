import { ERROR_CODES } from '@livepulse/contracts/api';
import { AppError, NotFoundError, toErrorEnvelope } from '../errors.js';

/**
 * Terminal handler for unmatched routes.
 *
 * @returns {import('express').RequestHandler}
 */
export function notFound() {
  return (req, _res, next) => next(new NotFoundError(`No route for ${req.method} ${req.path}`));
}

/**
 * Converts any thrown value into the public error envelope.
 *
 * Known application errors keep their code and message. Body-parser failures are mapped to
 * client errors. Everything else becomes a generic 500: the cause is logged with the request id
 * but never returned, so stack traces and SQL never leave the process.
 *
 * @param {import('pino').Logger} logger
 * @returns {import('express').ErrorRequestHandler}
 */
export function errorHandler(logger) {
  return (error, _req, res, _next) => {
    const appError = normalise(error);
    if (appError.status >= 500) {
      logger.error({ requestId: res.locals.requestId, err: error }, 'unhandled request error');
    }
    if (appError.code === ERROR_CODES.RATE_LIMITED) {
      res.setHeader('Retry-After', '60');
    }
    res.status(appError.status).json(toErrorEnvelope(appError, res.locals.requestId));
  };
}

/**
 * @param {unknown} error
 * @returns {AppError}
 */
function normalise(error) {
  if (error instanceof AppError) {
    return error;
  }
  const type =
    typeof error === 'object' && error !== null && 'type' in error ? error.type : undefined;
  if (type === 'entity.parse.failed') {
    return new AppError(ERROR_CODES.VALIDATION_FAILED, 'Request body is not valid JSON');
  }
  if (type === 'entity.too.large') {
    return new AppError(ERROR_CODES.PAYLOAD_TOO_LARGE, 'Request body exceeds the size limit');
  }
  return new AppError(ERROR_CODES.INTERNAL, 'An unexpected error occurred', { cause: error });
}
