// Suppliers. Cashier and owner can add/edit; only owner can delete
// (deleting a supplier also deletes their purchases/payments, FK CASCADE).

import { Router } from 'express';
import { prisma } from '../db/prisma.js';
import { requireOwner } from '../middleware/auth.js';
import { mapSupplier } from '../services/stateService.js';
import { asyncHandler, guard } from '../utils/httpError.js';
import {
  cleanName, validateName, validatePaymentLink, validatePayoutNote, validatePhone,
} from '../utils/validation.js';
import { duplicateNameError, idParam, mustFind } from './helpers.js';

const router = Router();

interface SupplierBody {
  name?: unknown;
  phone?: unknown;
  paymentLink?: unknown;
  payoutNote?: unknown;
}

function readSupplier(body: SupplierBody | undefined) {
  const { name, phone = '', paymentLink = '', payoutNote = '' } = body ?? {};
  guard(validateName(name, 'Supplier name'));
  guard(validatePhone(phone));
  guard(validatePaymentLink(paymentLink));
  guard(validatePayoutNote(payoutNote));
  return {
    name: cleanName(name),
    phone: String(phone).trim(),
    paymentLink: String(paymentLink).trim(),
    payoutNote: String(payoutNote).trim(),
  };
}

router.post('/', asyncHandler(async (req, res) => {
  const supplier = readSupplier(req.body as SupplierBody | undefined);
  try {
    const created = await prisma.supplier.create({ data: supplier });
    res.status(201).json({ supplier: mapSupplier(created) });
  } catch (err) {
    throw duplicateNameError(err, 'supplier') || err;
  }
}));

router.put('/:id', asyncHandler(async (req, res) => {
  const id = idParam(req, 'supplier');
  const supplier = readSupplier(req.body as SupplierBody | undefined);
  mustFind(await prisma.supplier.findUnique({ where: { id: BigInt(id) } }), 'supplier');
  try {
    const updated = await prisma.supplier.update({
      where: { id: BigInt(id) },
      data: supplier,
    });
    res.json({ supplier: mapSupplier(updated) });
  } catch (err) {
    throw duplicateNameError(err, 'supplier') || err;
  }
}));

router.delete('/:id', requireOwner, asyncHandler(async (req, res) => {
  const id = idParam(req, 'supplier');
  mustFind(await prisma.supplier.findUnique({ where: { id: BigInt(id) } }), 'supplier');
  await prisma.supplier.delete({ where: { id: BigInt(id) } });
  res.json({ ok: true });
}));

export default router;
