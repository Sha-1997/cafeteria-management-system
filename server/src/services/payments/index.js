// Online payment links — collect credit payments from customers.
//
// Design: the cafeteria COLLECTS money from credit customers through a
// hosted payment link (Stripe Checkout for AED, Razorpay Payment Link
// for INR). Partial amounts are allowed, up to the customer's balance.
// Paying suppliers is deliberately NOT done through a gateway: outgoing
// payouts need supplier bank details and KYC payout rails, so supplier
// payments stay recorded payments (cash/card/bank) in Purchases.
//
// Money is only added to the books when the gateway's signed webhook
// confirms payment (see routes/webhooks.js) — never just because a link
// was created or the customer landed on the success page.
//
// Idempotency choice: creating a new link for a customer marks their
// older still-pending links "expired" in our database, so only the
// newest link is the live one. If a customer still pays an older link at
// the gateway, the webhook records it anyway (the money really arrived),
// as long as it does not exceed the balance at that moment.

import { config } from '../../config.js';
import { query, withTransaction } from '../../db/pool.js';
import { HttpError, notFound } from '../../utils/httpError.js';
import { round2, todayISO } from '../../utils/validation.js';
import { getSettings, mapPaymentLink } from '../stateService.js';
import { createStripeLink } from './stripe.js';
import { createRazorpayLink } from './razorpay.js';

export const NOT_SET_UP_MESSAGE =
  'Online payments are not set up yet. Add the payment gateway keys to ' +
  'server/.env (see README), or record the payment manually.';

/** Which gateway serves this currency (env override wins). */
export function resolveGateway(currency) {
  const override = config.payments.gatewayOverride;
  if (override === 'stripe' || override === 'razorpay') return override;
  return currency === 'INR' ? 'razorpay' : 'stripe';
}

// Test-only mock: PAYMENT_GATEWAY=mock with NODE_ENV=test fakes link
// creation (no network) so the full flow can be integration-tested
// without gateway accounts. It is refused outside test mode.
function mockMode() {
  return config.payments.gatewayOverride === 'mock' && config.nodeEnv === 'test';
}

export function gatewayConfigured(gateway) {
  if (mockMode()) return true;
  if (gateway === 'stripe') return Boolean(config.payments.stripe.secretKey);
  return Boolean(config.payments.razorpay.keyId && config.payments.razorpay.keySecret);
}

function webhookConfigured(gateway) {
  if (gateway === 'stripe') return Boolean(config.payments.stripe.webhookSecret);
  return Boolean(config.payments.razorpay.webhookSecret);
}

/** Owner-facing status for Settings — never includes secret values. */
export async function paymentStatus() {
  const { currency } = await getSettings();
  const gateway = resolveGateway(currency);
  return {
    gateway,
    currency,
    configured: gatewayConfigured(gateway),
    webhookConfigured: webhookConfigured(gateway),
  };
}

async function createGatewayLink(gateway, params) {
  if (mockMode()) {
    return {
      ref: `mock_${gateway}_${params.paymentLinkId}`,
      url: `https://pay.example.test/${gateway}/${params.paymentLinkId}`,
    };
  }
  if (gateway === 'stripe') return createStripeLink(params);
  return createRazorpayLink(params);
}

/**
 * Create a payment link for a customer. Amount is validated by the route;
 * here it is checked again against the live balance inside a transaction
 * (customer row locked), older pending links are expired, and the new
 * link row is stored as pending before the gateway is called.
 */
export async function createPaymentLinkForCustomer(customerId, amount) {
  const settings = await getSettings();
  const gateway = resolveGateway(settings.currency);
  if (!gatewayConfigured(gateway)) {
    throw new HttpError(503, NOT_SET_UP_MESSAGE);
  }
  const value = round2(amount);

  const { linkId, customer } = await withTransaction(async (connection) => {
    const [customers] = await connection.execute(
      'SELECT id, name, phone FROM customers WHERE id = ? FOR UPDATE',
      [customerId],
    );
    if (customers.length === 0) throw notFound('customer');

    const [rows] = await connection.execute(
      `SELECT COALESCE(SUM(CASE WHEN entry_type = 'credit' THEN amount ELSE -amount END), 0)
         AS balance FROM credit_entries WHERE customer_id = ?`,
      [customerId],
    );
    const balance = round2(Number(rows[0].balance));
    if (value > balance) {
      throw new HttpError(400, balance === 0
        ? 'This customer has no outstanding balance to pay.'
        : `Payment link cannot be more than the outstanding balance (${balance.toFixed(2)}).`);
    }

    // Only the newest link stays live (see idempotency note at top).
    await connection.execute(
      `UPDATE payment_links SET status = 'expired'
        WHERE customer_id = ? AND status = 'pending'`,
      [customerId],
    );
    const [result] = await connection.execute(
      `INSERT INTO payment_links (customer_id, gateway, amount, currency, status)
       VALUES (?, ?, ?, ?, 'pending')`,
      [customerId, gateway, value, settings.currency],
    );
    return { linkId: result.insertId, customer: customers[0] };
  });

  let created;
  try {
    created = await createGatewayLink(gateway, {
      amountMinor: Math.round(value * 100),
      currency: settings.currency,
      customer,
      cafeteriaName: settings.cafeteriaName,
      paymentLinkId: linkId,
      successUrl: `${config.clientOrigin}/?payment=success`,
      cancelUrl: `${config.clientOrigin}/?payment=cancelled`,
    });
  } catch (err) {
    await query(`UPDATE payment_links SET status = 'failed' WHERE id = ?`, [linkId])
      .catch(() => {});
    console.error(`Payment gateway (${gateway}) link creation failed:`, err.code || err.message);
    throw new HttpError(502, 'The payment gateway could not create a link. Please try again.');
  }

  await query(
    'UPDATE payment_links SET gateway_ref = ?, url = ? WHERE id = ?',
    [created.ref, created.url, linkId],
  );
  const rows = await query('SELECT * FROM payment_links WHERE id = ?', [linkId]);
  return mapPaymentLink(rows[0]);
}

export async function listPaymentLinks(customerId) {
  const customers = await query('SELECT id FROM customers WHERE id = ?', [customerId]);
  if (customers.length === 0) throw notFound('customer');
  const rows = await query(
    'SELECT * FROM payment_links WHERE customer_id = ? ORDER BY created_at DESC, id DESC LIMIT 20',
    [customerId],
  );
  return rows.map(mapPaymentLink);
}

/**
 * Apply a verified "paid" webhook event to the books.
 *
 * Runs in one transaction with the link row locked:
 *  - already paid        -> no-op (duplicate webhook delivery)
 *  - amount/currency or gateway mismatch vs the stored link
 *                        -> not applied, logged for manual review
 *  - amount now exceeds the customer's balance (e.g. they also paid
 *    cash meanwhile)     -> not applied, logged for manual review
 *  - otherwise           -> insert the credit payment entry and mark
 *                           the link paid, atomically.
 * Returns { applied, reason } — the webhook route answers 200 either way
 * so the gateway does not retry an event we have already judged.
 */
export async function applyPaidPaymentLink({ gateway, gatewayRef, paymentLinkId, amountMinor, currency }) {
  return withTransaction(async (connection) => {
    let rows;
    if (paymentLinkId) {
      [rows] = await connection.execute(
        'SELECT * FROM payment_links WHERE id = ? FOR UPDATE',
        [paymentLinkId],
      );
    } else {
      [rows] = await connection.execute(
        'SELECT * FROM payment_links WHERE gateway = ? AND gateway_ref = ? FOR UPDATE',
        [gateway, gatewayRef],
      );
    }
    if (rows.length === 0) {
      console.error(`Payment webhook for unknown link (gateway ${gateway}) — ignored.`);
      return { applied: false, reason: 'unknown-link' };
    }
    const link = rows[0];

    if (link.status === 'paid') return { applied: false, reason: 'already-paid' };

    const expectedMinor = Math.round(Number(link.amount) * 100);
    if (
      link.gateway !== gateway ||
      expectedMinor !== amountMinor ||
      String(link.currency).toUpperCase() !== String(currency).toUpperCase()
    ) {
      console.error(
        `Payment webhook mismatch for link ${link.id} — not applied, needs manual review.`,
      );
      return { applied: false, reason: 'mismatch' };
    }

    const [customers] = await connection.execute(
      'SELECT id FROM customers WHERE id = ? FOR UPDATE',
      [link.customer_id],
    );
    if (customers.length === 0) return { applied: false, reason: 'customer-gone' };

    const [balanceRows] = await connection.execute(
      `SELECT COALESCE(SUM(CASE WHEN entry_type = 'credit' THEN amount ELSE -amount END), 0)
         AS balance FROM credit_entries WHERE customer_id = ?`,
      [link.customer_id],
    );
    const balance = round2(Number(balanceRows[0].balance));
    const value = round2(Number(link.amount));
    if (value > balance) {
      console.error(
        `Online payment for link ${link.id} exceeds current balance — not applied, needs manual review.`,
      );
      return { applied: false, reason: 'over-balance' };
    }

    const [result] = await connection.execute(
      `INSERT INTO credit_entries (customer_id, entry_type, entry_date, amount, payment_method, note)
       VALUES (?, 'payment', ?, ?, ?, 'Online payment')`,
      [link.customer_id, todayISO(), value, gateway === 'stripe' ? 'Card' : 'UPI / Online'],
    );
    await connection.execute(
      `UPDATE payment_links
          SET status = 'paid', credit_entry_id = ?, paid_at = CURRENT_TIMESTAMP,
              gateway_ref = COALESCE(gateway_ref, ?)
        WHERE id = ?`,
      [result.insertId, gatewayRef || null, link.id],
    );
    return { applied: true, reason: 'paid' };
  });
}
