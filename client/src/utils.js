// Shared formatting + validation helpers.
// Every rule here is also enforced again in store.js before saving,
// so invalid data can never reach storage even if a form is bypassed.

export const EXPENSE_CATEGORIES = [
  'Vegetables', 'Milk', 'Wages', 'Gas', 'Cylinder',
  'Rent', 'Electricity', 'Water', 'Transport', 'Other',
];

export const CURRENCIES = ['AED', 'INR'];
export const MAX_AMOUNT = 1000000;

export function todayISO() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function daysAgoISO(days) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function formatDate(iso) {
  if (!iso) return '';
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatMoney(amount, currency = 'AED') {
  const value = Number(amount) || 0;
  const formatted = value.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${currency} ${formatted}`;
}

/** Returns an error message string, or null when valid. */
export function validateAmount(raw) {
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

export function parseAmount(raw) {
  return Math.round(Number(String(raw).trim()) * 100) / 100;
}

/** Returns an error message string, or null when valid. */
export function validateDate(iso) {
  if (!iso) return 'Please select a date.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return 'Please enter a valid date.';
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return 'Please enter a valid date.';
  // Reject impossible dates such as 2026-02-31 that Date would roll over.
  const pad = (n) => String(n).padStart(2, '0');
  const roundTrip = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  if (roundTrip !== iso) return 'Please enter a valid date.';
  if (iso > todayISO()) return 'Date cannot be in the future.';
  if (iso < '2000-01-01') return 'Date is too far in the past.';
  return null;
}

export function validateName(raw, label = 'Name') {
  const name = String(raw ?? '').trim().replace(/\s+/g, ' ');
  if (!name) return `Please enter the ${label.toLowerCase()}.`;
  if (name.length < 2) return `${label} must be at least 2 characters.`;
  if (name.length > 60) return `${label} must be 60 characters or less.`;
  if (!/^[\p{L}][\p{L}\s.'-]*$/u.test(name)) {
    return `${label} can only contain letters, spaces, dots, hyphens and apostrophes.`;
  }
  return null;
}

export function cleanName(raw) {
  return String(raw ?? '').trim().replace(/\s+/g, ' ');
}

/** Phone is optional; when given it must look like a real number. */
export function validatePhone(raw) {
  const phone = String(raw ?? '').trim();
  if (!phone) return null;
  if (phone.length > 20) return 'Phone number is too long.';
  if (!/^\+?[\d\s-]+$/.test(phone)) return 'Phone number can only contain digits, spaces, hyphens and a leading +.';
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) return 'Phone number must have 7 to 15 digits.';
  return null;
}

export function validateNote(raw) {
  const note = String(raw ?? '').trim();
  if (note.length > 200) return 'Note must be 200 characters or less.';
  return null;
}

export function validateCategory(category) {
  if (!EXPENSE_CATEGORIES.includes(category)) return 'Please select a valid category.';
  return null;
}

export function validateCafeteriaName(raw) {
  const name = String(raw ?? '').trim().replace(/\s+/g, ' ');
  if (!name) return 'Please enter the cafeteria name.';
  if (name.length < 2 || name.length > 60) return 'Cafeteria name must be 2 to 60 characters.';
  if (!/^[\p{L}\p{N}][\p{L}\p{N}\s.'&-]*$/u.test(name)) {
    return 'Cafeteria name contains characters that are not allowed.';
  }
  return null;
}

/** Round to 2 decimals to avoid floating-point drift in totals. */
export function round2(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export function sumBy(items, pick) {
  return round2(items.reduce((total, item) => total + (Number(pick(item)) || 0), 0));
}
