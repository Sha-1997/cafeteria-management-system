// Shared formatting, period and validation helpers.
import type { CustomPeriod, PeriodId, PeriodRange } from './types.js';
// Every rule here is also enforced again in store.js before saving,
// so invalid data can never reach storage even if a form is bypassed.

export const EXPENSE_CATEGORIES: readonly string[] = [
  'Vegetables', 'Milk', 'Wages', 'Gas', 'Cylinder',
  'Rent', 'Electricity', 'Water', 'Transport', 'Other',
];

export const CURRENCIES: readonly string[] = ['AED', 'INR'];

/** How money moved. Tracked on sales, credit payments, expenses,
 *  purchase payments and supplier payments. */
export const PAYMENT_METHODS: readonly string[] = ['Cash', 'Card', 'Bank Transfer', 'UPI / Online'];

/** Units for inventory stock items. */
export const STOCK_UNITS: readonly string[] = ['kg', 'g', 'L', 'ml', 'pcs', 'packets', 'boxes', 'dozen'];

/** Reasons allowed when stock quantity is adjusted (for accountability). */
export const STOCK_REASONS: readonly string[] = [
  'Purchase received', 'Used in kitchen', 'Wastage / spoilage', 'Correction', 'Other',
];

export const MAX_AMOUNT = 1000000;
export const MAX_QUANTITY = 1000000;

// ---------------------------------------------------------------------------
// Dates (all dates in the app are ISO strings: YYYY-MM-DD)
// ---------------------------------------------------------------------------

const pad = (n: number): string => String(n).padStart(2, '0');

export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function todayISO(): string {
  return toISODate(new Date());
}

export function daysAgoISO(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return toISODate(d);
}

export function addDaysISO(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + days);
  return toISODate(d);
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatLongDate(iso: string = todayISO()): string {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });
}

export function formatMoney(amount: unknown, currency = 'AED'): string {
  const value = Number(amount) || 0;
  const formatted = value.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${currency} ${formatted}`;
}

export function formatQuantity(qty: unknown): string {
  const value = Number(qty) || 0;
  return value.toLocaleString('en-IN', { maximumFractionDigits: 3 });
}

// ---------------------------------------------------------------------------
// Periods: Today / This Week / This Month / This Year / All Time / Custom
// A period resolves to an inclusive { from, to } date range (ISO strings).
// 'all' uses from = null, to = null meaning "no limit".
// Weeks start on Monday.
// ---------------------------------------------------------------------------

export const PERIODS: Array<{ id: PeriodId; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'This Week' },
  { id: 'month', label: 'This Month' },
  { id: 'year', label: 'This Year' },
  { id: 'all', label: 'All Time' },
  { id: 'custom', label: 'Custom' },
];

export function periodRange(
  periodId: PeriodId,
  custom: CustomPeriod = {},
  today: string = todayISO(),
): PeriodRange {
  const now = new Date(`${today}T00:00:00`);
  switch (periodId) {
    case 'today':
      return { from: today, to: today, label: 'Today' };
    case 'week': {
      // Monday of the current week .. today
      const day = now.getDay(); // 0 = Sunday
      const sinceMonday = (day + 6) % 7;
      return { from: addDaysISO(today, -sinceMonday), to: today, label: 'This Week' };
    }
    case 'month':
      return { from: `${today.slice(0, 7)}-01`, to: today, label: 'This Month' };
    case 'year':
      return { from: `${today.slice(0, 4)}-01-01`, to: today, label: 'This Year' };
    case 'custom': {
      const from = custom.from || today;
      const to = custom.to || today;
      return { from, to, label: `${formatDate(from)} – ${formatDate(to)}` };
    }
    case 'all':
    default:
      return { from: null, to: null, label: 'All Time' };
  }
}

export function inPeriod(dateISO: string, range: PeriodRange | null | undefined): boolean {
  if (!range) return true;
  if (range.from && dateISO < range.from) return false;
  if (range.to && dateISO > range.to) return false;
  return true;
}

export function filterByPeriod<T extends { date: string }>(
  items: T[],
  range: PeriodRange | null | undefined,
  pickDate: (item: T) => string = (item) => item.date,
): T[] {
  return items.filter((item) => inPeriod(pickDate(item), range));
}

/**
 * Split a period into chart buckets. Short periods bucket by day,
 * a month by week-of-month chunks of days, a year / all time by month.
 * Returns [{ label, from, to }] oldest first. For 'all', the range is
 * derived from the earliest/latest dates passed in.
 */
export interface ChartBucket { label: string; sub: string; from: string; to: string }

export function chartBuckets(
  _periodId: PeriodId,
  range: PeriodRange | null | undefined,
  earliestISO: string | null = null,
): ChartBucket[] {
  const today = todayISO();
  let from = range?.from;
  let to = range?.to || today;
  if (!from) from = earliestISO || addDaysISO(today, -29);
  if (from > to) [from, to] = [to, from];

  const spanDays = Math.round(
    (new Date(`${to}T00:00:00`).getTime() - new Date(`${from}T00:00:00`).getTime()) / 86400000,
  ) + 1;

  const buckets: ChartBucket[] = [];
  if (spanDays <= 14) {
    for (let i = 0; i < spanDays; i += 1) {
      const date = addDaysISO(from, i);
      const d = new Date(`${date}T00:00:00`);
      buckets.push({
        from: date,
        to: date,
        label: d.toLocaleDateString('en-GB', { weekday: 'short' }),
        sub: String(d.getDate()),
      });
    }
  } else if (spanDays <= 62) {
    // Weekly chunks
    let cursor = from;
    while (cursor <= to) {
      const end = addDaysISO(cursor, 6) > to ? to : addDaysISO(cursor, 6);
      const d = new Date(`${cursor}T00:00:00`);
      buckets.push({
        from: cursor,
        to: end,
        label: d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
        sub: '',
      });
      cursor = addDaysISO(end, 1);
    }
  } else {
    // Monthly buckets
    let cursor = `${from.slice(0, 7)}-01`;
    while (cursor <= to) {
      const d = new Date(`${cursor}T00:00:00`);
      const monthEnd = toISODate(new Date(d.getFullYear(), d.getMonth() + 1, 0));
      buckets.push({
        from: cursor < from ? from : cursor,
        to: monthEnd > to ? to : monthEnd,
        label: d.toLocaleDateString('en-GB', { month: 'short' }),
        sub: String(d.getFullYear()).slice(2),
      });
      cursor = toISODate(new Date(d.getFullYear(), d.getMonth() + 1, 1));
    }
  }
  return buckets;
}

// ---------------------------------------------------------------------------
// Validation. Each validator returns an error message string, or null.
// ---------------------------------------------------------------------------

export function validateAmount(raw: unknown): string | null {
  const text = String(raw ?? '').trim();
  if (!text) return 'Please enter an amount.';
  if (!/^\d+(\.\d{1,2})?$/.test(text)) {
    return 'Amount must be a number with at most 2 decimal places.';
  }
  const value = Number(text);
  if (!(value > 0)) return 'Amount must be greater than zero.';
  if (value > MAX_AMOUNT) return `Amount cannot be more than ${MAX_AMOUNT.toLocaleString('en-IN')}.`;
  return null;
}

/** Like validateAmount, but zero is allowed (e.g. amount paid now on a purchase). */
export function validateAmountAllowZero(raw: unknown, label = 'Amount'): string | null {
  const text = String(raw ?? '').trim();
  if (!text) return `Please enter the ${label.toLowerCase()}.`;
  if (!/^\d+(\.\d{1,2})?$/.test(text)) {
    return `${label} must be a number with at most 2 decimal places.`;
  }
  const value = Number(text);
  if (value < 0) return `${label} cannot be negative.`;
  if (value > MAX_AMOUNT) return `${label} cannot be more than ${MAX_AMOUNT.toLocaleString('en-IN')}.`;
  return null;
}

export function parseAmount(raw: unknown): number {
  return Math.round(Number(String(raw).trim()) * 100) / 100;
}

/** Stock quantity: number > 0, up to 3 decimals (e.g. 2.5 kg). */
export function validateQuantity(
  raw: unknown,
  { allowZero = false, label = 'Quantity' }: { allowZero?: boolean; label?: string } = {},
): string | null {
  const text = String(raw ?? '').trim();
  if (!text) return `Please enter the ${label.toLowerCase()}.`;
  if (!/^\d+(\.\d{1,3})?$/.test(text)) {
    return `${label} must be a number with at most 3 decimal places.`;
  }
  const value = Number(text);
  if (allowZero ? value < 0 : !(value > 0)) {
    return allowZero ? `${label} cannot be negative.` : `${label} must be greater than zero.`;
  }
  if (value > MAX_QUANTITY) return `${label} is too large.`;
  return null;
}

export function parseQuantity(raw: unknown): number {
  return Math.round(Number(String(raw).trim()) * 1000) / 1000;
}

export function validateDate(iso: unknown): string | null {
  if (!iso || typeof iso !== 'string') return 'Please select a date.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return 'Please enter a valid date.';
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return 'Please enter a valid date.';
  // Reject impossible dates such as 2026-02-31 that Date would roll over.
  if (toISODate(d) !== iso) return 'Please enter a valid date.';
  if (iso > todayISO()) return 'Date cannot be in the future.';
  if (iso < '2000-01-01') return 'Date is too far in the past.';
  return null;
}

export function validateName(raw: unknown, label = 'Name'): string | null {
  const name = String(raw ?? '').trim().replace(/\s+/g, ' ');
  if (!name) return `Please enter the ${label.toLowerCase()}.`;
  if (name.length < 2) return `${label} must be at least 2 characters.`;
  if (name.length > 60) return `${label} must be 60 characters or less.`;
  if (!/^[\p{L}][\p{L}\s.'-]*$/u.test(name)) {
    return `${label} can only contain letters, spaces, dots, hyphens and apostrophes.`;
  }
  return null;
}

export function cleanName(raw: unknown): string {
  return String(raw ?? '').trim().replace(/\s+/g, ' ');
}

/** Item / product names may contain numbers too (e.g. "Rice 25kg bag"). */
export function validateItemName(raw: unknown, label = 'Item name'): string | null {
  const name = String(raw ?? '').trim().replace(/\s+/g, ' ');
  if (!name) return `Please enter the ${label.toLowerCase()}.`;
  if (name.length < 2) return `${label} must be at least 2 characters.`;
  if (name.length > 80) return `${label} must be 80 characters or less.`;
  if (!/^[\p{L}\p{N}][\p{L}\p{N}\s.'&/()-]*$/u.test(name)) {
    return `${label} contains characters that are not allowed.`;
  }
  return null;
}

/** Phone is optional; when given it must look like a real number. */
export function validatePhone(raw: unknown): string | null {
  const phone = String(raw ?? '').trim();
  if (!phone) return null;
  if (phone.length > 20) return 'Phone number is too long.';
  if (!/^\+?[\d\s-]+$/.test(phone)) return 'Phone number can only contain digits, spaces, hyphens and a leading +.';
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) return 'Phone number must have 7 to 15 digits.';
  return null;
}

export function validatePaymentLink(raw: unknown): string | null {
  const value = String(raw ?? '').trim();
  if (!value) return null;
  if (value.length > 500) return 'Payment link must be 500 characters or less.';
  let url;
  try {
    url = new URL(value);
  } catch {
    return 'Please enter a valid payment link (starting with https://).';
  }
  if (url.protocol !== 'https:' || !url.hostname.includes('.')) {
    return 'Payment link must be a valid https:// link.';
  }
  return null;
}

export function validatePayoutNote(raw: unknown): string | null {
  if (String(raw ?? '').trim().length > 200) {
    return 'UPI / bank details note must be 200 characters or less.';
  }
  return null;
}

export function validateNote(raw: unknown): string | null {
  const note = String(raw ?? '').trim();
  if (note.length > 200) return 'Note must be 200 characters or less.';
  return null;
}

export function validateCategory(category: unknown): string | null {
  if (typeof category !== 'string' || !EXPENSE_CATEGORIES.includes(category)) return 'Please select a valid category.';
  return null;
}

export function validatePaymentMethod(method: unknown): string | null {
  if (typeof method !== 'string' || !PAYMENT_METHODS.includes(method)) return 'Please select how the money was paid.';
  return null;
}

export function validateStockUnit(unit: unknown): string | null {
  if (typeof unit !== 'string' || !STOCK_UNITS.includes(unit)) return 'Please select a valid unit.';
  return null;
}

export function validateStockReason(reason: unknown): string | null {
  if (typeof reason !== 'string' || !STOCK_REASONS.includes(reason)) return 'Please select a reason.';
  return null;
}

export function validateCafeteriaName(raw: unknown): string | null {
  const name = String(raw ?? '').trim().replace(/\s+/g, ' ');
  if (!name) return 'Please enter the cafeteria name.';
  if (name.length < 2 || name.length > 60) return 'Cafeteria name must be 2 to 60 characters.';
  if (!/^[\p{L}\p{N}][\p{L}\p{N}\s.'&-]*$/u.test(name)) {
    return 'Cafeteria name contains characters that are not allowed.';
  }
  return null;
}

/** Round to 2 decimals to avoid floating-point drift in totals. */
export function round2(value: unknown): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export function round3(value: unknown): number {
  return Math.round((Number(value) || 0) * 1000) / 1000;
}

export function sumBy<T>(items: T[], pick: (item: T) => unknown): number {
  return round2(items.reduce((total, item) => total + (Number(pick(item)) || 0), 0));
}

/** Case-insensitive "does any field contain the search text" helper. */
export function matchesSearch(query: unknown, fields: unknown[]): boolean {
  const q = String(query ?? '').trim().toLowerCase();
  if (!q) return true;
  return fields.some((f) => String(f ?? '').toLowerCase().includes(q));
}
