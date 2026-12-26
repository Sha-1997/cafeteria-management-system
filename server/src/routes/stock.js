// Inventory stock items and adjustments.
//
// Quantity only ever changes through an adjustment (add/use with a date
// and a reason), so there is always a history explaining the number.
// Stock can never go below zero — checked in a transaction with the
// item row locked.

import { Router } from 'express';
import { query, withTransaction } from '../db/pool.js';
import { requireOwner } from '../middleware/auth.js';
import { mapStockAdjustment, mapStockItem } from '../services/stateService.js';
import { HttpError, asyncHandler, guard, notFound } from '../utils/httpError.js';
import {
  cleanName, parseId, parseQuantity, round3, validateDate, validateItemName,
  validateNote, validateQuantity, validateStockReason, validateStockUnit,
} from '../utils/validation.js';
import { cleanNote, duplicateNameError, findById, idParam } from './helpers.js';

const router = Router();

router.post('/', asyncHandler(async (req, res) => {
  const { name, unit, quantity = 0, lowStockThreshold = 0 } = req.body ?? {};
  guard(validateItemName(name, 'Item name'));
  guard(validateStockUnit(unit));
  guard(validateQuantity(quantity, { allowZero: true, label: 'Opening quantity' }));
  guard(validateQuantity(lowStockThreshold, { allowZero: true, label: 'Low-stock level' }));
  try {
    const result = await query(
      'INSERT INTO stock_items (name, unit, quantity, low_threshold) VALUES (?, ?, ?, ?)',
      [cleanName(name), unit, parseQuantity(quantity), parseQuantity(lowStockThreshold)],
    );
    res.status(201).json({
      item: mapStockItem(await findById('stock_items', result.insertId, 'stock item')),
    });
  } catch (err) {
    throw duplicateNameError(err, 'stock item') || err;
  }
}));

// Name/unit/low-stock level only — quantity changes via adjustments.
router.put('/:id', asyncHandler(async (req, res) => {
  const id = idParam(req, 'stock item');
  const { name, unit, lowStockThreshold = 0 } = req.body ?? {};
  guard(validateItemName(name, 'Item name'));
  guard(validateStockUnit(unit));
  guard(validateQuantity(lowStockThreshold, { allowZero: true, label: 'Low-stock level' }));
  await findById('stock_items', id, 'stock item');
  try {
    await query(
      'UPDATE stock_items SET name = ?, unit = ?, low_threshold = ? WHERE id = ?',
      [cleanName(name), unit, parseQuantity(lowStockThreshold), id],
    );
  } catch (err) {
    throw duplicateNameError(err, 'stock item') || err;
  }
  res.json({ item: mapStockItem(await findById('stock_items', id, 'stock item')) });
}));

// Deleting a stock item also deletes its adjustment history (FK CASCADE).
router.delete('/:id', requireOwner, asyncHandler(async (req, res) => {
  const id = idParam(req, 'stock item');
  await findById('stock_items', id, 'stock item');
  await query('DELETE FROM stock_items WHERE id = ?', [id]);
  res.json({ ok: true });
}));

// Add stock (direction "in") or use stock (direction "out").
router.post('/:id/adjustments', asyncHandler(async (req, res) => {
  const itemId = idParam(req, 'stock item');
  const { direction, quantity, date, reason, note } = req.body ?? {};
  if (direction !== 'in' && direction !== 'out') {
    throw new HttpError(400, 'Invalid stock direction.');
  }
  guard(validateQuantity(quantity));
  guard(validateDate(date));
  guard(validateStockReason(reason));
  guard(validateNote(note));
  const qty = parseQuantity(quantity);
  const change = direction === 'in' ? qty : -qty;

  const adjustment = await withTransaction(async (connection) => {
    const [items] = await connection.execute(
      'SELECT * FROM stock_items WHERE id = ? FOR UPDATE', [itemId],
    );
    if (items.length === 0) throw notFound('stock item');
    const item = items[0];
    const nextQuantity = round3(Number(item.quantity) + change);
    if (nextQuantity < 0) {
      throw new HttpError(
        400,
        `Only ${Number(item.quantity)} ${item.unit} of ${item.name} in stock — cannot remove ${qty} ${item.unit}.`,
      );
    }
    const [result] = await connection.execute(
      `INSERT INTO stock_adjustments (item_id, adjustment_date, quantity_change, reason, note)
       VALUES (?, ?, ?, ?, ?)`,
      [itemId, date, change, reason, cleanNote(note)],
    );
    await connection.execute(
      'UPDATE stock_items SET quantity = ? WHERE id = ?', [nextQuantity, itemId],
    );
    const [inserted] = await connection.execute(
      'SELECT * FROM stock_adjustments WHERE id = ?', [result.insertId],
    );
    return mapStockAdjustment(inserted[0]);
  });

  res.status(201).json({ adjustment });
}));

// Undo one adjustment (owner only) — reverses its effect on quantity.
router.delete('/adjustments/:adjustmentId', requireOwner, asyncHandler(async (req, res) => {
  const adjustmentId = parseId(req.params.adjustmentId);
  if (adjustmentId === null) throw notFound('adjustment');

  await withTransaction(async (connection) => {
    const [adjustments] = await connection.execute(
      'SELECT * FROM stock_adjustments WHERE id = ? FOR UPDATE', [adjustmentId],
    );
    if (adjustments.length === 0) throw notFound('adjustment');
    const adjustment = adjustments[0];

    const [items] = await connection.execute(
      'SELECT * FROM stock_items WHERE id = ? FOR UPDATE', [adjustment.item_id],
    );
    if (items.length > 0) {
      const nextQuantity = round3(
        Number(items[0].quantity) - Number(adjustment.quantity_change),
      );
      if (nextQuantity < 0) {
        throw new HttpError(
          400,
          'This adjustment cannot be removed because the stock has already been used.',
        );
      }
      await connection.execute(
        'UPDATE stock_items SET quantity = ? WHERE id = ?',
        [nextQuantity, adjustment.item_id],
      );
    }
    await connection.execute('DELETE FROM stock_adjustments WHERE id = ?', [adjustmentId]);
  });

  res.json({ ok: true });
}));

export default router;
