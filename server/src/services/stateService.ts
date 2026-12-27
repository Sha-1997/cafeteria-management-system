// Loads the full application state from MySQL (via Prisma) and shapes it
// exactly like the client's store data model, so the React pages work
// unchanged. Database columns are snake_case; the client uses camelCase.
// Prisma returns BigInt ids and Decimal money — both are converted to
// plain numbers here, which is what the API has always returned.

import type {
  CreditEntry, Customer, Expense, PaymentLink, Purchase, Sale,
  StockAdjustment, StockItem, Supplier, SupplierPayment,
} from '@prisma/client';
import { prisma } from '../db/prisma.js';
import type { Currency } from '../types.js';

const num = (value: unknown): number => Number(value) || 0;
const stamp = (value: Date): string => value.toISOString();
const dateOnly = (value: Date): string => value.toISOString().slice(0, 10);

export const mapSale = (r: Sale) => ({
  id: Number(r.id), date: dateOnly(r.saleDate), amount: num(r.amount),
  paymentMethod: r.paymentMethod, note: r.note,
  createdAt: stamp(r.createdAt), updatedAt: stamp(r.updatedAt),
});

export const mapCustomer = (r: Customer) => ({
  id: Number(r.id), name: r.name, phone: r.phone,
  createdAt: stamp(r.createdAt), updatedAt: stamp(r.updatedAt),
});

export const mapCreditEntry = (r: CreditEntry) => ({
  id: Number(r.id), customerId: Number(r.customerId), type: r.entryType,
  date: dateOnly(r.entryDate), amount: num(r.amount),
  paymentMethod: r.paymentMethod, note: r.note,
  createdAt: stamp(r.createdAt), updatedAt: stamp(r.updatedAt),
});

export const mapExpense = (r: Expense) => ({
  id: Number(r.id), date: dateOnly(r.expenseDate), category: r.category,
  amount: num(r.amount), paymentMethod: r.paymentMethod, paidTo: r.paidTo,
  note: r.note, createdAt: stamp(r.createdAt), updatedAt: stamp(r.updatedAt),
});

export const mapSupplier = (r: Supplier) => ({
  id: Number(r.id), name: r.name, phone: r.phone,
  paymentLink: r.paymentLink || '', payoutNote: r.payoutNote || '',
  createdAt: stamp(r.createdAt), updatedAt: stamp(r.updatedAt),
});

export const mapPurchase = (r: Purchase) => ({
  id: Number(r.id), supplierId: Number(r.supplierId),
  date: dateOnly(r.purchaseDate), item: r.item,
  amount: num(r.amount), paidAmount: num(r.paidNow),
  paymentMethod: r.paymentMethod, note: r.note,
  createdAt: stamp(r.createdAt), updatedAt: stamp(r.updatedAt),
});

export const mapSupplierPayment = (r: SupplierPayment) => ({
  id: Number(r.id), purchaseId: Number(r.purchaseId),
  supplierId: Number(r.supplierId), date: dateOnly(r.paymentDate),
  amount: num(r.amount), paymentMethod: r.paymentMethod, note: r.note,
  createdAt: stamp(r.createdAt), updatedAt: stamp(r.updatedAt),
});

export const mapStockItem = (r: StockItem) => ({
  id: Number(r.id), name: r.name, unit: r.unit, quantity: num(r.quantity),
  lowStockThreshold: num(r.lowThreshold),
  createdAt: stamp(r.createdAt), updatedAt: stamp(r.updatedAt),
});

export const mapStockAdjustment = (r: StockAdjustment) => ({
  id: Number(r.id), itemId: Number(r.itemId), date: dateOnly(r.adjustmentDate),
  change: num(r.quantityChange), reason: r.reason, note: r.note,
  createdAt: stamp(r.createdAt), updatedAt: stamp(r.updatedAt),
});

export const mapPaymentLink = (r: PaymentLink) => ({
  id: Number(r.id), customerId: Number(r.customerId), gateway: r.gateway,
  gatewayRef: r.gatewayRef, url: r.url, amount: num(r.amount),
  currency: r.currency, status: r.status,
  creditEntryId: r.creditEntryId === null ? null : Number(r.creditEntryId),
  paidAt: r.paidAt ? stamp(r.paidAt) : null,
  createdAt: stamp(r.createdAt), updatedAt: stamp(r.updatedAt),
});

export interface SettingsDto {
  cafeteriaName: string;
  currency: Currency;
}

export async function getSettings(): Promise<SettingsDto> {
  const row = await prisma.settings.findUnique({ where: { id: 1 } });
  if (!row) return { cafeteriaName: 'My Cafeteria', currency: 'AED' };
  return { cafeteriaName: row.cafeteriaName, currency: row.currency };
}

/** Everything the client needs in one load (GET /api/state). */
export async function getFullState() {
  const [
    settings, sales, customers, creditEntries, expenses,
    suppliers, purchases, supplierPayments, stockItems, stockAdjustments,
    paymentLinks,
  ] = await Promise.all([
    getSettings(),
    prisma.sale.findMany({ orderBy: [{ saleDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }] }),
    prisma.customer.findMany({ orderBy: { name: 'asc' } }),
    prisma.creditEntry.findMany({ orderBy: [{ entryDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }] }),
    prisma.expense.findMany({ orderBy: [{ expenseDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }] }),
    prisma.supplier.findMany({ orderBy: { name: 'asc' } }),
    prisma.purchase.findMany({ orderBy: [{ purchaseDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }] }),
    prisma.supplierPayment.findMany({ orderBy: [{ paymentDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }] }),
    prisma.stockItem.findMany({ orderBy: { name: 'asc' } }),
    prisma.stockAdjustment.findMany({ orderBy: [{ adjustmentDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }] }),
    prisma.paymentLink.findMany({ orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 100 }),
  ]);

  return {
    settings,
    sales: sales.map(mapSale),
    customers: customers.map(mapCustomer),
    creditEntries: creditEntries.map(mapCreditEntry),
    expenses: expenses.map(mapExpense),
    suppliers: suppliers.map(mapSupplier),
    purchases: purchases.map(mapPurchase),
    supplierPayments: supplierPayments.map(mapSupplierPayment),
    inventoryItems: stockItems.map(mapStockItem),
    stockAdjustments: stockAdjustments.map(mapStockAdjustment),
    paymentLinks: paymentLinks.map(mapPaymentLink),
  };
}
