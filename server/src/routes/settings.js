// Settings (owner only): cafeteria name/currency, clear all data,
// load sample data.

import { Router } from 'express';
import { query, withTransaction } from '../db/pool.js';
import { requireOwner } from '../middleware/auth.js';
import { clearBusinessData, replaceWithSampleData } from '../services/sampleData.js';
import { getSettings } from '../services/stateService.js';
import { HttpError, asyncHandler, guard } from '../utils/httpError.js';
import { CURRENCIES, cleanName, validateCafeteriaName } from '../utils/validation.js';
import { paymentStatus } from '../services/payments/index.js';

const router = Router();
router.use(requireOwner);

router.put('/', asyncHandler(async (req, res) => {
  const { cafeteriaName, currency } = req.body ?? {};
  guard(validateCafeteriaName(cafeteriaName));
  if (!CURRENCIES.includes(currency)) {
    throw new HttpError(400, 'Please select a valid currency.');
  }
  await query(
    `INSERT INTO settings (id, cafeteria_name, currency) VALUES (1, ?, ?)
     ON DUPLICATE KEY UPDATE cafeteria_name = VALUES(cafeteria_name),
                             currency = VALUES(currency)`,
    [cleanName(cafeteriaName), currency],
  );
  res.json({ settings: await getSettings() });
}));

// Online payment setup status (owner only, read-only, no secret values).
router.get('/payment-status', asyncHandler(async (req, res) => {
  res.json({ paymentStatus: await paymentStatus() });
}));

// Remove every business record; settings and user accounts are kept.
router.post('/clear-data', asyncHandler(async (req, res) => {
  await withTransaction((connection) => clearBusinessData(connection));
  res.json({ ok: true });
}));

// Replace all business data with fresh sample data.
router.post('/load-sample', asyncHandler(async (req, res) => {
  await replaceWithSampleData();
  res.json({ ok: true });
}));

export default router;
