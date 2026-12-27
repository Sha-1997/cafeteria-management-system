// Central configuration, read from environment variables (.env file).
// Fails fast with a clear message when something essential is missing,
// instead of crashing later with a confusing error.

import 'dotenv/config';

function required(name: string): string {
  const value = process.env[name];
  if (!value || !String(value).trim()) {
    console.error(
      `\nMissing required setting: ${name}\n` +
        'Copy server/.env.example to server/.env and fill in your values.\n',
    );
    process.exit(1);
  }
  return String(value).trim();
}

const jwtSecret = required('JWT_SECRET');
if (jwtSecret.length < 32 || jwtSecret.startsWith('change-me')) {
  console.error(
    '\nJWT_SECRET in server/.env is too weak.\n' +
      'Generate a long random secret with:\n' +
      '  node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'hex\'))"\n' +
      'and put it in server/.env as JWT_SECRET.\n',
  );
  process.exit(1);
}

// Prisma reads DATABASE_URL itself; we only parse it here so error
// messages can name the host/database (never the password).
const databaseUrl = required('DATABASE_URL');
let dbInfo = { host: 'localhost', port: 3306, user: '', database: '' };
try {
  const parsed = new URL(databaseUrl);
  dbInfo = {
    host: parsed.hostname || 'localhost',
    port: Number(parsed.port) || 3306,
    user: decodeURIComponent(parsed.username),
    database: parsed.pathname.replace(/^\//, ''),
  };
} catch {
  console.error(
    '\nDATABASE_URL in server/.env is not a valid URL.\n' +
      'It should look like:\n' +
      '  DATABASE_URL="mysql://root:yourpassword@localhost:3306/cafeteria_management"\n',
  );
  process.exit(1);
}

export const config = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  clientOrigin: (process.env.CLIENT_ORIGIN || 'http://localhost:5173').replace(/\/$/, ''),
  jwtSecret,
  jwtExpiresIn: '7d' as const,
  cookieName: 'cafeteria_token',
  databaseUrl,
  db: dbInfo,
  // Online payments (optional). Keys live ONLY in server/.env — never in
  // the client, never in git. Without keys, online payment links return a
  // clean "not set up yet" message and manual recording keeps working.
  // Gateway is chosen by the settings currency (AED -> Stripe,
  // INR -> Razorpay) unless PAYMENT_GATEWAY forces one.
  payments: {
    gatewayOverride: (process.env.PAYMENT_GATEWAY || '').trim().toLowerCase(),
    stripe: {
      secretKey: (process.env.STRIPE_SECRET_KEY || '').trim(),
      webhookSecret: (process.env.STRIPE_WEBHOOK_SECRET || '').trim(),
    },
    razorpay: {
      keyId: (process.env.RAZORPAY_KEY_ID || '').trim(),
      keySecret: (process.env.RAZORPAY_KEY_SECRET || '').trim(),
      webhookSecret: (process.env.RAZORPAY_WEBHOOK_SECRET || '').trim(),
    },
  },
};
