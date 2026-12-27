// Credit customers and their credit/payment entries.
//
// Accounting rule (same as the client): credit given is NOT a sale and
// does not move cash; a payment received is money in. A payment can
// never exceed the customer's outstanding balance, so a balance can
// never go negative. The check + insert run in one transaction with the
// customer row locked (SELECT ... FOR UPDATE), so two payments sent at
// the same moment cannot both slip past the balance check.

import { Router } from 'express';
import { lockRow, prisma } from '../db/prisma.js';
import { requireOwner } from '../middleware/auth.js';
import { customerBalance } from '../services/balances.js';
import {
  createPaymentLinkForCustomer, listPaymentLinks,
} from '../services/payments/index.js';
import { mapCreditEntry, mapCustomer } from '../services/stateService.js';
import { HttpError, asyncHandler, guard, notFound } from '../utils/httpError.js';
import {
  cleanName, parseAmount, parseId, validateAmount, validateDate,
  validateName, validateNote, validatePaymentMethod, validatePhone,
} from '../utils/validation.js';
import { cleanNote, dateOnly, duplicateNameError, idParam, mustFind } from './helpers.js';

const router = Router();

interface CustomerBody {
  name?: unknown;
  phone?: unknown;
}

function readCustomer(body: CustomerBody | undefined) {
  const { name, phone = '' } = body ?? {};
  guard(validateName(name, 'Customer name'));
  guard(validatePhone(phone));
  return { name: cleanName(name), phone: String(phone).trim() };
}

router.post('/', asyncHandler(async (req, res) => {
  const customer = readCustomer(req.body as CustomerBody | undefined);
  try {
    const created = await prisma.customer.create({ data: customer });
    res.status(201).json({ customer: mapCustomer(created) });
  } catch (err) {
    throw duplicateNameError(err, 'customer') || err;
  }
}));

router.put('/:id', asyncHandler(async (req, res) => {
  const id = idParam(req, 'customer');
  const customer = readCustomer(req.body as CustomerBody | undefined);
  mustFind(await prisma.customer.findUnique({ where: { id: BigInt(id) } }), 'customer');
  try {
    const updated = await prisma.customer.update({
      where: { id: BigInt(id) },
      data: customer,
    });
    res.json({ customer: mapCustomer(updated) });
  } catch (err) {
    throw duplicateNameError(err, 'customer') || err;
  }
}));

// Deleting a customer also deletes their credit history (FK CASCADE).
router.delete('/:id', requireOwner, asyncHandler(async (req, res) => {
  const id = idParam(req, 'customer');
  mustFind(await prisma.customer.findUnique({ where: { id: BigInt(id) } }), 'customer');
  await prisma.customer.delete({ where: { id: BigInt(id) } });
  res.json({ ok: true });
}));

interface EntryBody {
  type?: unknown;
  amount?: unknown;
  date?: unknown;
  paymentMethod?: unknown;
  note?: unknown;
}

// Give credit / receive payment for one customer.
router.post('/:id/entries', asyncHandler(async (req, res) => {
  const customerId = idParam(req, 'customer');
  const { type, amount, date, paymentMethod = 'Cash', note } =
    (req.body ?? {}) as EntryBody;
  if (type !== 'credit' && type !== 'payment') {
    throw new HttpError(400, 'Invalid entry type.');
  }
  guard(validateDate(date));
  guard(validateAmount(amount));
  guard(validateNote(note));
  if (type === 'payment') guard(validatePaymentMethod(paymentMethod));
  const value = parseAmount(amount);

  const entry = await prisma.$transaction(async (tx) => {
    // Lock the customer row so the balance cannot change mid-check.
    if (!(await lockRow(tx, 'customers', BigInt(customerId)))) {
      throw notFound('customer');
    }

    if (type === 'payment') {
      const balance = await customerBalance(tx, BigInt(customerId));
      if (value > balance) {
        throw new HttpError(400, balance === 0
          ? 'This customer has no outstanding balance to pay.'
          : `Payment cannot be more than the outstanding balance (${balance.toFixed(2)}).`);
      }
    }

    const created = await tx.creditEntry.create({
      data: {
        customerId: BigInt(customerId),
        entryType: type,
        entryDate: dateOnly(date as string),
        amount: value,
        paymentMethod: type === 'payment' ? (paymentMethod as string) : null,
        note: cleanNote(note),
      },
    });
    return mapCreditEntry(created);
  });

  res.status(201).json({ entry });
}));

// Delete one credit/payment entry (owner only). Removing credit that has
// already been partly paid would push the balance below zero — blocked.
router.delete('/entries/:entryId', requireOwner, asyncHandler(async (req, res) => {
  const entryId = parseId(req.params.entryId);
  if (entryId === null) throw notFound('entry');

  await prisma.$transaction(async (tx) => {
    if (!(await lockRow(tx, 'credit_entries', BigInt(entryId)))) {
      throw notFound('entry');
    }
    const entry = mustFind(
      await tx.creditEntry.findUnique({ where: { id: BigInt(entryId) } }),
      'entry',
    );

    if (entry.entryType === 'credit') {
      const balanceWithout = await customerBalance(tx, entry.customerId, BigInt(entryId));
      if (balanceWithout < 0) {
        throw new HttpError(
          400,
          'This credit cannot be deleted because payments have already been received against it.',
        );
      }
    }
    await tx.creditEntry.delete({ where: { id: BigInt(entryId) } });
  });

  res.json({ ok: true });
}));

// Online payment link for a credit customer (owner + cashier). Partial
// amounts are allowed, up to the outstanding balance. The payment only
// enters the books when the gateway webhook confirms it (webhooks.ts).
// Without gateway keys in server/.env this returns a clean 503.
router.post('/:id/payment-link', asyncHandler(async (req, res) => {
  const customerId = idParam(req, 'customer');
  const { amount } = (req.body ?? {}) as { amount?: unknown };
  guard(validateAmount(amount));
  const paymentLink = await createPaymentLinkForCustomer(customerId, parseAmount(amount));
  res.status(201).json({ paymentLink });
}));

// Recent payment links for one customer, with pending/paid status.
router.get('/:id/payment-links', asyncHandler(async (req, res) => {
  const customerId = idParam(req, 'customer');
  res.json({ paymentLinks: await listPaymentLinks(customerId) });
}));

export default router;
