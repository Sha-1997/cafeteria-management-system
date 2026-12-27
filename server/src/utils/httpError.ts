// An error with an HTTP status code and a clean, user-facing message.
// Anything that is NOT an HttpError is treated as an internal error:
// logged on the server, answered with a generic message (no stack
// traces or database details ever reach the client).

import type { NextFunction, Request, RequestHandler, Response } from 'express';

export class HttpError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function badRequest(message: string): HttpError {
  return new HttpError(400, message);
}

export function notFound(label = 'Record'): HttpError {
  return new HttpError(404, `That ${label} no longer exists.`);
}

/** Throw a 400 with the first validation error found. */
export function guard(error: string | null): void {
  if (error) throw badRequest(error);
}

type AsyncRouteHandler = (
  req: Request,
  res: Response,
  next: NextFunction,
) => Promise<unknown>;

/** Wrap an async route handler so errors reach the error middleware. */
export function asyncHandler(handler: AsyncRouteHandler): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}
