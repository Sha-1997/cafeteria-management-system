// Credit customers and their credit/payment entries.
//
// Accounting rule (same as the client): credit given is NOT a sale and
// does not move cash; a payment received is money in. A payment can
// never exceed the customer's outstanding balance, so a balance can
// never go negative. The check + insert run in one transaction with the
// customer row locked (SELECT ... FOR UPDATE), so two payments sent at
// the same moment cannot both slip past the balance check.

import { Router } from 'express';
import { query, withTransaction } from '../db/pool.js';
import { requireOwner } from '../middleware/auth.js';
import { mapCreditEntry, mapCustomer } from '../services/stateService.js';
import { HttpError, asyncHandler, guard, notFound } from '../utils/httpError.js';
import {
  cleanName, parseAmount, parseId, round2, validateAmount, validateDate,
  validateName, validateNote, validatePaymentMethod, validatePhone,
} from '../utils/validation.js';
import { cleanNote, duplicateNameError, findById, idParam } from './helpers.js';
import {
  createPaymentLinkForCustomer, listPaymentLinks,
} from '../services/payments/index.js';

const router = Router();

function readCustomer(body) {
  const { name, phone = '' } = body ?? {};
  guard(validateName(name, 'Customer name'));
  guard(validatePhone(phone));
  return { name: cleanName(name), phone: String(phone).trim() };
}

router.post('/', asyncHandler(async (req, res) => {
  const customer = readCustomer(req.body);
  try {
    const result = await query(
      'INSERT INTO customers (name, phone) VALUES (?, ?)',
      [customer.name, customer.phone],
    );
    res.status(201).json({
      customer: mapCustomer(await findById('customers', result.insertId, 'customer')),
    });
  } catch (err) {
    throw duplicateNameError(err, 'customer') || err;
  }
}));

router.put('/:id', asyncHandler(async (req, res) => {
  const id = idParam(req, 'customer');
  const customer = readCustomer(req.body);
  await findById('customers', id, 'customer');
  try {
    await query('UPDATE customers SET name = ?, phone = ? WHERE id = ?', [
      customer.name, customer.phone, id,
    ]);
  } catch (err) {
    throw duplicateNameError(err, 'customer') || err;
  }
  res.json({ customer: mapCustomer(await findById('customers', id, 'customer')) });
}));

// Deleting a customer also deletes their credit history (FK CASCADE).
router.delete('/:id', requireOwner, asyncHandler(async (req, res) => {
  const id = idParam(req, 'customer');
  await findById('customers', id, 'customer');
  await query('DELETE FROM customers WHERE id = ?', [id]);
  res.json({ ok: true });
}));

// Give credit / receive payment for one customer.
router.post('/:id/entries', asyncHandler(async (req, res) => {
  const customerId = idParam(req, 'customer');
  const { type, amount, date, paymentMethod = 'Cash', note } = req.body ?? {};
  if (type !== 'credit' && type !== 'payment') {
    throw new HttpError(400, 'Invalid entry type.');
  }
  guard(validateDate(date));
  guard(validateAmount(amount));
  guard(validateNote(note));
  if (type === 'payment') guard(validatePaymentMethod(paymentMethod));
  const value = parseAmount(amount);

  const entry = await withTransaction(async (connection) => {
    // Lock the customer row so the balance cannot change mid-check.
    const [customers] = await connection.execute(
      'SELECT id FROM customers WHERE id = ? FOR UPDATE', [customerId],
    );
    if (customers.length === 0) throw notFound('customer');

    if (type === 'payment') {
      const [rows] = await connection.execute(
        `SELECT COALESCE(SUM(CASE WHEN entry_type = 'credit' THEN amount ELSE -amount END), 0)
           AS balance FROM credit_entries WHERE customer_id = ?`,
        [customerId],
      );
      const balance = round2(Number(rows[0].balance));
      if (value > balance) {
        throw new HttpError(400, balance === 0
          ? 'This customer has no outstanding balance to pay.'
          : `Payment cannot be more than the outstanding balance (${balance.toFixed(2)}).`);
      }
    }

    const [result] = await connection.execute(
      `INSERT INTO credit_entries (customer_id, entry_type, entry_date, amount, payment_method, note)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [customerId, type, date, value, type === 'payment' ? paymentMethod : null, cleanNote(note)],
    );
    const [inserted] = await connection.execute(
      'SELECT * FROM credit_entries WHERE id = ?', [result.insertId],
    );
    return mapCreditEntry(inserted[0]);
  });

  res.status(201).json({ entry });
}));

// Delete one credit/payment entry (owner only). Removing credit that has
// already been partly paid would push the balance below zero — blocked.
router.delete('/entries/:entryId', requireOwner, asyncHandler(async (req, res) => {
  const entryId = parseId(req.params.entryId);
  if (entryId === null) throw notFound('entry');

  await withTransaction(async (connection) => {
    const [entries] = await connection.execute(
      'SELECT * FROM credit_entries WHERE id = ? FOR UPDATE', [entryId],
    );
    if (entries.length === 0) throw notFound('entry');
    const entry = entries[0];

    if (entry.entry_type === 'credit') {
      const [rows] = await connection.execute(
        `SELECT COALESCE(SUM(CASE WHEN entry_type = 'credit' THEN amount ELSE -amount END), 0)
           AS balance FROM credit_entries WHERE customer_id = ? AND id <> ?`,
        [entry.customer_id, entryId],
      );
      if (Number(rows[0].balance) < 0) {
        throw new HttpError(
          400,
          'This credit cannot be deleted because payments have already been received against it.',
        );
      }
    }
    await connection.execute('DELETE FROM credit_entries WHERE id = ?', [entryId]);
  });

  res.json({ ok: true });
}));

export default router;

// Online payment link for a credit customer (owner + cashier). Partial
// amounts are allowed, up to the outstanding balance. The payment only
// enters the books when the gateway webhook confirms it (webhooks.js).
// Without gateway keys in server/.env this returns a clean 503.
router.post('/:id/payment-link', asyncHandler(async (req, res) => {
  const customerId = idParam(req, 'customer');
  const { amount } = req.body ?? {};
  guard(validateAmount(amount));
  const paymentLink = await createPaymentLinkForCustomer(customerId, parseAmount(amount));
  res.status(201).json({ paymentLink });
}));

// Recent payment links for one customer, with pending/paid status.
router.get('/:id/payment-links', asyncHandler(async (req, res) => {
  const customerId = idParam(req, 'customer');
  res.json({ paymentLinks: await listPaymentLinks(customerId) });
}));
