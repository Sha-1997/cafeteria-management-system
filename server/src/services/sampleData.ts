// Sample data — the same style of demo data the client used to seed in
// localStorage, now inserted into MySQL via Prisma. Used by
// `npm run seed` (only when the books are empty) and by
// Settings -> Load Sample Data (owner only, replaces current data).
// Spread over the last ~5 weeks so week/month/year reports look real.

import type { Prisma } from '@prisma/client';
import { prisma, type DbClient } from '../db/prisma.js';
import { dateOnly } from '../routes/helpers.js';
import { PAYMENT_METHODS, daysAgoISO, round2, todayISO } from '../utils/validation.js';

/** True when there is no business data yet. */
export async function booksAreEmpty(db: DbClient = prisma): Promise<boolean> {
  const [sales, customers, expenses, suppliers, stockItems] = await Promise.all([
    db.sale.count(),
    db.customer.count(),
    db.expense.count(),
    db.supplier.count(),
    db.stockItem.count(),
  ]);
  return sales + customers + expenses + suppliers + stockItems === 0;
}

/** Delete all business data (settings and users are kept). */
export async function clearBusinessData(tx: Prisma.TransactionClient): Promise<void> {
  // Children before parents (FK order), same set as before.
  await tx.paymentLink.deleteMany();
  await tx.supplierPayment.deleteMany();
  await tx.purchase.deleteMany();
  await tx.creditEntry.deleteMany();
  await tx.stockAdjustment.deleteMany();
  await tx.expense.deleteMany();
  await tx.sale.deleteMany();
  await tx.stockItem.deleteMany();
  await tx.supplier.deleteMany();
  await tx.customer.deleteMany();
}

async function insertSampleData(tx: Prisma.TransactionClient): Promise<void> {
  const methods = PAYMENT_METHODS;

  const customerIds: bigint[] = [];
  for (const [name, phone] of [
    ['Rashid', '+971 50 123 4567'],
    ['Suresh Kumar', '+971 55 987 6543'],
    ['Mohammed Ali', ''],
    ['Faisal', '+971 52 555 0199'],
  ] as const) {
    const created = await tx.customer.create({ data: { name, phone } });
    customerIds.push(created.id);
  }

  const supplierIds: bigint[] = [];
  for (const [name, phone] of [
    ['Al Noor Trading', '+971 4 555 0132'],
    ['Fresh Mart Wholesale', '+971 50 555 0177'],
  ] as const) {
    const created = await tx.supplier.create({ data: { name, phone } });
    supplierIds.push(created.id);
  }

  // Daily sales for the last 35 days (deterministic, weekends higher).
  for (let ago = 34; ago >= 0; ago -= 1) {
    const date = daysAgoISO(ago);
    const day = new Date(`${date}T00:00:00`).getDay();
    const base = 950 + ((ago * 137) % 420);
    const amount = ago === 0 ? 860 : round2(day === 5 || day === 6 ? base * 1.25 : base);
    await tx.sale.create({
      data: {
        saleDate: dateOnly(date),
        amount,
        paymentMethod: methods[ago % methods.length],
        note: ago === 0 ? 'Morning + lunch so far' : '',
      },
    });
  }

  const expensePlan: Array<[number, string, number, string]> = [
    [0, 'Vegetables', 75, 'Morning market'], [0, 'Other', 45, 'Cleaning items'],
    [1, 'Milk', 90, ''], [1, 'Vegetables', 110, ''],
    [2, 'Transport', 60, 'Delivery'], [3, 'Milk', 95, ''],
    [4, 'Gas', 180, 'Cylinder refill'], [5, 'Vegetables', 320, 'Weekly market'],
    [7, 'Wages', 2400, 'Staff wages — week'], [8, 'Milk', 92, ''],
    [10, 'Vegetables', 285, ''], [12, 'Electricity', 640, 'Monthly bill'],
    [14, 'Wages', 2400, 'Staff wages — week'], [15, 'Milk', 98, ''],
    [18, 'Vegetables', 310, ''], [20, 'Water', 210, 'Monthly bill'],
    [21, 'Wages', 2400, 'Staff wages — week'], [24, 'Rent', 4500, 'Monthly rent'],
    [26, 'Vegetables', 295, ''], [28, 'Wages', 2400, 'Staff wages — week'],
    [30, 'Gas', 175, 'Cylinder refill'], [33, 'Milk', 90, ''],
  ];
  for (let i = 0; i < expensePlan.length; i += 1) {
    const [ago, category, amount, note] = expensePlan[i];
    await tx.expense.create({
      data: {
        expenseDate: dateOnly(daysAgoISO(ago)),
        category,
        amount,
        paymentMethod:
          category === 'Wages' || category === 'Rent' ? 'Bank Transfer' : methods[i % 2],
        paidTo: '',
        note,
      },
    });
  }

  const purchaseIds: bigint[] = [];
  const purchasePlan: Array<[number, string, number, number, number, string, string]> = [
    [0, 'Rice, oil, flour — monthly stock', 20, 3850, 2000, 'Bank Transfer', 'Invoice 1042'],
    [1, 'Chicken and frozen items', 6, 1240, 1240, 'Cash', ''],
    [1, 'Vegetables — bulk order', 2, 680, 300, 'Cash', 'Balance to pay this week'],
    [0, 'Tea, sugar, disposable cups', 1, 460, 0, 'Cash', 'Pay on delivery next order'],
  ];
  for (const [supplier, item, ago, amount, paidNow, method, note] of purchasePlan) {
    const created = await tx.purchase.create({
      data: {
        supplierId: supplierIds[supplier],
        purchaseDate: dateOnly(daysAgoISO(ago)),
        item,
        amount,
        paidNow,
        paymentMethod: method,
        note,
      },
    });
    purchaseIds.push(created.id);
  }

  await tx.supplierPayment.create({
    data: {
      purchaseId: purchaseIds[0],
      supplierId: supplierIds[0],
      paymentDate: dateOnly(daysAgoISO(9)),
      amount: 1000,
      paymentMethod: 'Bank Transfer',
      note: 'Part payment — Invoice 1042',
    },
  });

  const stockIds: bigint[] = [];
  const stockPlan: Array<[string, string, number, number]> = [
    ['Rice', 'kg', 85, 25], ['Cooking Oil', 'L', 18, 20], ['Chicken', 'kg', 32, 15],
    ['Milk', 'L', 9, 12], ['Tea Powder', 'kg', 6.5, 3], ['Sugar', 'kg', 24, 10],
    ['Disposable Cups', 'packets', 14, 10], ['Eggs', 'dozen', 11, 8],
  ];
  for (const [name, unit, quantity, threshold] of stockPlan) {
    const created = await tx.stockItem.create({
      data: { name, unit, quantity, lowThreshold: threshold },
    });
    stockIds.push(created.id);
  }

  const adjustmentPlan: Array<[number, number, number, string, string]> = [
    [0, 20, 100, 'Purchase received', 'Monthly stock'],
    [0, 1, -15, 'Used in kitchen', ''],
    [3, 1, -6, 'Used in kitchen', ''],
  ];
  for (const [item, ago, change, reason, note] of adjustmentPlan) {
    await tx.stockAdjustment.create({
      data: {
        itemId: stockIds[item],
        adjustmentDate: dateOnly(daysAgoISO(ago)),
        quantityChange: change,
        reason,
        note,
      },
    });
  }

  const creditPlan: Array<[number, 'credit' | 'payment', number, number, string | null, string]> = [
    [0, 'credit', 120, 12, null, 'Tea + snacks'],
    [0, 'payment', 120, 10, 'Cash', ''],
    [0, 'credit', 85, 1, null, 'Lunch'],
    [1, 'credit', 240, 3, null, 'Meals for the week'],
    [1, 'payment', 100, 0, 'UPI / Online', ''],
    [2, 'credit', 60, 0, null, 'Breakfast'],
    [3, 'credit', 310, 8, null, 'Team lunch'],
    [3, 'payment', 310, 5, 'Card', ''],
  ];
  for (const [customer, type, amount, ago, method, note] of creditPlan) {
    await tx.creditEntry.create({
      data: {
        customerId: customerIds[customer],
        entryType: type,
        entryDate: dateOnly(ago === 0 ? todayISO() : daysAgoISO(ago)),
        amount,
        paymentMethod: method,
        note,
      },
    });
  }
}

/** Seed sample data only when the books are empty. Returns true if seeded. */
export async function seedSampleDataIfEmpty(): Promise<boolean> {
  return prisma.$transaction(
    async (tx) => {
      if (!(await booksAreEmpty(tx))) return false;
      await insertSampleData(tx);
      return true;
    },
    { timeout: 30000 },
  );
}

/** Replace all business data with fresh sample data (owner action). */
export async function replaceWithSampleData(): Promise<void> {
  await prisma.$transaction(
    async (tx) => {
      await clearBusinessData(tx);
      await insertSampleData(tx);
    },
    { timeout: 30000 },
  );
}
