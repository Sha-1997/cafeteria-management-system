// Settings (owner only): cafeteria name/currency, clear all data,
// load sample data.

import { Router } from 'express';
import { prisma } from '../db/prisma.js';
import { requireOwner } from '../middleware/auth.js';
import { paymentStatus } from '../services/payments/index.js';
import { clearBusinessData, replaceWithSampleData } from '../services/sampleData.js';
import { getSettings } from '../services/stateService.js';
import type { Currency } from '../types.js';
import { HttpError, asyncHandler, guard } from '../utils/httpError.js';
import { CURRENCIES, cleanName, validateCafeteriaName } from '../utils/validation.js';

const router = Router();
router.use(requireOwner);

router.put('/', asyncHandler(async (req, res) => {
  const { cafeteriaName, currency } =
    (req.body ?? {}) as { cafeteriaName?: unknown; currency?: unknown };
  guard(validateCafeteriaName(cafeteriaName));
  if (typeof currency !== 'string' || !CURRENCIES.includes(currency)) {
    throw new HttpError(400, 'Please select a valid currency.');
  }
  await prisma.settings.upsert({
    where: { id: 1 },
    create: { id: 1, cafeteriaName: cleanName(cafeteriaName), currency: currency as Currency },
    update: { cafeteriaName: cleanName(cafeteriaName), currency: currency as Currency },
  });
  res.json({ settings: await getSettings() });
}));

// Online payment setup status (owner only, read-only, no secret values).
router.get('/payment-status', asyncHandler(async (_req, res) => {
  res.json({ paymentStatus: await paymentStatus() });
}));

// Remove every business record; settings and user accounts are kept.
router.post('/clear-data', asyncHandler(async (_req, res) => {
  await prisma.$transaction((tx) => clearBusinessData(tx));
  res.json({ ok: true });
}));

// Replace all business data with fresh sample data.
router.post('/load-sample', asyncHandler(async (_req, res) => {
  await replaceWithSampleData();
  res.json({ ok: true });
}));

export default router;
