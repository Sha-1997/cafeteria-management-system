// Express app: security middleware + API routes.
//
// Security layers:
//  - helmet: safe HTTP headers
//  - CORS: only the configured client origin, with credentials (cookies)
//  - JSON body size limit (100 KB) against oversized payloads
//  - rate limiting on auth routes (see routes/auth.js)
//  - every /api route except health + auth requires a login cookie
//  - errors return clean messages only — no stack traces, no SQL details

import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { config } from './config.js';
import { requireAuth } from './middleware/auth.js';
import { HttpError, asyncHandler } from './utils/httpError.js';
import { getFullState } from './services/stateService.js';
import authRoutes from './routes/auth.js';
import salesRoutes from './routes/sales.js';
import customersRoutes from './routes/customers.js';
import expensesRoutes from './routes/expenses.js';
import suppliersRoutes from './routes/suppliers.js';
import purchasesRoutes from './routes/purchases.js';
import stockRoutes from './routes/stock.js';
import settingsRoutes from './routes/settings.js';
import webhookRoutes from './routes/webhooks.js';

const app = express();

app.disable('x-powered-by');
app.use(helmet());
app.use(cors({ origin: config.clientOrigin, credentials: true }));
// Payment webhooks first, with the RAW body: gateway signatures are
// computed over the exact bytes sent, so JSON parsing must not run first.
// These routes authenticate by signature instead of the login cookie.
app.use('/api/webhooks', express.raw({ type: 'application/json', limit: '100kb' }), webhookRoutes);
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());

app.get('/api/health', (req, res) => {
  res.json({ ok: true, service: 'cafeteria-management-api' });
});

app.use('/api/auth', authRoutes);

// Everything below requires a logged-in user.
app.use('/api', requireAuth);

app.get('/api/state', asyncHandler(async (req, res) => {
  res.json(await getFullState());
}));

app.use('/api/sales', salesRoutes);
app.use('/api/customers', customersRoutes);
app.use('/api/expenses', expensesRoutes);
app.use('/api/suppliers', suppliersRoutes);
app.use('/api/purchases', purchasesRoutes);
app.use('/api/stock', stockRoutes);
app.use('/api/settings', settingsRoutes);

// Unknown API route.
app.use('/api', (req, res, next) => next(new HttpError(404, 'Not found.')));

// Central error handler: clean message out, full detail only in server log.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid request data.' });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request data is too large.' });
  }
  console.error('Unexpected error:', err);
  return res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

export default app;
