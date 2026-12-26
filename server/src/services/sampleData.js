// Sample data — the same style of demo data the client used to seed in
// localStorage, now inserted into MySQL. Used by `npm run seed` (only
// when the books are empty) and by Settings -> Load Sample Data (owner
// only, replaces current data). Spread over the last ~5 weeks so
// week/month/year reports look real.

import { withTransaction } from '../db/pool.js';
import { PAYMENT_METHODS, daysAgoISO, round2, todayISO } from '../utils/validation.js';

const BUSINESS_TABLES = [
  'payment_links',
  'supplier_payments', 'purchases', 'credit_entries', 'stock_adjustments',
  'expenses', 'sales', 'stock_items', 'suppliers', 'customers',
];

/** True when there is no business data yet. */
export async function booksAreEmpty(runner) {
  const exec = runner
    ? (sql, params) => runner.execute(sql, params).then(([rows]) => rows)
    : null;
  const { query } = await import('../db/pool.js');
  const q = exec || query;
  const rows = await q(
    `SELECT (SELECT COUNT(*) FROM sales) + (SELECT COUNT(*) FROM customers)
          + (SELECT COUNT(*) FROM expenses) + (SELECT COUNT(*) FROM suppliers)
          + (SELECT COUNT(*) FROM stock_items) AS total`,
  );
  return Number(rows[0].total) === 0;
}

/** Delete all business data (settings and users are kept). */
export async function clearBusinessData(connection) {
  for (const table of BUSINESS_TABLES) {
    // Table names come from the fixed list above, never from user input.
    await connection.execute(`DELETE FROM ${table}`);
  }
}

async function insert(connection, sql, params) {
  const [result] = await connection.execute(sql, params);
  return result.insertId;
}

async function insertSampleData(connection) {
  const methods = PAYMENT_METHODS;

  const customerIds = [];
  for (const [name, phone] of [
    ['Rashid', '+971 50 123 4567'],
    ['Suresh Kumar', '+971 55 987 6543'],
    ['Mohammed Ali', ''],
    ['Faisal', '+971 52 555 0199'],
  ]) {
    customerIds.push(
      await insert(connection, 'INSERT INTO customers (name, phone) VALUES (?, ?)', [name, phone]),
    );
  }

  const supplierIds = [];
  for (const [name, phone] of [
    ['Al Noor Trading', '+971 4 555 0132'],
    ['Fresh Mart Wholesale', '+971 50 555 0177'],
  ]) {
    supplierIds.push(
      await insert(connection, 'INSERT INTO suppliers (name, phone) VALUES (?, ?)', [name, phone]),
    );
  }

  // Daily sales for the last 35 days (deterministic, weekends higher).
  for (let ago = 34; ago >= 0; ago -= 1) {
    const date = daysAgoISO(ago);
    const day = new Date(`${date}T00:00:00`).getDay();
    const base = 950 + ((ago * 137) % 420);
    const amount = ago === 0 ? 860 : round2(day === 5 || day === 6 ? base * 1.25 : base);
    await connection.execute(
      'INSERT INTO sales (sale_date, amount, payment_method, note) VALUES (?, ?, ?, ?)',
      [date, amount, methods[ago % methods.length], ago === 0 ? 'Morning + lunch so far' : ''],
    );
  }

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
  for (let i = 0; i < expensePlan.length; i += 1) {
    const [ago, category, amount, note] = expensePlan[i];
    await connection.execute(
      'INSERT INTO expenses (expense_date, category, amount, payment_method, paid_to, note) VALUES (?, ?, ?, ?, ?, ?)',
      [
        daysAgoISO(ago), category, amount,
        category === 'Wages' || category === 'Rent' ? 'Bank Transfer' : methods[i % 2],
        '', note,
      ],
    );
  }

  const purchaseIds = [];
  for (const [supplier, item, ago, amount, paidNow, method, note] of [
    [0, 'Rice, oil, flour — monthly stock', 20, 3850, 2000, 'Bank Transfer', 'Invoice 1042'],
    [1, 'Chicken and frozen items', 6, 1240, 1240, 'Cash', ''],
    [1, 'Vegetables — bulk order', 2, 680, 300, 'Cash', 'Balance to pay this week'],
    [0, 'Tea, sugar, disposable cups', 1, 460, 0, 'Cash', 'Pay on delivery next order'],
  ]) {
    purchaseIds.push(
      await insert(
        connection,
        `INSERT INTO purchases (supplier_id, purchase_date, item, amount, paid_now, payment_method, note)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [supplierIds[supplier], daysAgoISO(ago), item, amount, paidNow, method, note],
      ),
    );
  }

  await connection.execute(
    `INSERT INTO supplier_payments (purchase_id, supplier_id, payment_date, amount, payment_method, note)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [purchaseIds[0], supplierIds[0], daysAgoISO(9), 1000, 'Bank Transfer', 'Part payment — Invoice 1042'],
  );

  const stockIds = [];
  for (const [name, unit, quantity, threshold] of [
    ['Rice', 'kg', 85, 25], ['Cooking Oil', 'L', 18, 20], ['Chicken', 'kg', 32, 15],
    ['Milk', 'L', 9, 12], ['Tea Powder', 'kg', 6.5, 3], ['Sugar', 'kg', 24, 10],
    ['Disposable Cups', 'packets', 14, 10], ['Eggs', 'dozen', 11, 8],
  ]) {
    stockIds.push(
      await insert(
        connection,
        'INSERT INTO stock_items (name, unit, quantity, low_threshold) VALUES (?, ?, ?, ?)',
        [name, unit, quantity, threshold],
      ),
    );
  }

  for (const [item, ago, change, reason, note] of [
    [0, 20, 100, 'Purchase received', 'Monthly stock'],
    [0, 1, -15, 'Used in kitchen', ''],
    [3, 1, -6, 'Used in kitchen', ''],
  ]) {
    await connection.execute(
      `INSERT INTO stock_adjustments (item_id, adjustment_date, quantity_change, reason, note)
       VALUES (?, ?, ?, ?, ?)`,
      [stockIds[item], daysAgoISO(ago), change, reason, note],
    );
  }

  for (const [customer, type, amount, ago, method, note] of [
    [0, 'credit', 120, 12, null, 'Tea + snacks'],
    [0, 'payment', 120, 10, 'Cash', ''],
    [0, 'credit', 85, 1, null, 'Lunch'],
    [1, 'credit', 240, 3, null, 'Meals for the week'],
    [1, 'payment', 100, 0, 'UPI / Online', ''],
    [2, 'credit', 60, 0, null, 'Breakfast'],
    [3, 'credit', 310, 8, null, 'Team lunch'],
    [3, 'payment', 310, 5, 'Card', ''],
  ]) {
    await connection.execute(
      `INSERT INTO credit_entries (customer_id, entry_type, entry_date, amount, payment_method, note)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [customerIds[customer], type, ago === 0 ? todayISO() : daysAgoISO(ago), amount, method, note],
    );
  }
}

/** Seed sample data only when the books are empty. Returns true if seeded. */
export async function seedSampleDataIfEmpty() {
  return withTransaction(async (connection) => {
    if (!(await booksAreEmpty(connection))) return false;
    await insertSampleData(connection);
    return true;
  });
}

/** Replace all business data with fresh sample data (owner action). */
export async function replaceWithSampleData() {
  await withTransaction(async (connection) => {
    await clearBusinessData(connection);
    await insertSampleData(connection);
  });
}
