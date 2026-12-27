// Sales entries. Cashier and owner can add/edit; only owner can delete.

import { Router } from 'express';
import { prisma } from '../db/prisma.js';
import { requireOwner } from '../middleware/auth.js';
import { mapSale } from '../services/stateService.js';
import { asyncHandler } from '../utils/httpError.js';
import { parseAmount } from '../utils/validation.js';
import { cleanNote, dateOnly, guardMoneyEntry, idParam, mustFind } from './helpers.js';

const router = Router();

interface SaleBody {
  date?: unknown;
  amount?: unknown;
  paymentMethod?: unknown;
  note?: unknown;
}

router.post('/', asyncHandler(async (req, res) => {
  const { date, amount, paymentMethod = 'Cash', note } = (req.body ?? {}) as SaleBody;
  guardMoneyEntry({ date, amount, paymentMethod, note });
  const sale = await prisma.sale.create({
    data: {
      saleDate: dateOnly(date as string),
      amount: parseAmount(amount),
      paymentMethod: paymentMethod as string,
      note: cleanNote(note),
    },
  });
  res.status(201).json({ sale: mapSale(sale) });
}));

router.put('/:id', asyncHandler(async (req, res) => {
  const id = idParam(req, 'sales entry');
  const { date, amount, paymentMethod = 'Cash', note } = (req.body ?? {}) as SaleBody;
  guardMoneyEntry({ date, amount, paymentMethod, note });
  mustFind(await prisma.sale.findUnique({ where: { id: BigInt(id) } }), 'sales entry');
  const sale = await prisma.sale.update({
    where: { id: BigInt(id) },
    data: {
      saleDate: dateOnly(date as string),
      amount: parseAmount(amount),
      paymentMethod: paymentMethod as string,
      note: cleanNote(note),
    },
  });
  res.json({ sale: mapSale(sale) });
}));

router.delete('/:id', requireOwner, asyncHandler(async (req, res) => {
  const id = idParam(req, 'sales entry');
  mustFind(await prisma.sale.findUnique({ where: { id: BigInt(id) } }), 'sales entry');
  await prisma.sale.delete({ where: { id: BigInt(id) } });
  res.json({ ok: true });
}));

export default router;
