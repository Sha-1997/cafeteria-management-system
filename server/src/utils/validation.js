// Server-side validation. These rules mirror client/src/utils.js exactly,
// but they are enforced again here because the server must never trust
// data just because it came from our own client — anyone can call the API
// directly. Each validator returns an error message, or null when valid.

export const EXPENSE_CATEGORIES = [
  'Vegetables', 'Milk', 'Wages', 'Gas', 'Cylinder',
  'Rent', 'Electricity', 'Water', 'Transport', 'Other',
];
export const CURRENCIES = ['AED', 'INR'];
export const PAYMENT_METHODS = ['Cash', 'Card', 'Bank Transfer', 'UPI / Online'];
export const STOCK_UNITS = ['kg', 'g', 'L', 'ml', 'pcs', 'packets', 'boxes', 'dozen'];
export const STOCK_REASONS = [
  'Purchase received', 'Used in kitchen', 'Wastage / spoilage', 'Correction', 'Other',
];
export const ROLES = ['owner', 'cashier'];

export const MAX_AMOUNT = 1000000;
export const MAX_QUANTITY = 1000000;

const pad = (n) => String(n).padStart(2, '0');

export function toISODate(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function todayISO() {
  return toISODate(new Date());
}

export function daysAgoISO(days) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return toISODate(d);
}

export function round2(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export function round3(value) {
  return Math.round((Number(value) || 0) * 1000) / 1000;
}

export function cleanName(raw) {
  return String(raw ?? '').trim().replace(/\s+/g, ' ');
}

// Amounts may arrive as JSON numbers (120.5) or strings ("120.50").
// Converting to text first lets us enforce "at most 2 decimal places"
// exactly, the same as the client.
function amountText(raw) {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return '';
    return String(raw);
  }
  return String(raw ?? '').trim();
}

export function validateAmount(raw) {
  const text = amountText(raw);
  if (!text) return 'Please enter an amount.';
  if (!/^\d+(\.\d{1,2})?$/.test(text)) {
    return 'Amount must be a number with at most 2 decimal places.';
  }
  const value = Number(text);
  if (!(value > 0)) return 'Amount must be greater than zero.';
  if (value > MAX_AMOUNT) return `Amount cannot be more than ${MAX_AMOUNT.toLocaleString('en-IN')}.`;
  return null;
}

export function validateAmountAllowZero(raw, label = 'Amount') {
  const text = amountText(raw);
  if (!text) return `Please enter the ${label.toLowerCase()}.`;
  if (!/^\d+(\.\d{1,2})?$/.test(text)) {
    return `${label} must be a number with at most 2 decimal places.`;
  }
  const value = Number(text);
  if (value < 0) return `${label} cannot be negative.`;
  if (value > MAX_AMOUNT) return `${label} cannot be more than ${MAX_AMOUNT.toLocaleString('en-IN')}.`;
  return null;
}

export function parseAmount(raw) {
  return round2(Number(amountText(raw)));
}

export function validateQuantity(raw, { allowZero = false, label = 'Quantity' } = {}) {
  const text = amountText(raw);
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

export function parseQuantity(raw) {
  return round3(Number(amountText(raw)));
}

export function validateDate(iso) {
  if (!iso || typeof iso !== 'string') return 'Please select a date.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return 'Please enter a valid date.';
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime()) || toISODate(d) !== iso) return 'Please enter a valid date.';
  if (iso > todayISO()) return 'Date cannot be in the future.';
  if (iso < '2000-01-01') return 'Date is too far in the past.';
  return null;
}

export function validateName(raw, label = 'Name') {
  const name = cleanName(raw);
  if (!name) return `Please enter the ${label.toLowerCase()}.`;
  if (name.length < 2) return `${label} must be at least 2 characters.`;
  if (name.length > 60) return `${label} must be 60 characters or less.`;
  if (!/^[\p{L}][\p{L}\s.'-]*$/u.test(name)) {
    return `${label} can only contain letters, spaces, dots, hyphens and apostrophes.`;
  }
  return null;
}

export function validateItemName(raw, label = 'Item name') {
  const name = cleanName(raw);
  if (!name) return `Please enter the ${label.toLowerCase()}.`;
  if (name.length < 2) return `${label} must be at least 2 characters.`;
  if (name.length > 80) return `${label} must be 80 characters or less.`;
  if (!/^[\p{L}\p{N}][\p{L}\p{N}\s.'&/()-]*$/u.test(name)) {
    return `${label} contains characters that are not allowed.`;
  }
  return null;
}

export function validatePhone(raw) {
  const phone = String(raw ?? '').trim();
  if (!phone) return null;
  if (phone.length > 20) return 'Phone number is too long.';
  if (!/^\+?[\d\s-]+$/.test(phone)) {
    return 'Phone number can only contain digits, spaces, hyphens and a leading +.';
  }
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) return 'Phone number must have 7 to 15 digits.';
  return null;
}

export function validateNote(raw) {
  if (String(raw ?? '').trim().length > 200) return 'Note must be 200 characters or less.';
  return null;
}

// A supplier's own online payment link (their Stripe/Razorpay/bank link).
// Optional; when given it must be a real https URL — we open it in a new
// tab from the Pay Supplier screen, so http/javascript: etc. are refused.
export function validatePaymentLink(raw) {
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

export function validatePayoutNote(raw) {
  if (String(raw ?? '').trim().length > 200) {
    return 'UPI / bank details note must be 200 characters or less.';
  }
  return null;
}

export function validatePaidTo(raw) {
  const value = String(raw ?? '').trim();
  if (value.length > 80) return 'Paid to must be 80 characters or less.';
  return null;
}

export function validateCategory(category) {
  return EXPENSE_CATEGORIES.includes(category) ? null : 'Please select a valid category.';
}

export function validatePaymentMethod(method) {
  return PAYMENT_METHODS.includes(method) ? null : 'Please select how the money was paid.';
}

export function validateStockUnit(unit) {
  return STOCK_UNITS.includes(unit) ? null : 'Please select a valid unit.';
}

export function validateStockReason(reason) {
  return STOCK_REASONS.includes(reason) ? null : 'Please select a reason.';
}

export function validateCafeteriaName(raw) {
  const name = cleanName(raw);
  if (!name) return 'Please enter the cafeteria name.';
  if (name.length < 2 || name.length > 60) return 'Cafeteria name must be 2 to 60 characters.';
  if (!/^[\p{L}\p{N}][\p{L}\p{N}\s.'&-]*$/u.test(name)) {
    return 'Cafeteria name contains characters that are not allowed.';
  }
  return null;
}

export function validateEmail(raw) {
  const email = String(raw ?? '').trim().toLowerCase();
  if (!email) return 'Please enter an email address.';
  if (email.length > 190) return 'Email address is too long.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'Please enter a valid email address.';
  return null;
}

export function validatePassword(raw) {
  const password = String(raw ?? '');
  if (password.length < 8) return 'Password must be at least 8 characters.';
  if (password.length > 100) return 'Password must be 100 characters or less.';
  return null;
}

/** Route ids must be positive whole numbers. Returns the number, or null. */
export function parseId(raw) {
  const text = String(raw ?? '');
  if (!/^\d+$/.test(text)) return null;
  const value = Number(text);
  return value > 0 && Number.isSafeInteger(value) ? value : null;
}
