// Expenses. Cashier and owner can add/edit; only owner can delete.

import { Router } from 'express';
import { query } from '../db/pool.js';
import { requireOwner } from '../middleware/auth.js';
import { mapExpense } from '../services/stateService.js';
import { asyncHandler, guard } from '../utils/httpError.js';
import { parseAmount, validateCategory, validatePaidTo } from '../utils/validation.js';
import { cleanNote, findById, guardMoneyEntry, idParam } from './helpers.js';

const router = Router();

function readExpense(body) {
  const {
    date, amount, category, paymentMethod = 'Cash', paidTo = '', note,
  } = body ?? {};
  guardMoneyEntry({ date, amount, paymentMethod, note });
  guard(validateCategory(category));
  guard(validatePaidTo(paidTo));
  return {
    date, amount: parseAmount(amount), category, paymentMethod,
    paidTo: String(paidTo).trim(), note: cleanNote(note),
  };
}

router.post('/', asyncHandler(async (req, res) => {
  const e = readExpense(req.body);
  const result = await query(
    `INSERT INTO expenses (expense_date, category, amount, payment_method, paid_to, note)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [e.date, e.category, e.amount, e.paymentMethod, e.paidTo, e.note],
  );
  res.status(201).json({ expense: mapExpense(await findById('expenses', result.insertId, 'expense')) });
}));

router.put('/:id', asyncHandler(async (req, res) => {
  const id = idParam(req, 'expense');
  const e = readExpense(req.body);
  await findById('expenses', id, 'expense');
  await query(
    `UPDATE expenses SET expense_date = ?, category = ?, amount = ?,
       payment_method = ?, paid_to = ?, note = ? WHERE id = ?`,
    [e.date, e.category, e.amount, e.paymentMethod, e.paidTo, e.note, id],
  );
  res.json({ expense: mapExpense(await findById('expenses', id, 'expense')) });
}));

router.delete('/:id', requireOwner, asyncHandler(async (req, res) => {
  const id = idParam(req, 'expense');
  await findById('expenses', id, 'expense');
  await query('DELETE FROM expenses WHERE id = ?', [id]);
  res.json({ ok: true });
}));

export default router;
