// Central configuration, read from environment variables (.env file).
// Fails fast with a clear message when something essential is missing,
// instead of crashing later with a confusing error.

import 'dotenv/config';

function required(name) {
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

export const config = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  clientOrigin: (process.env.CLIENT_ORIGIN || 'http://localhost:5173').replace(/\/$/, ''),
  jwtSecret,
  jwtExpiresIn: '7d',
  cookieName: 'cafeteria_token',
  db: {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'cafeteria_management',
  },
};
