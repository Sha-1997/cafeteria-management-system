// Inventory stock items and adjustments.
//
// Quantity only ever changes through an adjustment (add/use with a date
// and a reason), so there is always a history explaining the number.
// Stock can never go below zero — checked in a transaction with the
// item row locked.

import { Router } from 'express';
import { lockRow, prisma } from '../db/prisma.js';
import { requireOwner } from '../middleware/auth.js';
import { mapStockAdjustment, mapStockItem } from '../services/stateService.js';
import { HttpError, asyncHandler, guard, notFound } from '../utils/httpError.js';
import {
  cleanName, parseId, parseQuantity, round3, validateDate, validateItemName,
  validateNote, validateQuantity, validateStockReason, validateStockUnit,
} from '../utils/validation.js';
import { cleanNote, dateOnly, duplicateNameError, idParam, mustFind } from './helpers.js';

const router = Router();

interface StockItemBody {
  name?: unknown;
  unit?: unknown;
  quantity?: unknown;
  lowStockThreshold?: unknown;
}

router.post('/', asyncHandler(async (req, res) => {
  const { name, unit, quantity = 0, lowStockThreshold = 0 } =
    (req.body ?? {}) as StockItemBody;
  guard(validateItemName(name, 'Item name'));
  guard(validateStockUnit(unit));
  guard(validateQuantity(quantity, { allowZero: true, label: 'Opening quantity' }));
  guard(validateQuantity(lowStockThreshold, { allowZero: true, label: 'Low-stock level' }));
  try {
    const item = await prisma.stockItem.create({
      data: {
        name: cleanName(name),
        unit: unit as string,
        quantity: parseQuantity(quantity),
        lowThreshold: parseQuantity(lowStockThreshold),
      },
    });
    res.status(201).json({ item: mapStockItem(item) });
  } catch (err) {
    throw duplicateNameError(err, 'stock item') || err;
  }
}));

// Name/unit/low-stock level only — quantity changes via adjustments.
router.put('/:id', asyncHandler(async (req, res) => {
  const id = idParam(req, 'stock item');
  const { name, unit, lowStockThreshold = 0 } = (req.body ?? {}) as StockItemBody;
  guard(validateItemName(name, 'Item name'));
  guard(validateStockUnit(unit));
  guard(validateQuantity(lowStockThreshold, { allowZero: true, label: 'Low-stock level' }));
  mustFind(await prisma.stockItem.findUnique({ where: { id: BigInt(id) } }), 'stock item');
  try {
    const item = await prisma.stockItem.update({
      where: { id: BigInt(id) },
      data: {
        name: cleanName(name),
        unit: unit as string,
        lowThreshold: parseQuantity(lowStockThreshold),
      },
    });
    res.json({ item: mapStockItem(item) });
  } catch (err) {
    throw duplicateNameError(err, 'stock item') || err;
  }
}));

// Deleting a stock item also deletes its adjustment history (FK CASCADE).
router.delete('/:id', requireOwner, asyncHandler(async (req, res) => {
  const id = idParam(req, 'stock item');
  mustFind(await prisma.stockItem.findUnique({ where: { id: BigInt(id) } }), 'stock item');
  await prisma.stockItem.delete({ where: { id: BigInt(id) } });
  res.json({ ok: true });
}));

interface AdjustmentBody {
  direction?: unknown;
  quantity?: unknown;
  date?: unknown;
  reason?: unknown;
  note?: unknown;
}

// Add stock (direction "in") or use stock (direction "out").
router.post('/:id/adjustments', asyncHandler(async (req, res) => {
  const itemId = idParam(req, 'stock item');
  const { direction, quantity, date, reason, note } =
    (req.body ?? {}) as AdjustmentBody;
  if (direction !== 'in' && direction !== 'out') {
    throw new HttpError(400, 'Invalid stock direction.');
  }
  guard(validateQuantity(quantity));
  guard(validateDate(date));
  guard(validateStockReason(reason));
  guard(validateNote(note));
  const qty = parseQuantity(quantity);
  const change = direction === 'in' ? qty : -qty;

  const adjustment = await prisma.$transaction(async (tx) => {
    if (!(await lockRow(tx, 'stock_items', BigInt(itemId)))) {
      throw notFound('stock item');
    }
    const item = mustFind(
      await tx.stockItem.findUnique({ where: { id: BigInt(itemId) } }),
      'stock item',
    );
    const nextQuantity = round3(Number(item.quantity) + change);
    if (nextQuantity < 0) {
      throw new HttpError(
        400,
        `Only ${Number(item.quantity)} ${item.unit} of ${item.name} in stock — cannot remove ${qty} ${item.unit}.`,
      );
    }
    const created = await tx.stockAdjustment.create({
      data: {
        itemId: BigInt(itemId),
        adjustmentDate: dateOnly(date as string),
        quantityChange: change,
        reason: reason as string,
        note: cleanNote(note),
      },
    });
    await tx.stockItem.update({
      where: { id: BigInt(itemId) },
      data: { quantity: nextQuantity },
    });
    return mapStockAdjustment(created);
  });

  res.status(201).json({ adjustment });
}));

// Undo one adjustment (owner only) — reverses its effect on quantity.
router.delete('/adjustments/:adjustmentId', requireOwner, asyncHandler(async (req, res) => {
  const adjustmentId = parseId(req.params.adjustmentId);
  if (adjustmentId === null) throw notFound('adjustment');

  await prisma.$transaction(async (tx) => {
    if (!(await lockRow(tx, 'stock_adjustments', BigInt(adjustmentId)))) {
      throw notFound('adjustment');
    }
    const adjustment = mustFind(
      await tx.stockAdjustment.findUnique({ where: { id: BigInt(adjustmentId) } }),
      'adjustment',
    );

    if (await lockRow(tx, 'stock_items', adjustment.itemId)) {
      const item = await tx.stockItem.findUnique({ where: { id: adjustment.itemId } });
      if (item) {
        const nextQuantity = round3(
          Number(item.quantity) - Number(adjustment.quantityChange),
        );
        if (nextQuantity < 0) {
          throw new HttpError(
            400,
            'This adjustment cannot be removed because the stock has already been used.',
          );
        }
        await tx.stockItem.update({
          where: { id: adjustment.itemId },
          data: { quantity: nextQuantity },
        });
      }
    }
    await tx.stockAdjustment.delete({ where: { id: BigInt(adjustmentId) } });
  });

  res.json({ ok: true });
}));

export default router;
