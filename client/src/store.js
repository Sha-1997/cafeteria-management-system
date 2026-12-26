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
// ---------------------------------------------------------------------------

import {
  CURRENCIES,
  cleanName,
  daysAgoISO,
  parseAmount,
  round2,
  sumBy,
  todayISO,
  validateAmount,
  validateCafeteriaName,
  validateCategory,
  validateDate,
  validateName,
  validateNote,
  validatePhone,
} from './utils.js';

const STORAGE_KEY = 'cafeteria-management-v1';

function emptyState() {
  return {
    settings: { cafeteriaName: 'My Cafeteria', currency: 'AED' },
    sales: [],
    customers: [],
    creditEntries: [],
    expenses: [],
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

function sampleState() {
  const stamp = nowStamp();
  const rec = (fields) => ({ id: newId(), createdAt: stamp, updatedAt: stamp, ...fields });

  const customers = [
    rec({ name: 'Rashid', phone: '+971 50 123 4567' }),
    rec({ name: 'Suresh Kumar', phone: '+971 55 987 6543' }),
    rec({ name: 'Mohammed Ali', phone: '' }),
  ];

  return {
    settings: { cafeteriaName: 'My Cafeteria', currency: 'AED' },
    sales: [
      rec({ date: daysAgoISO(6), amount: 1240, note: 'Full day sales' }),
      rec({ date: daysAgoISO(5), amount: 1385.5, note: '' }),
      rec({ date: daysAgoISO(4), amount: 1090, note: 'Slow afternoon' }),
      rec({ date: daysAgoISO(3), amount: 1520, note: '' }),
      rec({ date: daysAgoISO(2), amount: 1610.75, note: 'Weekend rush' }),
      rec({ date: daysAgoISO(1), amount: 1435, note: '' }),
      rec({ date: todayISO(), amount: 860, note: 'Morning + lunch so far' }),
    ],
    customers,
    creditEntries: [
      rec({ customerId: customers[0].id, type: 'credit', amount: 120, date: daysAgoISO(4), note: 'Tea + snacks' }),
      rec({ customerId: customers[0].id, type: 'credit', amount: 85, date: daysAgoISO(1), note: 'Lunch' }),
      rec({ customerId: customers[0].id, type: 'payment', amount: 100, date: todayISO(), note: 'Cash' }),
      rec({ customerId: customers[1].id, type: 'credit', amount: 240, date: daysAgoISO(3), note: 'Meals for the week' }),
      rec({ customerId: customers[2].id, type: 'credit', amount: 60, date: todayISO(), note: 'Breakfast' }),
    ],
    expenses: [
      rec({ date: daysAgoISO(6), amount: 320, category: 'Vegetables', note: 'Weekly market' }),
      rec({ date: daysAgoISO(5), amount: 95, category: 'Milk', note: '' }),
      rec({ date: daysAgoISO(4), amount: 180, category: 'Gas', note: 'Cylinder refill' }),
      rec({ date: daysAgoISO(3), amount: 150, category: 'Transport', note: 'Delivery' }),
      rec({ date: daysAgoISO(2), amount: 110, category: 'Vegetables', note: '' }),
      rec({ date: daysAgoISO(1), amount: 90, category: 'Milk', note: '' }),
      rec({ date: todayISO(), amount: 75, category: 'Vegetables', note: 'Morning market' }),
      rec({ date: todayISO(), amount: 45, category: 'Other', note: 'Cleaning items' }),
    ],
  };
}

function isValidState(value) {
  return (
    value !== null &&
    typeof value === 'object' &&
    value.settings !== null &&
    typeof value.settings === 'object' &&
    Array.isArray(value.sales) &&
    Array.isArray(value.customers) &&
    Array.isArray(value.creditEntries) &&
    Array.isArray(value.expenses)
  );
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
    const parsed = JSON.parse(raw);
    if (isValidState(parsed)) return parsed;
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

// --- Derived figures -------------------------------------------------------

export function customerBalance(customerId, fromState = state) {
  const entries = fromState.creditEntries.filter((e) => e.customerId === customerId);
  const credit = sumBy(entries.filter((e) => e.type === 'credit'), (e) => e.amount);
  const paid = sumBy(entries.filter((e) => e.type === 'payment'), (e) => e.amount);
  return round2(Math.max(0, credit - paid));
}

/** Cash actually in hand: sales + credit payments received - expenses. */
export function cashInHand(fromState = state) {
  const sales = sumBy(fromState.sales, (s) => s.amount);
  const payments = sumBy(
    fromState.creditEntries.filter((e) => e.type === 'payment'),
    (e) => e.amount,
  );
  const expenses = sumBy(fromState.expenses, (e) => e.amount);
  return round2(sales + payments - expenses);
}

// --- Validation guards (throw clean, user-facing errors) -------------------

function guard(error) {
  if (error) throw new Error(error);
}

function guardSaleOrExpense({ date, amount, note }) {
  guard(validateDate(date));
  guard(validateAmount(amount));
  guard(validateNote(note));
}

// --- Sales -----------------------------------------------------------------

export function addSale({ date, amount, note }) {
  guardSaleOrExpense({ date, amount, note });
  const stamp = nowStamp();
  const record = {
    id: newId(),
    date,
    amount: parseAmount(amount),
    note: String(note ?? '').trim(),
    createdAt: stamp,
    updatedAt: stamp,
  };
  commit({ ...state, sales: [...state.sales, record] });
  return record;
}

export function updateSale(id, { date, amount, note }) {
  guardSaleOrExpense({ date, amount, note });
  if (!state.sales.some((s) => s.id === id)) throw new Error('That sales entry no longer exists.');
  commit({
    ...state,
    sales: state.sales.map((s) =>
      s.id === id
        ? { ...s, date, amount: parseAmount(amount), note: String(note ?? '').trim(), updatedAt: nowStamp() }
        : s,
    ),
  });
}

export function deleteSale(id) {
  commit({ ...state, sales: state.sales.filter((s) => s.id !== id) });
}

// --- Expenses --------------------------------------------------------------

export function addExpense({ date, amount, category, note }) {
  guardSaleOrExpense({ date, amount, note });
  guard(validateCategory(category));
  const stamp = nowStamp();
  const record = {
    id: newId(),
    date,
    amount: parseAmount(amount),
    category,
    note: String(note ?? '').trim(),
    createdAt: stamp,
    updatedAt: stamp,
  };
  commit({ ...state, expenses: [...state.expenses, record] });
  return record;
}

export function updateExpense(id, { date, amount, category, note }) {
  guardSaleOrExpense({ date, amount, note });
  guard(validateCategory(category));
  if (!state.expenses.some((e) => e.id === id)) throw new Error('That expense no longer exists.');
  commit({
    ...state,
    expenses: state.expenses.map((e) =>
      e.id === id
        ? { ...e, date, amount: parseAmount(amount), category, note: String(note ?? '').trim(), updatedAt: nowStamp() }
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
  const duplicate = state.customers.some(
    (c) => c.name.toLowerCase() === clean.toLowerCase(),
  );
  if (duplicate) throw new Error('A customer with this name already exists.');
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
  if (!state.customers.some((c) => c.id === id)) throw new Error('That customer no longer exists.');
  const clean = cleanName(name);
  const duplicate = state.customers.some(
    (c) => c.id !== id && c.name.toLowerCase() === clean.toLowerCase(),
  );
  if (duplicate) throw new Error('A customer with this name already exists.');
  commit({
    ...state,
    customers: state.customers.map((c) =>
      c.id === id ? { ...c, name: clean, phone: String(phone ?? '').trim(), updatedAt: nowStamp() } : c,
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
export function addCreditEntry({ customerId, type, amount, date, note }) {
  if (type !== 'credit' && type !== 'payment') throw new Error('Invalid entry type.');
  if (!state.customers.some((c) => c.id === customerId)) throw new Error('That customer no longer exists.');
  guardSaleOrExpense({ date, amount, note });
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
    const remaining = {
      ...state,
      creditEntries: state.creditEntries.filter((e) => e.id !== id),
    };
    const entries = remaining.creditEntries.filter((e) => e.customerId === entry.customerId);
    const credit = sumBy(entries.filter((e) => e.type === 'credit'), (e) => e.amount);
    const paid = sumBy(entries.filter((e) => e.type === 'payment'), (e) => e.amount);
    if (paid > credit) {
      throw new Error('This credit cannot be deleted because payments have already been received against it.');
    }
  }
  commit({ ...state, creditEntries: state.creditEntries.filter((e) => e.id !== id) });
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
