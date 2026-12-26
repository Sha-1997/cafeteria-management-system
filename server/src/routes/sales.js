// Sales entries. Cashier and owner can add/edit; only owner can delete.

import { Router } from 'express';
import { query } from '../db/pool.js';
import { requireOwner } from '../middleware/auth.js';
import { mapSale } from '../services/stateService.js';
import { asyncHandler } from '../utils/httpError.js';
import { parseAmount } from '../utils/validation.js';
import { cleanNote, findById, guardMoneyEntry, idParam } from './helpers.js';

const router = Router();

router.post('/', asyncHandler(async (req, res) => {
  const { date, amount, paymentMethod = 'Cash', note } = req.body ?? {};
  guardMoneyEntry({ date, amount, paymentMethod, note });
  const result = await query(
    'INSERT INTO sales (sale_date, amount, payment_method, note) VALUES (?, ?, ?, ?)',
    [date, parseAmount(amount), paymentMethod, cleanNote(note)],
  );
  const row = await findById('sales', result.insertId, 'sales entry');
  res.status(201).json({ sale: mapSale(row) });
}));

router.put('/:id', asyncHandler(async (req, res) => {
  const id = idParam(req, 'sales entry');
  const { date, amount, paymentMethod = 'Cash', note } = req.body ?? {};
  guardMoneyEntry({ date, amount, paymentMethod, note });
  await findById('sales', id, 'sales entry');
  await query(
    'UPDATE sales SET sale_date = ?, amount = ?, payment_method = ?, note = ? WHERE id = ?',
    [date, parseAmount(amount), paymentMethod, cleanNote(note), id],
  );
  res.json({ sale: mapSale(await findById('sales', id, 'sales entry')) });
}));

router.delete('/:id', requireOwner, asyncHandler(async (req, res) => {
  const id = idParam(req, 'sales entry');
  await findById('sales', id, 'sales entry');
  await query('DELETE FROM sales WHERE id = ?', [id]);
  res.json({ ok: true });
}));

export default router;
