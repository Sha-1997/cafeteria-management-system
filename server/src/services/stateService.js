// Loads the full application state from MySQL and shapes it exactly like
// the client's store data model, so the React pages work unchanged.
// Column names in the database are snake_case; the client uses camelCase.

import { query } from '../db/pool.js';

const num = (value) => Number(value) || 0;
const stamp = (value) =>
  value instanceof Date ? value.toISOString() : String(value ?? '');

export const mapSale = (r) => ({
  id: r.id, date: r.sale_date, amount: num(r.amount),
  paymentMethod: r.payment_method, note: r.note,
  createdAt: stamp(r.created_at), updatedAt: stamp(r.updated_at),
});

export const mapCustomer = (r) => ({
  id: r.id, name: r.name, phone: r.phone,
  createdAt: stamp(r.created_at), updatedAt: stamp(r.updated_at),
});

export const mapCreditEntry = (r) => ({
  id: r.id, customerId: r.customer_id, type: r.entry_type,
  date: r.entry_date, amount: num(r.amount),
  paymentMethod: r.payment_method, note: r.note,
  createdAt: stamp(r.created_at), updatedAt: stamp(r.updated_at),
});

export const mapExpense = (r) => ({
  id: r.id, date: r.expense_date, category: r.category, amount: num(r.amount),
  paymentMethod: r.payment_method, paidTo: r.paid_to, note: r.note,
  createdAt: stamp(r.created_at), updatedAt: stamp(r.updated_at),
});

export const mapSupplier = (r) => ({
  id: r.id, name: r.name, phone: r.phone,
  paymentLink: r.payment_link || '', payoutNote: r.payout_note || '',
  createdAt: stamp(r.created_at), updatedAt: stamp(r.updated_at),
});

export const mapPurchase = (r) => ({
  id: r.id, supplierId: r.supplier_id, date: r.purchase_date, item: r.item,
  amount: num(r.amount), paidAmount: num(r.paid_now),
  paymentMethod: r.payment_method, note: r.note,
  createdAt: stamp(r.created_at), updatedAt: stamp(r.updated_at),
});

export const mapSupplierPayment = (r) => ({
  id: r.id, purchaseId: r.purchase_id, supplierId: r.supplier_id,
  date: r.payment_date, amount: num(r.amount),
  paymentMethod: r.payment_method, note: r.note,
  createdAt: stamp(r.created_at), updatedAt: stamp(r.updated_at),
});

export const mapStockItem = (r) => ({
  id: r.id, name: r.name, unit: r.unit, quantity: num(r.quantity),
  lowStockThreshold: num(r.low_threshold),
  createdAt: stamp(r.created_at), updatedAt: stamp(r.updated_at),
});

export const mapStockAdjustment = (r) => ({
  id: r.id, itemId: r.item_id, date: r.adjustment_date,
  change: num(r.quantity_change), reason: r.reason, note: r.note,
  createdAt: stamp(r.created_at), updatedAt: stamp(r.updated_at),
});

export const mapPaymentLink = (r) => ({
  id: r.id, customerId: r.customer_id, gateway: r.gateway,
  gatewayRef: r.gateway_ref, url: r.url, amount: num(r.amount),
  currency: r.currency, status: r.status, creditEntryId: r.credit_entry_id,
  paidAt: r.paid_at ? stamp(r.paid_at) : null,
  createdAt: stamp(r.created_at), updatedAt: stamp(r.updated_at),
});

export async function getSettings() {
  const rows = await query('SELECT cafeteria_name, currency FROM settings WHERE id = 1');
  if (rows.length === 0) return { cafeteriaName: 'My Cafeteria', currency: 'AED' };
  return { cafeteriaName: rows[0].cafeteria_name, currency: rows[0].currency };
}

/** Everything the client needs in one load (GET /api/state). */
export async function getFullState() {
  const [
    settings, sales, customers, creditEntries, expenses,
    suppliers, purchases, supplierPayments, stockItems, stockAdjustments,
    paymentLinks,
  ] = await Promise.all([
    getSettings(),
    query('SELECT * FROM sales ORDER BY sale_date, created_at, id'),
    query('SELECT * FROM customers ORDER BY name'),
    query('SELECT * FROM credit_entries ORDER BY entry_date, created_at, id'),
    query('SELECT * FROM expenses ORDER BY expense_date, created_at, id'),
    query('SELECT * FROM suppliers ORDER BY name'),
    query('SELECT * FROM purchases ORDER BY purchase_date, created_at, id'),
    query('SELECT * FROM supplier_payments ORDER BY payment_date, created_at, id'),
    query('SELECT * FROM stock_items ORDER BY name'),
    query('SELECT * FROM stock_adjustments ORDER BY adjustment_date, created_at, id'),
    // Tolerate a database that has not run the latest migrate yet.
    query('SELECT * FROM payment_links ORDER BY created_at DESC, id DESC LIMIT 100')
      .catch((err) => {
        if (err.code === 'ER_NO_SUCH_TABLE') return [];
        throw err;
      }),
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
