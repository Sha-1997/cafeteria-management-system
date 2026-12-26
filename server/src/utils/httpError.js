// An error with an HTTP status code and a clean, user-facing message.
// Anything that is NOT an HttpError is treated as an internal error:
// logged on the server, answered with a generic message (no stack
// traces or database details ever reach the client).

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function badRequest(message) {
  return new HttpError(400, message);
}

export function notFound(label = 'Record') {
  return new HttpError(404, `That ${label} no longer exists.`);
}

/** Throw a 400 with the first validation error found. */
export function guard(error) {
  if (error) throw badRequest(error);
}

/** Wrap an async route handler so errors reach the error middleware. */
export function asyncHandler(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}
