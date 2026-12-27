// Purchases and payments to suppliers.
//
// Accounting rule (same as the client): a purchase records the full
// value bought; only money actually paid (paid_now + later supplier
// payments) leaves the cash. The unpaid part is supplier payable.
// A supplier payment can never exceed what is still payable on that
// purchase — checked inside a transaction with the purchase row locked.

import { Router } from 'express';
import { lockRow, prisma } from '../db/prisma.js';
import { requireOwner } from '../middleware/auth.js';
import { mapPurchase, mapSupplierPayment } from '../services/stateService.js';
import { HttpError, asyncHandler, guard, notFound } from '../utils/httpError.js';
import {
  cleanName, parseAmount, parseId, round2, validateAmount,
  validateAmountAllowZero, validateDate, validateItemName, validateNote,
  validatePaymentMethod,
} from '../utils/validation.js';
import { cleanNote, dateOnly, guardMoneyEntry, idParam, mustFind } from './helpers.js';

const router = Router();

interface PurchaseBody {
  supplierId?: unknown;
  item?: unknown;
  date?: unknown;
  amount?: unknown;
  paidAmount?: unknown;
  paymentMethod?: unknown;
  note?: unknown;
}

function readPurchase(body: PurchaseBody | undefined) {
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
    date: date as string,
    amount: parseAmount(amount),
    paidAmount: parseAmount(paidAmount),
    paymentMethod: paymentMethod as string,
    note: cleanNote(note),
  };
}

async function mustFindSupplier(supplierId: number): Promise<void> {
  mustFind(
    await prisma.supplier.findUnique({ where: { id: BigInt(supplierId) } }),
    'supplier',
  );
}

router.post('/', asyncHandler(async (req, res) => {
  const p = readPurchase(req.body as PurchaseBody | undefined);
  await mustFindSupplier(p.supplierId);
  const purchase = await prisma.purchase.create({
    data: {
      supplierId: BigInt(p.supplierId),
      purchaseDate: dateOnly(p.date),
      item: p.item,
      amount: p.amount,
      paidNow: p.paidAmount,
      paymentMethod: p.paymentMethod,
      note: p.note,
    },
  });
  res.status(201).json({ purchase: mapPurchase(purchase) });
}));

router.put('/:id', asyncHandler(async (req, res) => {
  const id = idParam(req, 'purchase');
  const p = readPurchase(req.body as PurchaseBody | undefined);
  await mustFindSupplier(p.supplierId);

  const purchase = await prisma.$transaction(async (tx) => {
    if (!(await lockRow(tx, 'purchases', BigInt(id)))) throw notFound('purchase');
    // Later payments already made must stay covered by the new amount.
    const paid = await tx.supplierPayment.aggregate({
      where: { purchaseId: BigInt(id) },
      _sum: { amount: true },
    });
    if (round2(p.paidAmount + Number(paid._sum.amount ?? 0)) > p.amount) {
      throw new HttpError(
        400,
        'This purchase already has payments recorded against it, so the amount cannot be less than what has been paid in total.',
      );
    }
    const updated = await tx.purchase.update({
      where: { id: BigInt(id) },
      data: {
        supplierId: BigInt(p.supplierId),
        purchaseDate: dateOnly(p.date),
        item: p.item,
        amount: p.amount,
        paidNow: p.paidAmount,
        paymentMethod: p.paymentMethod,
        note: p.note,
      },
    });
    // Keep denormalised supplier_id on payments in step with the purchase.
    await tx.supplierPayment.updateMany({
      where: { purchaseId: BigInt(id) },
      data: { supplierId: BigInt(p.supplierId) },
    });
    return updated;
  });

  res.json({ purchase: mapPurchase(purchase) });
}));

router.delete('/:id', requireOwner, asyncHandler(async (req, res) => {
  const id = idParam(req, 'purchase');
  await prisma.$transaction(async (tx) => {
    if (!(await lockRow(tx, 'purchases', BigInt(id)))) throw notFound('purchase');
    const total = await tx.supplierPayment.count({ where: { purchaseId: BigInt(id) } });
    if (total > 0) {
      throw new HttpError(
        400,
        'This purchase has supplier payments recorded against it. Delete those payments first.',
      );
    }
    await tx.purchase.delete({ where: { id: BigInt(id) } });
  });
  res.json({ ok: true });
}));

interface PaymentBody {
  date?: unknown;
  amount?: unknown;
  paymentMethod?: unknown;
  note?: unknown;
}

// Pay a supplier against one specific purchase.
router.post('/:id/payments', asyncHandler(async (req, res) => {
  const purchaseId = idParam(req, 'purchase');
  const { date, amount, paymentMethod = 'Cash', note } =
    (req.body ?? {}) as PaymentBody;
  guardMoneyEntry({ date, amount, paymentMethod, note });
  const value = parseAmount(amount);

  const payment = await prisma.$transaction(async (tx) => {
    if (!(await lockRow(tx, 'purchases', BigInt(purchaseId)))) {
      throw notFound('purchase');
    }
    const purchase = mustFind(
      await tx.purchase.findUnique({ where: { id: BigInt(purchaseId) } }),
      'purchase',
    );

    const paid = await tx.supplierPayment.aggregate({
      where: { purchaseId: BigInt(purchaseId) },
      _sum: { amount: true },
    });
    const remaining = round2(
      Number(purchase.amount) - Number(purchase.paidNow) - Number(paid._sum.amount ?? 0),
    );
    if (value > remaining) {
      throw new HttpError(400, remaining <= 0
        ? 'This purchase is already fully paid.'
        : `Payment cannot be more than the amount still payable (${remaining.toFixed(2)}).`);
    }

    const created = await tx.supplierPayment.create({
      data: {
        purchaseId: BigInt(purchaseId),
        supplierId: purchase.supplierId,
        paymentDate: dateOnly(date as string),
        amount: value,
        paymentMethod: paymentMethod as string,
        note: cleanNote(note),
      },
    });
    return mapSupplierPayment(created);
  });

  res.status(201).json({ payment });
}));

// Delete one supplier payment (owner only) — amount becomes payable again.
router.delete('/payments/:paymentId', requireOwner, asyncHandler(async (req, res) => {
  const paymentId = parseId(req.params.paymentId);
  if (paymentId === null) throw notFound('payment');
  mustFind(
    await prisma.supplierPayment.findUnique({ where: { id: BigInt(paymentId) } }),
    'payment',
  );
  await prisma.supplierPayment.delete({ where: { id: BigInt(paymentId) } });
  res.json({ ok: true });
}));

export default router;
