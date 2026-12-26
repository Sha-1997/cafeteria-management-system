// ---------------------------------------------------------------------------
// Data store
//
// PHASE 1 (now): everything is kept in the browser's localStorage so the
// client can be run and tested on its own, with no server.
//
// PHASE 2 (backend): when the Node.js + MySQL API is built, replace the
// internals of the functions in this file with API calls (fetch). The pages
// only ever call these store functions — they never touch localStorage
// directly — so the UI will not need to change when the backend arrives.
//
// Validation runs here as well as in the forms: invalid data is rejected
// with a clean, user-facing Error message and is never saved.
//
// ACCOUNTING MODEL (one consistent set of definitions everywhere —
// dashboard, ledger and reports all use the functions below, so every
// figure reconciles with every other figure):
//
//   Sales              Money earned from selling, as recorded in Sales
//                      entries. Credit given to a customer is NOT counted
//                      as a sale (that would double-count); it is tracked
//                      separately as money owed to the cafeteria.
//   Credit given       Amount added to what a customer owes. No money
//                      moves yet, so it does not change cash.
//   Credit collected   Payments received from credit customers. Money in.
//   Outstanding credit Total credit given − total credit collected
//                      (all time). What customers still owe.
//   Expenses           Day-to-day costs paid out (vegetables, milk,
//                      wages, rent, ...). Money out.
//   Purchases          Goods bought from suppliers. The purchase amount
//                      is the full value bought; the part not yet paid
//                      is money the cafeteria owes the supplier.
//   Supplier payable   Total purchases − total paid to suppliers
//                      (all time). What the cafeteria still owes.
//   Cash in Hand       All money in − all money out, all time:
//                      (Sales + Credit collected)
//                      − (Expenses + Payments to suppliers)
//                      "Payments to suppliers" = amount paid at purchase
//                      time + later supplier payments.
//   Net Cash Flow      Same formula as Cash in Hand, but for one period
//                      only (today / week / month / year / custom).
//
// The Ledger lists every transaction with its cash effect; its final
// running balance always equals Cash in Hand, and the Reports totals
// for "All Time" always tie out with the Ledger.
// ---------------------------------------------------------------------------

import {
  CURRENCIES,
  PAYMENT_METHODS,
  cleanName,
  daysAgoISO,
  filterByPeriod,
  inPeriod,
  parseAmount,
  parseQuantity,
  round2,
  round3,
  sumBy,
  todayISO,
  validateAmount,
  validateAmountAllowZero,
  validateCafeteriaName,
  validateCategory,
  validateDate,
  validateItemName,
  validateName,
  validateNote,
  validatePaymentMethod,
  validatePhone,
  validateQuantity,
  validateStockReason,
  validateStockUnit,
} from './utils.js';

const STORAGE_KEY = 'cafeteria-management-v1'; // key unchanged since v1
export const SCHEMA_VERSION = 2;

function emptyState() {
  return {
    schemaVersion: SCHEMA_VERSION,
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
  };
}

function newId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function nowStamp() {
  return new Date().toISOString();
}

// ---------------------------------------------------------------------------
// Sample data — seeded once on first run so the app can be explored.
// Spread over the last ~5 weeks so week/month/year reports look real.
// Removable any time from Settings -> Clear All Data.
// ---------------------------------------------------------------------------

function sampleState() {
  const stamp = nowStamp();
  const rec = (fields) => ({ id: newId(), createdAt: stamp, updatedAt: stamp, ...fields });
  const methods = PAYMENT_METHODS;

  const customers = [
    rec({ name: 'Rashid', phone: '+971 50 123 4567' }),
    rec({ name: 'Suresh Kumar', phone: '+971 55 987 6543' }),
    rec({ name: 'Mohammed Ali', phone: '' }),
    rec({ name: 'Faisal', phone: '+971 52 555 0199' }),
  ];

  const suppliers = [
    rec({ name: 'Al Noor Trading', phone: '+971 4 555 0132' }),
    rec({ name: 'Fresh Mart Wholesale', phone: '+971 50 555 0177' }),
  ];

  // Daily sales for the last 35 days (deterministic amounts, weekends higher).
  const sales = [];
  for (let ago = 34; ago >= 0; ago -= 1) {
    const date = daysAgoISO(ago);
    const day = new Date(`${date}T00:00:00`).getDay();
    const base = 950 + ((ago * 137) % 420);
    const amount = round2(day === 5 || day === 6 ? base * 1.25 : base);
    sales.push(
      rec({
        date,
        amount: ago === 0 ? 860 : amount,
        paymentMethod: methods[ago % methods.length],
        note: ago === 0 ? 'Morning + lunch so far' : '',
      }),
    );
  }

  const expenses = [];
  const expensePlan = [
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
  expensePlan.forEach(([ago, category, amount, note], i) => {
    expenses.push(
      rec({
        date: daysAgoISO(ago),
        amount,
        category,
        paymentMethod: category === 'Wages' || category === 'Rent' ? 'Bank Transfer' : methods[i % 2],
        note,
      }),
    );
  });

  const purchases = [
    rec({
      supplierId: suppliers[0].id, item: 'Rice, oil, flour — monthly stock',
      date: daysAgoISO(20), amount: 3850, paidAmount: 2000,
      paymentMethod: 'Bank Transfer', note: 'Invoice 1042',
    }),
    rec({
      supplierId: suppliers[1].id, item: 'Chicken and frozen items',
      date: daysAgoISO(6), amount: 1240, paidAmount: 1240,
      paymentMethod: 'Cash', note: '',
    }),
    rec({
      supplierId: suppliers[1].id, item: 'Vegetables — bulk order',
      date: daysAgoISO(2), amount: 680, paidAmount: 300,
      paymentMethod: 'Cash', note: 'Balance to pay this week',
    }),
    rec({
      supplierId: suppliers[0].id, item: 'Tea, sugar, disposable cups',
      date: daysAgoISO(1), amount: 460, paidAmount: 0,
      paymentMethod: 'Cash', note: 'Pay on delivery next order',
    }),
  ];

  const supplierPayments = [
    rec({
      supplierId: suppliers[0].id, purchaseId: purchases[0].id,
      date: daysAgoISO(9), amount: 1000, paymentMethod: 'Bank Transfer',
      note: 'Part payment — Invoice 1042',
    }),
  ];

  const inventoryItems = [
    rec({ name: 'Rice', unit: 'kg', quantity: 85, lowStockThreshold: 25 }),
    rec({ name: 'Cooking Oil', unit: 'L', quantity: 18, lowStockThreshold: 20 }),
    rec({ name: 'Chicken', unit: 'kg', quantity: 32, lowStockThreshold: 15 }),
    rec({ name: 'Milk', unit: 'L', quantity: 9, lowStockThreshold: 12 }),
    rec({ name: 'Tea Powder', unit: 'kg', quantity: 6.5, lowStockThreshold: 3 }),
    rec({ name: 'Sugar', unit: 'kg', quantity: 24, lowStockThreshold: 10 }),
    rec({ name: 'Disposable Cups', unit: 'packets', quantity: 14, lowStockThreshold: 10 }),
    rec({ name: 'Eggs', unit: 'dozen', quantity: 11, lowStockThreshold: 8 }),
  ];

  const stockAdjustments = [
    rec({ itemId: inventoryItems[0].id, date: daysAgoISO(20), change: 100, reason: 'Purchase received', note: 'Monthly stock' }),
    rec({ itemId: inventoryItems[0].id, date: daysAgoISO(1), change: -15, reason: 'Used in kitchen', note: '' }),
    rec({ itemId: inventoryItems[3].id, date: daysAgoISO(1), change: -6, reason: 'Used in kitchen', note: '' }),
  ];

  return {
    schemaVersion: SCHEMA_VERSION,
    settings: { cafeteriaName: 'My Cafeteria', currency: 'AED' },
    sales,
    customers,
    creditEntries: [
      rec({ customerId: customers[0].id, type: 'credit', amount: 120, date: daysAgoISO(12), paymentMethod: null, note: 'Tea + snacks' }),
      rec({ customerId: customers[0].id, type: 'payment', amount: 120, date: daysAgoISO(10), paymentMethod: 'Cash', note: '' }),
      rec({ customerId: customers[0].id, type: 'credit', amount: 85, date: daysAgoISO(1), paymentMethod: null, note: 'Lunch' }),
      rec({ customerId: customers[1].id, type: 'credit', amount: 240, date: daysAgoISO(3), paymentMethod: null, note: 'Meals for the week' }),
      rec({ customerId: customers[1].id, type: 'payment', amount: 100, date: todayISO(), paymentMethod: 'UPI / Online', note: '' }),
      rec({ customerId: customers[2].id, type: 'credit', amount: 60, date: todayISO(), paymentMethod: null, note: 'Breakfast' }),
      rec({ customerId: customers[3].id, type: 'credit', amount: 310, date: daysAgoISO(8), paymentMethod: null, note: 'Team lunch' }),
      rec({ customerId: customers[3].id, type: 'payment', amount: 310, date: daysAgoISO(5), paymentMethod: 'Card', note: '' }),
    ],
    expenses,
    suppliers,
    purchases,
    supplierPayments,
    inventoryItems,
    stockAdjustments,
  };
}

// ---------------------------------------------------------------------------
// Loading + migration
//
// v1 shape: { settings, sales, customers, creditEntries, expenses }
//           (no schemaVersion, no paymentMethod, no suppliers/inventory)
// v2 adds:  schemaVersion, paymentMethod on money records, suppliers,
//           purchases, supplierPayments, inventoryItems, stockAdjustments.
//
// Migration never drops v1 records: existing sales/expenses/payments are
// assumed to have been Cash (the only option in v1) and the new modules
// simply start empty.
// ---------------------------------------------------------------------------

export function migrateState(parsed) {
  if (!parsed || typeof parsed !== 'object') return null;
  if (!parsed.settings || typeof parsed.settings !== 'object') return null;
  const arrays = ['sales', 'customers', 'creditEntries', 'expenses'];
  if (!arrays.every((key) => Array.isArray(parsed[key]))) return null;

  const withMethod = (record) => ({
    ...record,
    paymentMethod: PAYMENT_METHODS.includes(record.paymentMethod)
      ? record.paymentMethod
      : 'Cash',
  });

  return {
    schemaVersion: SCHEMA_VERSION,
    settings: {
      cafeteriaName: parsed.settings.cafeteriaName || 'My Cafeteria',
      currency: CURRENCIES.includes(parsed.settings.currency)
        ? parsed.settings.currency
        : 'AED',
    },
    sales: parsed.sales.map(withMethod),
    customers: parsed.customers,
    creditEntries: parsed.creditEntries.map((entry) =>
      entry.type === 'payment'
        ? withMethod(entry)
        : { ...entry, paymentMethod: entry.paymentMethod ?? null },
    ),
    expenses: parsed.expenses.map(withMethod),
    suppliers: Array.isArray(parsed.suppliers) ? parsed.suppliers : [],
    purchases: Array.isArray(parsed.purchases) ? parsed.purchases.map(withMethod) : [],
    supplierPayments: Array.isArray(parsed.supplierPayments)
      ? parsed.supplierPayments.map(withMethod)
      : [],
    inventoryItems: Array.isArray(parsed.inventoryItems) ? parsed.inventoryItems : [],
    stockAdjustments: Array.isArray(parsed.stockAdjustments) ? parsed.stockAdjustments : [],
  };
}

function loadInitialState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) {
      // First run only: seed sample data so the app can be explored.
      // It can be removed any time from Settings -> Clear all data.
      const seeded = sampleState();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
      return seeded;
    }
    const migrated = migrateState(JSON.parse(raw));
    if (migrated) {
      // Persist the migrated shape so the upgrade happens exactly once.
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
      } catch {
        // Storage full/blocked: still run with the migrated data in memory.
      }
      return migrated;
    }
  } catch {
    // Corrupted/unavailable storage: fall through to a clean empty state.
  }
  return emptyState();
}

let state = loadInitialState();
const listeners = new Set();

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    throw new Error('Could not save. Your browser storage may be full or blocked.');
  }
}

function commit(nextState) {
  const previous = state;
  state = nextState;
  try {
    persist();
  } catch (err) {
    state = previous;
    throw err;
  }
  listeners.forEach((listener) => listener(state));
}

export function getState() {
  return state;
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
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

// ---------------------------------------------------------------------------
// Validation guards (throw clean, user-facing errors)
// ---------------------------------------------------------------------------

function guard(error) {
  if (error) throw new Error(error);
}

function guardMoneyEntry({ date, amount, note, paymentMethod }) {
  guard(validateDate(date));
  guard(validateAmount(amount));
  guard(validateNote(note));
  guard(validatePaymentMethod(paymentMethod));
}

function findOrThrow(list, id, label) {
  const record = list.find((r) => r.id === id);
  if (!record) throw new Error(`That ${label} no longer exists.`);
  return record;
}

function guardUniqueName(list, name, excludeId, label) {
  const duplicate = list.some(
    (r) => r.id !== excludeId && r.name.toLowerCase() === name.toLowerCase(),
  );
  if (duplicate) throw new Error(`A ${label} with this name already exists.`);
}

// --- Sales -----------------------------------------------------------------

export function addSale({ date, amount, paymentMethod = 'Cash', note }) {
  guardMoneyEntry({ date, amount, note, paymentMethod });
  const stamp = nowStamp();
  const record = {
    id: newId(),
    date,
    amount: parseAmount(amount),
    paymentMethod,
    note: String(note ?? '').trim(),
    createdAt: stamp,
    updatedAt: stamp,
  };
  commit({ ...state, sales: [...state.sales, record] });
  return record;
}

export function updateSale(id, { date, amount, paymentMethod = 'Cash', note }) {
  guardMoneyEntry({ date, amount, note, paymentMethod });
  findOrThrow(state.sales, id, 'sales entry');
  commit({
    ...state,
    sales: state.sales.map((s) =>
      s.id === id
        ? {
            ...s, date, amount: parseAmount(amount), paymentMethod,
            note: String(note ?? '').trim(), updatedAt: nowStamp(),
          }
        : s,
    ),
  });
}

export function deleteSale(id) {
  commit({ ...state, sales: state.sales.filter((s) => s.id !== id) });
}

// --- Expenses --------------------------------------------------------------

export function addExpense({ date, amount, category, paymentMethod = 'Cash', note }) {
  guardMoneyEntry({ date, amount, note, paymentMethod });
  guard(validateCategory(category));
  const stamp = nowStamp();
  const record = {
    id: newId(),
    date,
    amount: parseAmount(amount),
    category,
    paymentMethod,
    note: String(note ?? '').trim(),
    createdAt: stamp,
    updatedAt: stamp,
  };
  commit({ ...state, expenses: [...state.expenses, record] });
  return record;
}

export function updateExpense(id, { date, amount, category, paymentMethod = 'Cash', note }) {
  guardMoneyEntry({ date, amount, note, paymentMethod });
  guard(validateCategory(category));
  findOrThrow(state.expenses, id, 'expense');
  commit({
    ...state,
    expenses: state.expenses.map((e) =>
      e.id === id
        ? {
            ...e, date, amount: parseAmount(amount), category, paymentMethod,
            note: String(note ?? '').trim(), updatedAt: nowStamp(),
          }
        : e,
    ),
  });
}

export function deleteExpense(id) {
  commit({ ...state, expenses: state.expenses.filter((e) => e.id !== id) });
}

// --- Credit customers ------------------------------------------------------

export function addCustomer({ name, phone }) {
  guard(validateName(name, 'Customer name'));
  guard(validatePhone(phone));
  const clean = cleanName(name);
  guardUniqueName(state.customers, clean, null, 'customer');
  const stamp = nowStamp();
  const record = {
    id: newId(),
    name: clean,
    phone: String(phone ?? '').trim(),
    createdAt: stamp,
    updatedAt: stamp,
  };
  commit({ ...state, customers: [...state.customers, record] });
  return record;
}

export function updateCustomer(id, { name, phone }) {
  guard(validateName(name, 'Customer name'));
  guard(validatePhone(phone));
  findOrThrow(state.customers, id, 'customer');
  const clean = cleanName(name);
  guardUniqueName(state.customers, clean, id, 'customer');
  commit({
    ...state,
    customers: state.customers.map((c) =>
      c.id === id
        ? { ...c, name: clean, phone: String(phone ?? '').trim(), updatedAt: nowStamp() }
        : c,
    ),
  });
}

/** Deleting a customer also deletes their credit/payment history. */
export function deleteCustomer(id) {
  commit({
    ...state,
    customers: state.customers.filter((c) => c.id !== id),
    creditEntries: state.creditEntries.filter((e) => e.customerId !== id),
  });
}

/**
 * Record credit given to a customer, or a payment received from them.
 * A payment can never exceed the customer's current balance, so a
 * balance can never go negative.
 */
export function addCreditEntry({ customerId, type, amount, date, paymentMethod = 'Cash', note }) {
  if (type !== 'credit' && type !== 'payment') throw new Error('Invalid entry type.');
  findOrThrow(state.customers, customerId, 'customer');
  guard(validateDate(date));
  guard(validateAmount(amount));
  guard(validateNote(note));
  if (type === 'payment') guard(validatePaymentMethod(paymentMethod));
  const value = parseAmount(amount);
  if (type === 'payment') {
    const balance = customerBalance(customerId);
    if (value > balance) {
      throw new Error(
        balance === 0
          ? 'This customer has no outstanding balance to pay.'
          : `Payment cannot be more than the outstanding balance (${balance.toFixed(2)}).`,
      );
    }
  }
  const stamp = nowStamp();
  const record = {
    id: newId(),
    customerId,
    type,
    amount: value,
    date,
    paymentMethod: type === 'payment' ? paymentMethod : null,
    note: String(note ?? '').trim(),
    createdAt: stamp,
    updatedAt: stamp,
  };
  commit({ ...state, creditEntries: [...state.creditEntries, record] });
  return record;
}

export function deleteCreditEntry(id) {
  const entry = state.creditEntries.find((e) => e.id === id);
  if (!entry) return;
  if (entry.type === 'credit') {
    // Removing credit that has already been partly paid would push the
    // balance below zero — block it and explain why.
    const remaining = state.creditEntries.filter(
      (e) => e.id !== id && e.customerId === entry.customerId,
    );
    const credit = sumBy(remaining.filter((e) => e.type === 'credit'), (e) => e.amount);
    const paid = sumBy(remaining.filter((e) => e.type === 'payment'), (e) => e.amount);
    if (paid > credit) {
      throw new Error('This credit cannot be deleted because payments have already been received against it.');
    }
  }
  commit({ ...state, creditEntries: state.creditEntries.filter((e) => e.id !== id) });
}

// --- Suppliers & purchases -------------------------------------------------

export function addSupplier({ name, phone }) {
  guard(validateName(name, 'Supplier name'));
  guard(validatePhone(phone));
  const clean = cleanName(name);
  guardUniqueName(state.suppliers, clean, null, 'supplier');
  const stamp = nowStamp();
  const record = {
    id: newId(),
    name: clean,
    phone: String(phone ?? '').trim(),
    createdAt: stamp,
    updatedAt: stamp,
  };
  commit({ ...state, suppliers: [...state.suppliers, record] });
  return record;
}

export function updateSupplier(id, { name, phone }) {
  guard(validateName(name, 'Supplier name'));
  guard(validatePhone(phone));
  findOrThrow(state.suppliers, id, 'supplier');
  const clean = cleanName(name);
  guardUniqueName(state.suppliers, clean, id, 'supplier');
  commit({
    ...state,
    suppliers: state.suppliers.map((s) =>
      s.id === id
        ? { ...s, name: clean, phone: String(phone ?? '').trim(), updatedAt: nowStamp() }
        : s,
    ),
  });
}

/** Deleting a supplier also deletes their purchases and payments. */
export function deleteSupplier(id) {
  commit({
    ...state,
    suppliers: state.suppliers.filter((s) => s.id !== id),
    purchases: state.purchases.filter((p) => p.supplierId !== id),
    supplierPayments: state.supplierPayments.filter((p) => p.supplierId !== id),
  });
}

function guardPurchase({ supplierId, item, date, amount, paidAmount, paymentMethod, note }) {
  findOrThrow(state.suppliers, supplierId, 'supplier');
  guard(validateItemName(item, 'Item / description'));
  guard(validateDate(date));
  guard(validateAmount(amount));
  guard(validateAmountAllowZero(paidAmount, 'Amount paid now'));
  guard(validatePaymentMethod(paymentMethod));
  guard(validateNote(note));
  if (parseAmount(paidAmount) > parseAmount(amount)) {
    throw new Error('Amount paid now cannot be more than the purchase amount.');
  }
}

export function addPurchase(fields) {
  guardPurchase(fields);
  const stamp = nowStamp();
  const record = {
    id: newId(),
    supplierId: fields.supplierId,
    item: cleanName(fields.item),
    date: fields.date,
    amount: parseAmount(fields.amount),
    paidAmount: parseAmount(fields.paidAmount),
    paymentMethod: fields.paymentMethod,
    note: String(fields.note ?? '').trim(),
    createdAt: stamp,
    updatedAt: stamp,
  };
  commit({ ...state, purchases: [...state.purchases, record] });
  return record;
}

export function updatePurchase(id, fields) {
  guardPurchase(fields);
  findOrThrow(state.purchases, id, 'purchase');
  // Later supplier payments already made against this purchase must stay
  // covered: paid-now + later payments can never exceed the amount.
  const laterPaid = sumBy(
    state.supplierPayments.filter((p) => p.purchaseId === id),
    (p) => p.amount,
  );
  if (round2(parseAmount(fields.paidAmount) + laterPaid) > parseAmount(fields.amount)) {
    throw new Error(
      'This purchase already has payments recorded against it, so the amount cannot be less than what has been paid in total.',
    );
  }
  commit({
    ...state,
    purchases: state.purchases.map((p) =>
      p.id === id
        ? {
            ...p,
            supplierId: fields.supplierId,
            item: cleanName(fields.item),
            date: fields.date,
            amount: parseAmount(fields.amount),
            paidAmount: parseAmount(fields.paidAmount),
            paymentMethod: fields.paymentMethod,
            note: String(fields.note ?? '').trim(),
            updatedAt: nowStamp(),
          }
        : p,
    ),
  });
}

export function deletePurchase(id) {
  if (state.supplierPayments.some((p) => p.purchaseId === id)) {
    throw new Error(
      'This purchase has supplier payments recorded against it. Delete those payments first.',
    );
  }
  commit({ ...state, purchases: state.purchases.filter((p) => p.id !== id) });
}

/**
 * Pay a supplier against one specific purchase. The payment can never
 * exceed what is still payable on that purchase, so a supplier balance
 * can never go negative.
 */
export function addSupplierPayment({ purchaseId, date, amount, paymentMethod = 'Cash', note }) {
  const purchase = findOrThrow(state.purchases, purchaseId, 'purchase');
  guardMoneyEntry({ date, amount, note, paymentMethod });
  const value = parseAmount(amount);
  const remaining = purchaseRemaining(purchaseId);
  if (value > remaining) {
    throw new Error(
      remaining === 0
        ? 'This purchase is already fully paid.'
        : `Payment cannot be more than the amount still payable (${remaining.toFixed(2)}).`,
    );
  }
  const stamp = nowStamp();
  const record = {
    id: newId(),
    supplierId: purchase.supplierId,
    purchaseId,
    date,
    amount: value,
    paymentMethod,
    note: String(note ?? '').trim(),
    createdAt: stamp,
    updatedAt: stamp,
  };
  commit({ ...state, supplierPayments: [...state.supplierPayments, record] });
  return record;
}

export function deleteSupplierPayment(id) {
  commit({
    ...state,
    supplierPayments: state.supplierPayments.filter((p) => p.id !== id),
  });
}

// --- Inventory -------------------------------------------------------------

export function addInventoryItem({ name, unit, quantity, lowStockThreshold }) {
  guard(validateItemName(name, 'Item name'));
  guard(validateStockUnit(unit));
  guard(validateQuantity(quantity, { allowZero: true, label: 'Opening quantity' }));
  guard(validateQuantity(lowStockThreshold, { allowZero: true, label: 'Low-stock level' }));
  const clean = cleanName(name);
  guardUniqueName(state.inventoryItems, clean, null, 'stock item');
  const stamp = nowStamp();
  const record = {
    id: newId(),
    name: clean,
    unit,
    quantity: parseQuantity(quantity),
    lowStockThreshold: parseQuantity(lowStockThreshold),
    createdAt: stamp,
    updatedAt: stamp,
  };
  commit({ ...state, inventoryItems: [...state.inventoryItems, record] });
  return record;
}

/** Name/unit/low-stock level only — quantity changes go through
 *  adjustStock so every change has a date and a reason. */
export function updateInventoryItem(id, { name, unit, lowStockThreshold }) {
  guard(validateItemName(name, 'Item name'));
  guard(validateStockUnit(unit));
  guard(validateQuantity(lowStockThreshold, { allowZero: true, label: 'Low-stock level' }));
  findOrThrow(state.inventoryItems, id, 'stock item');
  const clean = cleanName(name);
  guardUniqueName(state.inventoryItems, clean, id, 'stock item');
  commit({
    ...state,
    inventoryItems: state.inventoryItems.map((item) =>
      item.id === id
        ? {
            ...item, name: clean, unit,
            lowStockThreshold: parseQuantity(lowStockThreshold),
            updatedAt: nowStamp(),
          }
        : item,
    ),
  });
}

/** Deleting a stock item also deletes its adjustment history. */
export function deleteInventoryItem(id) {
  commit({
    ...state,
    inventoryItems: state.inventoryItems.filter((i) => i.id !== id),
    stockAdjustments: state.stockAdjustments.filter((a) => a.itemId !== id),
  });
}

/**
 * Add stock (+) or remove stock (−) with a reason. Stock can never go
 * below zero.
 */
export function adjustStock({ itemId, direction, quantity, date, reason, note }) {
  const item = findOrThrow(state.inventoryItems, itemId, 'stock item');
  if (direction !== 'in' && direction !== 'out') throw new Error('Invalid stock direction.');
  guard(validateQuantity(quantity));
  guard(validateDate(date));
  guard(validateStockReason(reason));
  guard(validateNote(note));
  const qty = parseQuantity(quantity);
  const change = direction === 'in' ? qty : -qty;
  const nextQuantity = round3(Number(item.quantity) + change);
  if (nextQuantity < 0) {
    throw new Error(
      `Only ${item.quantity} ${item.unit} of ${item.name} in stock — cannot remove ${qty} ${item.unit}.`,
    );
  }
  const stamp = nowStamp();
  const record = {
    id: newId(),
    itemId,
    date,
    change,
    reason,
    note: String(note ?? '').trim(),
    createdAt: stamp,
    updatedAt: stamp,
  };
  commit({
    ...state,
    inventoryItems: state.inventoryItems.map((i) =>
      i.id === itemId ? { ...i, quantity: nextQuantity, updatedAt: stamp } : i,
    ),
    stockAdjustments: [...state.stockAdjustments, record],
  });
  return record;
}

/** Undo one stock adjustment (reverses its effect on quantity). */
export function deleteStockAdjustment(id) {
  const adjustment = state.stockAdjustments.find((a) => a.id === id);
  if (!adjustment) return;
  const item = state.inventoryItems.find((i) => i.id === adjustment.itemId);
  if (item) {
    const nextQuantity = round3(Number(item.quantity) - Number(adjustment.change));
    if (nextQuantity < 0) {
      throw new Error('This adjustment cannot be removed because the stock has already been used.');
    }
    commit({
      ...state,
      inventoryItems: state.inventoryItems.map((i) =>
        i.id === item.id ? { ...i, quantity: nextQuantity, updatedAt: nowStamp() } : i,
      ),
      stockAdjustments: state.stockAdjustments.filter((a) => a.id !== id),
    });
    return;
  }
  commit({ ...state, stockAdjustments: state.stockAdjustments.filter((a) => a.id !== id) });
}

// --- Settings --------------------------------------------------------------

export function updateSettings({ cafeteriaName, currency }) {
  guard(validateCafeteriaName(cafeteriaName));
  if (!CURRENCIES.includes(currency)) throw new Error('Please select a valid currency.');
  commit({
    ...state,
    settings: { cafeteriaName: cleanName(cafeteriaName), currency },
  });
}

/** Remove every record but keep the settings. Sample data is NOT re-seeded. */
export function clearAllData() {
  commit({ ...emptyState(), settings: state.settings });
}

/** Replace everything with fresh sample data (used from Settings). */
export function loadSampleData() {
  const sample = sampleState();
  commit({ ...sample, settings: state.settings });
}

// Re-exported so pages can test a date against a period via the store too.
export { inPeriod };
