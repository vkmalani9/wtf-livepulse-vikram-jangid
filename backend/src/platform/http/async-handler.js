/**
 * Adapts an async route handler for Express 4, which does not forward rejected promises to the
 * error middleware on its own.
 *
 * @param {(req: import('express').Request, res: import('express').Response) => Promise<unknown>} handler
 * @returns {import('express').RequestHandler}
 */
export function asyncHandler(handler) {
  return (req, res, next) => {
    handler(req, res).catch(next);
  };
}
