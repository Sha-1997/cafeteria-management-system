// Authentication + role checks.
//
// Login issues a JWT inside an httpOnly cookie: JavaScript in the browser
// cannot read it (protects against token theft via XSS), SameSite=Lax
// limits cross-site sending (CSRF protection), and Secure is set in
// production so it only travels over HTTPS.

import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { HttpError } from '../utils/httpError.js';

export function issueAuthCookie(res, user) {
  const token = jwt.sign(
    { sub: user.id, name: user.name, email: user.email, role: user.role },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn },
  );
  res.cookie(config.cookieName, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProduction,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

export function clearAuthCookie(res) {
  res.clearCookie(config.cookieName, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProduction,
    path: '/',
  });
}

/** Read the login cookie (if any). Returns the user payload or null. */
export function readAuthUser(req) {
  const token = req.cookies?.[config.cookieName];
  if (!token) return null;
  try {
    const payload = jwt.verify(token, config.jwtSecret);
    return { id: payload.sub, name: payload.name, email: payload.email, role: payload.role };
  } catch {
    return null; // expired or tampered token — treated as logged out
  }
}

/** Route guard: must be logged in. */
export function requireAuth(req, res, next) {
  const user = readAuthUser(req);
  if (!user) return next(new HttpError(401, 'Please log in to continue.'));
  req.user = user;
  return next();
}

/** Route guard: owner role only (deletes, settings, user management). */
export function requireOwner(req, res, next) {
  if (!req.user) return next(new HttpError(401, 'Please log in to continue.'));
  if (req.user.role !== 'owner') {
    return next(new HttpError(403, 'Only the owner can do this.'));
  }
  return next();
}
