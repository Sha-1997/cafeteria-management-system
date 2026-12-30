// Authentication routes.
//
// First run: when the users table is empty, POST /register creates the
// first account as OWNER. After that, registration is closed forever —
// the owner creates any further accounts (owner/cashier) from Settings.
// Passwords are stored only as bcrypt hashes, never in plain text.

import { createHash, randomBytes } from 'node:crypto';
import { Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { config } from '../config.js';
import { prisma } from '../db/prisma.js';
import { sendEmail, sendSupportEmail } from '../services/mail.js';
import {
  clearAuthCookie, issueAuthCookie, readAuthUser, requireAuth, requireOwner,
} from '../middleware/auth.js';
import type { AuthUser, Role } from '../types.js';
import { HttpError, asyncHandler, guard } from '../utils/httpError.js';
import {
  ROLES, cleanName, validateEmail, validateName, validatePassword,
} from '../utils/validation.js';

const router = Router();

// Slow down password-guessing: max 20 auth attempts per 15 minutes per IP.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  validate: { xForwardedForHeader: false },
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please wait a few minutes and try again.' },
});

interface UserRow {
  id: bigint;
  name: string;
  email: string;
  role: Role;
}

const publicUser = (row: UserRow): AuthUser => ({
  id: Number(row.id), name: row.name, email: row.email, role: row.role,
});

interface AuthBody {
  name?: unknown;
  email?: unknown;
  password?: unknown;
  role?: unknown;
}

// Tells the client whether to show "create owner account" or "log in".
router.get('/status', asyncHandler(async (req, res) => {
  const total = await prisma.user.count();
  res.json({ needsSetup: total === 0, user: readAuthUser(req) });
}));

router.post('/register', authLimiter, asyncHandler(async (req, res) => {
  const { name, email, password } = (req.body ?? {}) as AuthBody;
  guard(validateName(name, 'Your name'));
  guard(validateEmail(email));
  guard(validatePassword(password));

  const passwordHash = await bcrypt.hash(String(password), 12);
  const cleanEmail = String(email).trim().toLowerCase();

  // Named lock so two simultaneous first-run registrations cannot both
  // become owner: only the first one through creates the account. The
  // lock is connection-scoped; an interactive transaction uses one
  // connection throughout, so GET_LOCK/RELEASE_LOCK pair up correctly.
  const user = await prisma.$transaction(async (tx) => {
    const [lock] = await tx.$queryRaw<Array<{ locked: number | bigint | null }>>(
      Prisma.sql`SELECT GET_LOCK('cafeteria_first_user', 5) AS locked`,
    );
    if (!lock || !Number(lock.locked)) {
      throw new HttpError(409, 'Setup is already in progress. Please try again.');
    }
    try {
      const total = await tx.user.count();
      if (total > 0) {
        throw new HttpError(
          403,
          'Registration is closed. Ask the owner to create your account.',
        );
      }
      const created = await tx.user.create({
        data: { name: cleanName(name), email: cleanEmail, passwordHash, role: 'owner' },
      });
      return publicUser(created);
    } finally {
      await tx.$queryRaw(Prisma.sql`SELECT RELEASE_LOCK('cafeteria_first_user')`);
    }
  });

  issueAuthCookie(res, user);
  res.status(201).json({ user });
}));

router.post('/login', authLimiter, asyncHandler(async (req, res) => {
  const { email, password } = (req.body ?? {}) as AuthBody;
  guard(validateEmail(email));
  if (!password) throw new HttpError(400, 'Please enter your password.');

  const row = await prisma.user.findUnique({
    where: { email: String(email).trim().toLowerCase() },
  });
  // Same message whether the email exists or not, so attackers cannot
  // discover which emails have accounts. A dummy hash keeps the timing
  // similar when the email is unknown.
  const hash = row ? row.passwordHash : '$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinv';
  const matches = await bcrypt.compare(String(password), hash).catch(() => false);
  if (!row || !matches) {
    throw new HttpError(401, 'Incorrect email or password.');
  }

  const user = publicUser(row);
  issueAuthCookie(res, user);
  res.json({ user });
}));

// One-click demo for portfolio visitors: a cashier account (can view and
// add, cannot delete or change settings) created on first use.
router.post('/demo', authLimiter, asyncHandler(async (_req, res) => {
  const email = 'demo@cafeteria.app';
  let row = await prisma.user.findUnique({ where: { email } });
  if (!row) {
    const passwordHash = await bcrypt.hash(`demo-${Date.now()}-${Math.random()}`, 12);
    row = await prisma.user.create({
      data: { name: 'Demo User', email, passwordHash, role: 'cashier' },
    });
  }
  const user = publicUser(row);
  issueAuthCookie(res, user);
  res.json({ user });
}));

// Change own password (logged in): current password required.
router.post('/change-password', requireAuth, asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = (req.body ?? {}) as {
    currentPassword?: unknown; newPassword?: unknown;
  };
  guard(validatePassword(newPassword));
  const row = await prisma.user.findUnique({ where: { id: BigInt(req.user!.id) } });
  if (!row || !(await bcrypt.compare(String(currentPassword ?? ''), row.passwordHash))) {
    throw new HttpError(401, 'Current password is incorrect.');
  }
  await prisma.user.update({
    where: { id: row.id },
    data: { passwordHash: await bcrypt.hash(String(newPassword), 12) },
  });
  res.json({ ok: true });
}));

router.post('/reset-password', authLimiter, asyncHandler(async (req, res) => {
  const { token, newPassword } = (req.body ?? {}) as {
    token?: unknown; newPassword?: unknown;
  };
  guard(validatePassword(newPassword));
  if (typeof token !== 'string' || !token) {
    throw new HttpError(400, 'This reset link is invalid or has expired.');
  }
  const row = await prisma.user.findFirst({
    where: { resetTokenHash: createHash('sha256').update(token).digest('hex') },
  });
  if (!row || !row.resetExpiresAt || row.resetExpiresAt < new Date()) {
    throw new HttpError(400, 'This reset link is invalid or has expired.');
  }
  await prisma.user.update({
    where: { id: row.id },
    data: {
      passwordHash: await bcrypt.hash(String(newPassword), 12),
      resetTokenHash: null,
      resetExpiresAt: null,
    },
  });
  res.json({ ok: true });
}));

// Contact support (public, rate-limited): details are emailed to the
// support inbox; password resets are issued manually after verification.
router.post('/support', authLimiter, asyncHandler(async (req, res) => {
  const b = (req.body ?? {}) as Record<string, unknown>;
  const clean = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);
  const name = clean(b.name, 80); const email = clean(b.email, 190);
  const cafeteria = clean(b.cafeteria, 80); const location = clean(b.location, 120);
  const issue = clean(b.issue, 1000);
  if (!name || !email || !issue) {
    throw new HttpError(400, 'Please fill your name, email and the issue.');
  }
  guard(validateEmail(email));
  // Forgot password: only a registered ADMIN email gets a reset link,
  // sent to that admin's own email. Anything else: no mail is sent.
  if (clean(b.issue, 100).toLowerCase().includes('forgot password')) {
    const admin = await prisma.user.findUnique({
      where: { email: email.toLowerCase() },
    });
    if (!admin || admin.role !== 'owner') {
      return res.json({
        ok: false, code: 'not_registered_admin',
        message: 'This email is not registered as an admin account, so no reset link was sent. Please check the email or contact support.',
      });
    }
    const token = randomBytes(32).toString('hex');
    await prisma.user.update({
      where: { id: admin.id },
      data: {
        resetTokenHash: createHash('sha256').update(token).digest('hex'),
        resetExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
      },
    });
    const link = `${config.clientOrigin}/?reset=${token}`;
    const sent = await sendEmail(
      admin.email,
      'Reset your Cafeteria Management admin password',
      `Hello ${admin.name},\n\nOpen this link within 1 hour to set a new password:\n${link}\n\nIf you did not request this, ignore this email.`,
    ).catch(() => false);
    if (!sent) throw new HttpError(503, 'Could not send the reset email. Please try again later.');
    return res.json({
      ok: true, code: 'reset_sent',
      message: 'Verified. A password reset link has been sent to your admin email. Open it within 1 hour to set a new password.',
    });
  }
  const sent = await sendSupportEmail(
    `Cafeteria support request: ${cafeteria || name}`,
    `Name: ${name}\nEmail: ${email}\nCafeteria: ${cafeteria}\nLocation: ${location}\n\nIssue:\n${issue}`,
  ).catch(() => false);
  if (!sent) throw new HttpError(503, 'Support email is not set up yet. Please try again later.');
  res.json({ ok: true });
}));

router.post('/logout', (_req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

// --- User management (owner only) ------------------------------------------

router.get('/users', requireAuth, requireOwner, asyncHandler(async (_req, res) => {
  const rows = await prisma.user.findMany({
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
  res.json({
    users: rows.map((row) => ({
      ...publicUser(row),
      createdAt: row.createdAt.toISOString(),
    })),
  });
}));

router.post('/users', requireAuth, requireOwner, asyncHandler(async (req, res) => {
  const { name, email, password, role } = (req.body ?? {}) as AuthBody;
  guard(validateName(name, 'Name'));
  guard(validateEmail(email));
  guard(validatePassword(password));
  if (typeof role !== 'string' || !ROLES.includes(role)) {
    throw new HttpError(400, 'Please select a valid role.');
  }

  const passwordHash = await bcrypt.hash(String(password), 12);
  try {
    const created = await prisma.user.create({
      data: {
        name: cleanName(name),
        email: String(email).trim().toLowerCase(),
        passwordHash,
        role: role as Role,
      },
    });
    res.status(201).json({ user: publicUser(created) });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === 'P2002'
    ) {
      throw new HttpError(409, 'A user with this email already exists.');
    }
    throw err;
  }
}));

router.put('/users/:id', requireAuth, requireOwner, asyncHandler(async (req, res) => {
  const id = BigInt(req.params.id);
  const { name, email, password, role } = (req.body ?? {}) as AuthBody;
  guard(validateName(name, 'Name'));
  guard(validateEmail(email));
  if (password) guard(validatePassword(password));
  if (typeof role !== 'string' || !ROLES.includes(role)) {
    throw new HttpError(400, 'Please select a valid role.');
  }
  const existing = await prisma.user.findUnique({ where: { id } });
  if (!existing) throw new HttpError(404, 'User not found.');
  if (existing.role === 'owner' && role !== 'owner') {
    const owners = await prisma.user.count({ where: { role: 'owner' } });
    if (owners <= 1) throw new HttpError(400, 'The last owner cannot be changed to cashier.');
  }
  try {
    const updated = await prisma.user.update({
      where: { id },
      data: {
        name: cleanName(name),
        email: String(email).trim().toLowerCase(),
        role: role as Role,
        ...(password ? { passwordHash: await bcrypt.hash(String(password), 12) } : {}),
      },
    });
    res.json({ user: publicUser(updated) });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw new HttpError(409, 'A user with this email already exists.');
    }
    throw err;
  }
}));

router.delete('/users/:id', requireAuth, requireOwner, asyncHandler(async (req, res) => {
  const id = BigInt(req.params.id);
  if (req.user && BigInt(req.user.id) === id) {
    throw new HttpError(400, 'You cannot delete your own account.');
  }
  const existing = await prisma.user.findUnique({ where: { id } });
  if (!existing) throw new HttpError(404, 'User not found.');
  if (existing.role === 'owner') {
    const owners = await prisma.user.count({ where: { role: 'owner' } });
    if (owners <= 1) throw new HttpError(400, 'The last owner cannot be deleted.');
  }
  await prisma.user.delete({ where: { id } });
  res.json({ ok: true });
}));

export default router;
