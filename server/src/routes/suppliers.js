// Suppliers. Cashier and owner can add/edit; only owner can delete
// (deleting a supplier also deletes their purchases/payments, FK CASCADE).

import { Router } from 'express';
import { query } from '../db/pool.js';
import { requireOwner } from '../middleware/auth.js';
import { mapSupplier } from '../services/stateService.js';
import { asyncHandler, guard } from '../utils/httpError.js';
import { cleanName, validateName, validatePhone } from '../utils/validation.js';
import { duplicateNameError, findById, idParam } from './helpers.js';

const router = Router();

function readSupplier(body) {
  const { name, phone = '' } = body ?? {};
  guard(validateName(name, 'Supplier name'));
  guard(validatePhone(phone));
  return { name: cleanName(name), phone: String(phone).trim() };
}

router.post('/', asyncHandler(async (req, res) => {
  const supplier = readSupplier(req.body);
  try {
    const result = await query(
      'INSERT INTO suppliers (name, phone) VALUES (?, ?)',
      [supplier.name, supplier.phone],
    );
    res.status(201).json({
      supplier: mapSupplier(await findById('suppliers', result.insertId, 'supplier')),
    });
  } catch (err) {
    throw duplicateNameError(err, 'supplier') || err;
  }
}));

router.put('/:id', asyncHandler(async (req, res) => {
  const id = idParam(req, 'supplier');
  const supplier = readSupplier(req.body);
  await findById('suppliers', id, 'supplier');
  try {
    await query('UPDATE suppliers SET name = ?, phone = ? WHERE id = ?', [
      supplier.name, supplier.phone, id,
    ]);
  } catch (err) {
    throw duplicateNameError(err, 'supplier') || err;
  }
  res.json({ supplier: mapSupplier(await findById('suppliers', id, 'supplier')) });
}));

router.delete('/:id', requireOwner, asyncHandler(async (req, res) => {
  const id = idParam(req, 'supplier');
  await findById('suppliers', id, 'supplier');
  await query('DELETE FROM suppliers WHERE id = ?', [id]);
  res.json({ ok: true });
}));

export default router;
