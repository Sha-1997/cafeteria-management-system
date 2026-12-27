// Expenses. Cashier and owner can add/edit; only owner can delete.

import { Router } from 'express';
import { prisma } from '../db/prisma.js';
import { requireOwner } from '../middleware/auth.js';
import { mapExpense } from '../services/stateService.js';
import { asyncHandler, guard } from '../utils/httpError.js';
import { parseAmount, validateCategory, validatePaidTo } from '../utils/validation.js';
import { cleanNote, dateOnly, guardMoneyEntry, idParam, mustFind } from './helpers.js';

const router = Router();

interface ExpenseBody {
  date?: unknown;
  amount?: unknown;
  category?: unknown;
  paymentMethod?: unknown;
  paidTo?: unknown;
  note?: unknown;
}

function readExpense(body: ExpenseBody | undefined) {
  const {
    date, amount, category, paymentMethod = 'Cash', paidTo = '', note,
  } = body ?? {};
  guardMoneyEntry({ date, amount, paymentMethod, note });
  guard(validateCategory(category));
  guard(validatePaidTo(paidTo));
  return {
    date: date as string,
    amount: parseAmount(amount),
    category: category as string,
    paymentMethod: paymentMethod as string,
    paidTo: String(paidTo).trim(),
    note: cleanNote(note),
  };
}

router.post('/', asyncHandler(async (req, res) => {
  const e = readExpense(req.body as ExpenseBody | undefined);
  const expense = await prisma.expense.create({
    data: {
      expenseDate: dateOnly(e.date),
      category: e.category,
      amount: e.amount,
      paymentMethod: e.paymentMethod,
      paidTo: e.paidTo,
      note: e.note,
    },
  });
  res.status(201).json({ expense: mapExpense(expense) });
}));

router.put('/:id', asyncHandler(async (req, res) => {
  const id = idParam(req, 'expense');
  const e = readExpense(req.body as ExpenseBody | undefined);
  mustFind(await prisma.expense.findUnique({ where: { id: BigInt(id) } }), 'expense');
  const expense = await prisma.expense.update({
    where: { id: BigInt(id) },
    data: {
      expenseDate: dateOnly(e.date),
      category: e.category,
      amount: e.amount,
      paymentMethod: e.paymentMethod,
      paidTo: e.paidTo,
      note: e.note,
    },
  });
  res.json({ expense: mapExpense(expense) });
}));

router.delete('/:id', requireOwner, asyncHandler(async (req, res) => {
  const id = idParam(req, 'expense');
  mustFind(await prisma.expense.findUnique({ where: { id: BigInt(id) } }), 'expense');
  await prisma.expense.delete({ where: { id: BigInt(id) } });
  res.json({ ok: true });
}));

export default router;
