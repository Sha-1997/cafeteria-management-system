// Authentication routes.
//
// First run: when the users table is empty, POST /register creates the
// first account as OWNER. After that, registration is closed forever —
// the owner creates any further accounts (owner/cashier) from Settings.
// Passwords are stored only as bcrypt hashes, never in plain text.

import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { query, withTransaction } from '../db/pool.js';
import {
  clearAuthCookie, issueAuthCookie, readAuthUser, requireAuth, requireOwner,
} from '../middleware/auth.js';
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
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please wait a few minutes and try again.' },
});

const publicUser = (row) => ({
  id: row.id, name: row.name, email: row.email, role: row.role,
});

async function userCount() {
  const rows = await query('SELECT COUNT(*) AS total FROM users');
  return Number(rows[0].total);
}

// Tells the client whether to show "create owner account" or "log in".
router.get('/status', asyncHandler(async (req, res) => {
  res.json({ needsSetup: (await userCount()) === 0, user: readAuthUser(req) });
}));

router.post('/register', authLimiter, asyncHandler(async (req, res) => {
  const { name, email, password } = req.body ?? {};
  guard(validateName(name, 'Your name'));
  guard(validateEmail(email));
  guard(validatePassword(password));

  const passwordHash = await bcrypt.hash(String(password), 12);
  const cleanEmail = String(email).trim().toLowerCase();

  // Named lock so two simultaneous first-run registrations cannot both
  // become owner: only the first one through creates the account.
  const user = await withTransaction(async (connection) => {
    const [[lock]] = await connection.execute(
      "SELECT GET_LOCK('cafeteria_first_user', 5) AS locked",
    );
    if (!lock.locked) throw new HttpError(409, 'Setup is already in progress. Please try again.');
    try {
      const [rows] = await connection.execute('SELECT COUNT(*) AS total FROM users');
      if (Number(rows[0].total) > 0) {
        throw new HttpError(
          403,
          'Registration is closed. Ask the owner to create your account.',
        );
      }
      const [result] = await connection.execute(
        'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
        [cleanName(name), cleanEmail, passwordHash, 'owner'],
      );
      return { id: result.insertId, name: cleanName(name), email: cleanEmail, role: 'owner' };
    } finally {
      await connection.execute("SELECT RELEASE_LOCK('cafeteria_first_user')");
    }
  });

  issueAuthCookie(res, user);
  res.status(201).json({ user });
}));

router.post('/login', authLimiter, asyncHandler(async (req, res) => {
  const { email, password } = req.body ?? {};
  guard(validateEmail(email));
  if (!password) throw new HttpError(400, 'Please enter your password.');

  const rows = await query(
    'SELECT id, name, email, password_hash, role FROM users WHERE email = ?',
    [String(email).trim().toLowerCase()],
  );
  const row = rows[0];
  // Same message whether the email exists or not, so attackers cannot
  // discover which emails have accounts. A dummy hash keeps the timing
  // similar when the email is unknown.
  const hash = row ? row.password_hash : '$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinv';
  const matches = await bcrypt.compare(String(password), hash).catch(() => false);
  if (!row || !matches) {
    throw new HttpError(401, 'Incorrect email or password.');
  }

  const user = publicUser(row);
  issueAuthCookie(res, user);
  res.json({ user });
}));

router.post('/logout', (req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

// --- User management (owner only) ------------------------------------------

router.get('/users', requireAuth, requireOwner, asyncHandler(async (req, res) => {
  const rows = await query(
    'SELECT id, name, email, role, created_at FROM users ORDER BY created_at, id',
  );
  res.json({
    users: rows.map((row) => ({
      ...publicUser(row),
      createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    })),
  });
}));

router.post('/users', requireAuth, requireOwner, asyncHandler(async (req, res) => {
  const { name, email, password, role } = req.body ?? {};
  guard(validateName(name, 'Name'));
  guard(validateEmail(email));
  guard(validatePassword(password));
  if (!ROLES.includes(role)) throw new HttpError(400, 'Please select a valid role.');

  const passwordHash = await bcrypt.hash(String(password), 12);
  try {
    const result = await query(
      'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
      [cleanName(name), String(email).trim().toLowerCase(), passwordHash, role],
    );
    res.status(201).json({
      user: {
        id: result.insertId, name: cleanName(name),
        email: String(email).trim().toLowerCase(), role,
      },
    });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      throw new HttpError(409, 'A user with this email already exists.');
    }
    throw err;
  }
}));

export default router;
