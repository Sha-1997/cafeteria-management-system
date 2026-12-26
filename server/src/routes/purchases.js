// Purchases and payments to suppliers.
//
// Accounting rule (same as the client): a purchase records the full
// value bought; only money actually paid (paid_now + later supplier
// payments) leaves the cash. The unpaid part is supplier payable.
// A supplier payment can never exceed what is still payable on that
// purchase — checked inside a transaction with the purchase row locked.

import { Router } from 'express';
import { query, withTransaction } from '../db/pool.js';
import { requireOwner } from '../middleware/auth.js';
import { mapPurchase, mapSupplierPayment } from '../services/stateService.js';
import { HttpError, asyncHandler, guard, notFound } from '../utils/httpError.js';
import {
  cleanName, parseAmount, parseId, round2, validateAmount,
  validateAmountAllowZero, validateDate, validateItemName, validateNote,
  validatePaymentMethod,
} from '../utils/validation.js';
import { cleanNote, findById, guardMoneyEntry, idParam } from './helpers.js';

const router = Router();

function readPurchase(body) {
  const {
    supplierId, item, date, amount, paidAmount = 0,
    paymentMethod = 'Cash', note,
  } = body ?? {};
  const supplier = parseId(supplierId);
  if (supplier === null) throw new HttpError(400, 'Please select a supplier.');
  guard(validateItemName(item, 'Item / description'));
  guard(validateDate(date));
  guard(validateAmount(amount));
  guard(validateAmountAllowZero(paidAmount, 'Amount paid now'));
  guard(validatePaymentMethod(paymentMethod));
  guard(validateNote(note));
  if (parseAmount(paidAmount) > parseAmount(amount)) {
    throw new HttpError(400, 'Amount paid now cannot be more than the purchase amount.');
  }
  return {
    supplierId: supplier,
    item: cleanName(item),
    date,
    amount: parseAmount(amount),
    paidAmount: parseAmount(paidAmount),
    paymentMethod,
    note: cleanNote(note),
  };
}

router.post('/', asyncHandler(async (req, res) => {
  const p = readPurchase(req.body);
  await findById('suppliers', p.supplierId, 'supplier');
  const result = await query(
    `INSERT INTO purchases (supplier_id, purchase_date, item, amount, paid_now, payment_method, note)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [p.supplierId, p.date, p.item, p.amount, p.paidAmount, p.paymentMethod, p.note],
  );
  res.status(201).json({
    purchase: mapPurchase(await findById('purchases', result.insertId, 'purchase')),
  });
}));

router.put('/:id', asyncHandler(async (req, res) => {
  const id = idParam(req, 'purchase');
  const p = readPurchase(req.body);
  await findById('suppliers', p.supplierId, 'supplier');

  await withTransaction(async (connection) => {
    const [rows] = await connection.execute(
      'SELECT id FROM purchases WHERE id = ? FOR UPDATE', [id],
    );
    if (rows.length === 0) throw notFound('purchase');
    // Later payments already made must stay covered by the new amount.
    const [paid] = await connection.execute(
      'SELECT COALESCE(SUM(amount), 0) AS total FROM supplier_payments WHERE purchase_id = ?',
      [id],
    );
    if (round2(p.paidAmount + Number(paid[0].total)) > p.amount) {
      throw new HttpError(
        400,
        'This purchase already has payments recorded against it, so the amount cannot be less than what has been paid in total.',
      );
    }
    await connection.execute(
      `UPDATE purchases SET supplier_id = ?, purchase_date = ?, item = ?, amount = ?,
         paid_now = ?, payment_method = ?, note = ? WHERE id = ?`,
      [p.supplierId, p.date, p.item, p.amount, p.paidAmount, p.paymentMethod, p.note, id],
    );
    // Keep denormalised supplier_id on payments in step with the purchase.
    await connection.execute(
      'UPDATE supplier_payments SET supplier_id = ? WHERE purchase_id = ?',
      [p.supplierId, id],
    );
  });

  res.json({ purchase: mapPurchase(await findById('purchases', id, 'purchase')) });
}));

router.delete('/:id', requireOwner, asyncHandler(async (req, res) => {
  const id = idParam(req, 'purchase');
  await withTransaction(async (connection) => {
    const [rows] = await connection.execute(
      'SELECT id FROM purchases WHERE id = ? FOR UPDATE', [id],
    );
    if (rows.length === 0) throw notFound('purchase');
    const [payments] = await connection.execute(
      'SELECT COUNT(*) AS total FROM supplier_payments WHERE purchase_id = ?', [id],
    );
    if (Number(payments[0].total) > 0) {
      throw new HttpError(
        400,
        'This purchase has supplier payments recorded against it. Delete those payments first.',
      );
    }
    await connection.execute('DELETE FROM purchases WHERE id = ?', [id]);
  });
  res.json({ ok: true });
}));

// Pay a supplier against one specific purchase.
router.post('/:id/payments', asyncHandler(async (req, res) => {
  const purchaseId = idParam(req, 'purchase');
  const { date, amount, paymentMethod = 'Cash', note } = req.body ?? {};
  guardMoneyEntry({ date, amount, paymentMethod, note });
  const value = parseAmount(amount);

  const payment = await withTransaction(async (connection) => {
    const [purchases] = await connection.execute(
      'SELECT * FROM purchases WHERE id = ? FOR UPDATE', [purchaseId],
    );
    if (purchases.length === 0) throw notFound('purchase');
    const purchase = purchases[0];

    const [paid] = await connection.execute(
      'SELECT COALESCE(SUM(amount), 0) AS total FROM supplier_payments WHERE purchase_id = ?',
      [purchaseId],
    );
    const remaining = round2(
      Number(purchase.amount) - Number(purchase.paid_now) - Number(paid[0].total),
    );
    if (value > remaining) {
      throw new HttpError(400, remaining <= 0
        ? 'This purchase is already fully paid.'
        : `Payment cannot be more than the amount still payable (${remaining.toFixed(2)}).`);
    }

    const [result] = await connection.execute(
      `INSERT INTO supplier_payments (purchase_id, supplier_id, payment_date, amount, payment_method, note)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [purchaseId, purchase.supplier_id, date, value, paymentMethod, cleanNote(note)],
    );
    const [inserted] = await connection.execute(
      'SELECT * FROM supplier_payments WHERE id = ?', [result.insertId],
    );
    return mapSupplierPayment(inserted[0]);
  });

  res.status(201).json({ payment });
}));

// Delete one supplier payment (owner only) — amount becomes payable again.
router.delete('/payments/:paymentId', requireOwner, asyncHandler(async (req, res) => {
  const paymentId = parseId(req.params.paymentId);
  if (paymentId === null) throw notFound('payment');
  await findById('supplier_payments', paymentId, 'payment');
  await query('DELETE FROM supplier_payments WHERE id = ?', [paymentId]);
  res.json({ ok: true });
}));

export default router;
