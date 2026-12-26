// ---------------------------------------------------------------------------
// Data store — connected to the Node.js + MySQL backend.
//
// The pages only ever call the functions in this file. Reads come from a
// local copy of the server state (loaded once from GET /api/state and
// refreshed after every change); writes go to the API, where validation,
// balance checks and role checks are enforced again on the server.
//
// ACCOUNTING MODEL (one consistent set of definitions everywhere —
// dashboard, ledger and reports all use the derived functions below, so
// every figure reconciles with every other figure):
//
//   Sales              Money earned from selling. Credit given to a
//                      customer is NOT counted as a sale (that would
//                      double-count); it is money owed to the cafeteria.
//   Credit given       Added to what a customer owes. No money moves.
//   Credit collected   Payments received from credit customers. Money in.
//   Outstanding credit Total credit given - total credit collected.
//   Expenses           Day-to-day costs paid out. Money out.
//   Purchases          Goods bought from suppliers; the unpaid part is
//                      money the cafeteria owes the supplier.
//   Supplier payable   Total purchases - total paid to suppliers.
//   Cash in Hand       (Sales + Credit collected)
//                      - (Expenses + Payments to suppliers), all time.
//   Net Cash Flow      Same formula, for one period only.
//
// The Ledger lists every transaction with its cash effect; its final
// running balance always equals Cash in Hand.
// ---------------------------------------------------------------------------

import { PAYMENT_METHODS, filterByPeriod, inPeriod, round2, sumBy } from './utils.js';

const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/$/, '');

function emptyState() {
  return {
    settings: { cafeteriaName: 'My Cafeteria', currency: 'AED' },
    sales: [],
    customers: [],
    creditEntries: [],
    expenses: [],
    suppliers: [],
    purchases: [],
    supplierPayments: [],
    inventoryItems: [],
    stockAdjustments: [],
    paymentLinks: [],
  };
}

let state = emptyState();
const listeners = new Set();

function setState(nextState) {
  state = { ...emptyState(), ...nextState };
  listeners.forEach((listener) => listener(state));
}

export function getState() {
  return state;
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// --- API helper -------------------------------------------------------------
// Sends the login cookie with every request (credentials: 'include').
// Server errors arrive as { error: "clean message" } and are rethrown as
// Error objects the forms already know how to display as toasts.

async function api(path, { method = 'GET', body } = {}) {
  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      credentials: 'include',
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Cannot reach the server. Is the backend running on port 5000?');
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401) {
      // Session expired — tell the app to show the login page again.
      window.dispatchEvent(new CustomEvent('cafeteria:unauthorized'));
    }
    throw new Error(data.error || 'Something went wrong. Please try again.');
  }
  return data;
}

/** Reload the full state from the server and notify all pages. */
export async function loadState() {
  setState(await api('/state'));
  return state;
}

// --- Auth -------------------------------------------------------------------

/** { needsSetup, user } — decides between register / login / the app. */
export function fetchSession() {
  return api('/auth/status');
}

export async function login(email, password) {
  const { user } = await api('/auth/login', { method: 'POST', body: { email, password } });
  await loadState();
  return user;
}

/** First run only: creates the owner account. */
export async function registerOwner({ name, email, password }) {
  const { user } = await api('/auth/register', {
    method: 'POST',
    body: { name, email, password },
  });
  await loadState();
  return user;
}

export async function logout() {
  await api('/auth/logout', { method: 'POST' }).catch(() => {});
  setState(emptyState());
}

export async function listUsers() {
  const { users } = await api('/auth/users');
  return users;
}

export async function createUser({ name, email, password, role }) {
  const { user } = await api('/auth/users', {
    method: 'POST',
    body: { name, email, password, role },
  });
  return user;
}

// --- Mutations --------------------------------------------------------------
// Each write goes to the API, then the state is refreshed from the server
// so what is on screen always matches the database.

async function mutate(path, options, pick) {
  const data = await api(path, options);
  await loadState();
  return pick ? data[pick] : data;
}

export function addSale(fields) {
  return mutate('/sales', { method: 'POST', body: fields }, 'sale');
}
export function updateSale(id, fields) {
  return mutate(`/sales/${id}`, { method: 'PUT', body: fields }, 'sale');
}
export function deleteSale(id) {
  return mutate(`/sales/${id}`, { method: 'DELETE' });
}

export function addExpense(fields) {
  return mutate('/expenses', { method: 'POST', body: fields }, 'expense');
}
export function updateExpense(id, fields) {
  return mutate(`/expenses/${id}`, { method: 'PUT', body: fields }, 'expense');
}
export function deleteExpense(id) {
  return mutate(`/expenses/${id}`, { method: 'DELETE' });
}

export function addCustomer(fields) {
  return mutate('/customers', { method: 'POST', body: fields }, 'customer');
}
export function updateCustomer(id, fields) {
  return mutate(`/customers/${id}`, { method: 'PUT', body: fields }, 'customer');
}
export function deleteCustomer(id) {
  return mutate(`/customers/${id}`, { method: 'DELETE' });
}
export function addCreditEntry({ customerId, ...fields }) {
  return mutate(`/customers/${customerId}/entries`, { method: 'POST', body: fields }, 'entry');
}
export function deleteCreditEntry(id) {
  return mutate(`/customers/entries/${id}`, { method: 'DELETE' });
}

/**
 * Create an online payment link for a credit customer (partial amount
 * allowed, up to their balance). The payment itself is recorded by the
 * server only when the gateway webhook confirms it — refresh state to
 * see the link turn "paid".
 */
export function createPaymentLink(customerId, amount) {
  return mutate(`/customers/${customerId}/payment-link`, {
    method: 'POST',
    body: { amount },
  }, 'paymentLink');
}

/** Owner-only: { gateway, currency, configured, webhookConfigured }. */
export async function fetchPaymentStatus() {
  const { paymentStatus } = await api('/settings/payment-status');
  return paymentStatus;
}

export function addSupplier(fields) {
  return mutate('/suppliers', { method: 'POST', body: fields }, 'supplier');
}
export function updateSupplier(id, fields) {
  return mutate(`/suppliers/${id}`, { method: 'PUT', body: fields }, 'supplier');
}
export function deleteSupplier(id) {
  return mutate(`/suppliers/${id}`, { method: 'DELETE' });
}

export function addPurchase(fields) {
  return mutate('/purchases', { method: 'POST', body: fields }, 'purchase');
}
export function updatePurchase(id, fields) {
  return mutate(`/purchases/${id}`, { method: 'PUT', body: fields }, 'purchase');
}
export function deletePurchase(id) {
  return mutate(`/purchases/${id}`, { method: 'DELETE' });
}
export function addSupplierPayment({ purchaseId, ...fields }) {
  return mutate(`/purchases/${purchaseId}/payments`, { method: 'POST', body: fields }, 'payment');
}
export function deleteSupplierPayment(id) {
  return mutate(`/purchases/payments/${id}`, { method: 'DELETE' });
}

export function addInventoryItem(fields) {
  return mutate('/stock', { method: 'POST', body: fields }, 'item');
}
export function updateInventoryItem(id, fields) {
  return mutate(`/stock/${id}`, { method: 'PUT', body: fields }, 'item');
}
export function deleteInventoryItem(id) {
  return mutate(`/stock/${id}`, { method: 'DELETE' });
}
export function adjustStock({ itemId, ...fields }) {
  return mutate(`/stock/${itemId}/adjustments`, { method: 'POST', body: fields }, 'adjustment');
}
export function deleteStockAdjustment(id) {
  return mutate(`/stock/adjustments/${id}`, { method: 'DELETE' });
}

export function updateSettings(fields) {
  return mutate('/settings', { method: 'PUT', body: fields }, 'settings');
}
export function clearAllData() {
  return mutate('/settings/clear-data', { method: 'POST' });
}
export function loadSampleData() {
  return mutate('/settings/load-sample', { method: 'POST' });
}

// ---------------------------------------------------------------------------
// Derived figures — the single source of truth for every number shown.
// All accept an optional period range ({ from, to } from utils.periodRange);
// no range = all time.
// ---------------------------------------------------------------------------

export function customerBalance(customerId, fromState = state) {
  const entries = fromState.creditEntries.filter((e) => e.customerId === customerId);
  const credit = sumBy(entries.filter((e) => e.type === 'credit'), (e) => e.amount);
  const paid = sumBy(entries.filter((e) => e.type === 'payment'), (e) => e.amount);
  return round2(Math.max(0, credit - paid));
}

/** Outstanding credit = credit given − credit collected (all time). */
export function totalOutstandingCredit(fromState = state) {
  return sumBy(fromState.customers, (c) => customerBalance(c.id, fromState));
}

/** Amount already paid against one purchase (at purchase + later payments). */
export function purchasePaidTotal(purchaseId, fromState = state) {
  const purchase = fromState.purchases.find((p) => p.id === purchaseId);
  if (!purchase) return 0;
  const later = sumBy(
    fromState.supplierPayments.filter((p) => p.purchaseId === purchaseId),
    (p) => p.amount,
  );
  return round2((Number(purchase.paidAmount) || 0) + later);
}

/** Still to pay on one purchase. Never negative. */
export function purchaseRemaining(purchaseId, fromState = state) {
  const purchase = fromState.purchases.find((p) => p.id === purchaseId);
  if (!purchase) return 0;
  return round2(Math.max(0, purchase.amount - purchasePaidTotal(purchaseId, fromState)));
}

export function purchaseStatus(purchaseId, fromState = state) {
  const remaining = purchaseRemaining(purchaseId, fromState);
  if (remaining === 0) return 'Paid';
  return purchasePaidTotal(purchaseId, fromState) > 0 ? 'Partially paid' : 'Unpaid';
}

/** What the cafeteria still owes one supplier. Never negative. */
export function supplierBalance(supplierId, fromState = state) {
  return sumBy(
    fromState.purchases.filter((p) => p.supplierId === supplierId),
    (p) => purchaseRemaining(p.id, fromState),
  );
}

/** Supplier payable = total purchases − total paid to suppliers (all time). */
export function totalSupplierPayable(fromState = state) {
  return sumBy(fromState.suppliers, (s) => supplierBalance(s.id, fromState));
}

/** Money paid out to suppliers within a period (at purchase + later). */
export function supplierPaymentsInPeriod(fromState, range) {
  const atPurchase = sumBy(
    filterByPeriod(fromState.purchases, range),
    (p) => p.paidAmount,
  );
  const later = sumBy(filterByPeriod(fromState.supplierPayments, range), (p) => p.amount);
  return round2(atPurchase + later);
}

/**
 * Cash in Hand (all time) and Net Cash Flow (one period) share one formula:
 *   (Sales + Credit collected) − (Expenses + Payments to suppliers)
 */
export function netCashFlow(fromState = state, range = null) {
  const moneyIn = round2(
    sumBy(filterByPeriod(fromState.sales, range), (s) => s.amount) +
      sumBy(
        filterByPeriod(
          fromState.creditEntries.filter((e) => e.type === 'payment'),
          range,
        ),
        (e) => e.amount,
      ),
  );
  const moneyOut = round2(
    sumBy(filterByPeriod(fromState.expenses, range), (e) => e.amount) +
      supplierPaymentsInPeriod(fromState, range),
  );
  return round2(moneyIn - moneyOut);
}

export function cashInHand(fromState = state) {
  return netCashFlow(fromState, null);
}

/** Full report summary for a period — used by Dashboard and Reports. */
export function reportSummary(fromState = state, range = null) {
  const sales = filterByPeriod(fromState.sales, range);
  const expenses = filterByPeriod(fromState.expenses, range);
  const purchases = filterByPeriod(fromState.purchases, range);
  const creditGiven = filterByPeriod(
    fromState.creditEntries.filter((e) => e.type === 'credit'),
    range,
  );
  const creditCollected = filterByPeriod(
    fromState.creditEntries.filter((e) => e.type === 'payment'),
    range,
  );
  const paidToSuppliers = supplierPaymentsInPeriod(fromState, range);

  const totalSales = sumBy(sales, (s) => s.amount);
  const totalExpenses = sumBy(expenses, (e) => e.amount);
  const totalPurchases = sumBy(purchases, (p) => p.amount);
  const totalCreditGiven = sumBy(creditGiven, (e) => e.amount);
  const totalCreditCollected = sumBy(creditCollected, (e) => e.amount);

  return {
    totalSales,
    totalExpenses,
    totalPurchases,
    totalCreditGiven,
    totalCreditCollected,
    paidToSuppliers,
    outstandingCredit: totalOutstandingCredit(fromState),
    supplierPayable: totalSupplierPayable(fromState),
    // Net Cash Flow for the period (see formula at top of file).
    netCashFlow: round2(
      totalSales + totalCreditCollected - totalExpenses - paidToSuppliers,
    ),
    cashInHand: cashInHand(fromState),
  };
}

/** Money in / out grouped by payment method, for a period. */
export function paymentMethodTotals(fromState = state, range = null) {
  return PAYMENT_METHODS.map((method) => {
    const moneyIn = round2(
      sumBy(
        filterByPeriod(fromState.sales, range).filter((s) => s.paymentMethod === method),
        (s) => s.amount,
      ) +
        sumBy(
          filterByPeriod(
            fromState.creditEntries.filter((e) => e.type === 'payment'),
            range,
          ).filter((e) => e.paymentMethod === method),
          (e) => e.amount,
        ),
    );
    const moneyOut = round2(
      sumBy(
        filterByPeriod(fromState.expenses, range).filter((e) => e.paymentMethod === method),
        (e) => e.amount,
      ) +
        sumBy(
          filterByPeriod(fromState.purchases, range).filter(
            (p) => p.paymentMethod === method,
          ),
          (p) => p.paidAmount,
        ) +
        sumBy(
          filterByPeriod(fromState.supplierPayments, range).filter(
            (p) => p.paymentMethod === method,
          ),
          (p) => p.amount,
        ),
    );
    return { method, moneyIn, moneyOut, net: round2(moneyIn - moneyOut) };
  });
}

export function lowStockItems(fromState = state) {
  return fromState.inventoryItems.filter(
    (item) => Number(item.quantity) <= Number(item.lowStockThreshold),
  );
}

/**
 * The Ledger: every transaction in date order with its cash effect and
 * running balance. Credit given and the unpaid part of a purchase are
 * shown for completeness with a cash effect of 0 / −paidAmount, because
 * no (or only part) money moved. The final running balance always
 * equals Cash in Hand.
 */
export function ledgerRows(fromState = state) {
  const customerName = (id) =>
    fromState.customers.find((c) => c.id === id)?.name || 'Former customer';
  const supplierName = (id) =>
    fromState.suppliers.find((s) => s.id === id)?.name || 'Former supplier';

  const entries = [
    ...fromState.sales.map((s) => ({
      id: `sale-${s.id}`,
      type: 'sale',
      date: s.date,
      createdAt: s.createdAt,
      title: 'Daily sales',
      note: s.note,
      paymentMethod: s.paymentMethod,
      amount: s.amount,
      cashEffect: s.amount,
    })),
    ...fromState.creditEntries.map((e) => ({
      id: `credit-${e.id}`,
      type: e.type === 'credit' ? 'credit' : 'payment',
      date: e.date,
      createdAt: e.createdAt,
      title:
        e.type === 'credit'
          ? `Credit — ${customerName(e.customerId)}`
          : `Payment — ${customerName(e.customerId)}`,
      note: e.note,
      paymentMethod: e.type === 'payment' ? e.paymentMethod : null,
      amount: e.amount,
      cashEffect: e.type === 'payment' ? e.amount : 0,
    })),
    ...fromState.expenses.map((e) => ({
      id: `expense-${e.id}`,
      type: 'expense',
      date: e.date,
      createdAt: e.createdAt,
      title: e.category,
      note: e.note,
      paymentMethod: e.paymentMethod,
      amount: e.amount,
      cashEffect: -e.amount,
    })),
    ...fromState.purchases.map((p) => ({
      id: `purchase-${p.id}`,
      type: 'purchase',
      date: p.date,
      createdAt: p.createdAt,
      title: `Purchase — ${supplierName(p.supplierId)}`,
      note: [p.item, p.note].filter(Boolean).join(' · '),
      paymentMethod: p.paymentMethod,
      amount: p.amount,
      // Only the part actually paid leaves the cash; the rest is payable.
      cashEffect: -(Number(p.paidAmount) || 0),
    })),
    ...fromState.supplierPayments.map((p) => ({
      id: `supplier-payment-${p.id}`,
      type: 'supplierPayment',
      date: p.date,
      createdAt: p.createdAt,
      title: `Supplier payment — ${supplierName(p.supplierId)}`,
      note: p.note,
      paymentMethod: p.paymentMethod,
      amount: p.amount,
      cashEffect: -p.amount,
    })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));

  let running = 0;
  return entries.map((entry) => {
    running = round2(running + entry.cashEffect);
    return { ...entry, balanceAfter: running };
  });
}

// Re-exported so pages can test a date against a period via the store too.
export { inPeriod };
