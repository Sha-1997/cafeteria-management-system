// Authentication + role checks.
//
// Login issues a JWT inside an httpOnly cookie: JavaScript in the browser
// cannot read it (protects against token theft via XSS). Locally the
// client and server are same-site, so SameSite=Lax works; in production
// the client (e.g. Vercel) and server (e.g. Render) are different sites,
// so the cookie needs SameSite=None + Secure to be sent at all.

import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import type { AuthUser, Role } from '../types.js';
import { HttpError } from '../utils/httpError.js';

interface TokenPayload {
  sub: number;
  name: string;
  email: string;
  role: Role;
}

export function issueAuthCookie(res: Response, user: AuthUser): void {
  const token = jwt.sign(
    { sub: user.id, name: user.name, email: user.email, role: user.role },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn },
  );
  res.cookie(config.cookieName, token, {
    httpOnly: true,
    sameSite: config.isProduction ? 'none' : 'lax',
    secure: config.isProduction,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

export function clearAuthCookie(res: Response): void {
  res.clearCookie(config.cookieName, {
    httpOnly: true,
    sameSite: config.isProduction ? 'none' : 'lax',
    secure: config.isProduction,
    path: '/',
  });
}

/** Read the login cookie (if any). Returns the user payload or null. */
export function readAuthUser(req: Request): AuthUser | null {
  const token = req.cookies?.[config.cookieName] as string | undefined;
  if (!token) return null;
  try {
    const payload = jwt.verify(token, config.jwtSecret) as unknown as TokenPayload;
    if (
      typeof payload.sub !== 'number' ||
      typeof payload.name !== 'string' ||
      typeof payload.email !== 'string' ||
      (payload.role !== 'owner' && payload.role !== 'cashier')
    ) {
      return null;
    }
    return { id: payload.sub, name: payload.name, email: payload.email, role: payload.role };
  } catch {
    return null; // expired or tampered token — treated as logged out
  }
}

/** Route guard: must be logged in. */
export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  const user = readAuthUser(req);
  if (!user) return next(new HttpError(401, 'Please log in to continue.'));
  req.user = user;
  return next();
}

/** Route guard: owner role only (deletes, settings, user management). */
export function requireOwner(req: Request, _res: Response, next: NextFunction): void {
  if (!req.user) return next(new HttpError(401, 'Please log in to continue.'));
  if (req.user.role !== 'owner') {
    return next(new HttpError(403, 'Only the owner can do this.'));
  }
  return next();
}
