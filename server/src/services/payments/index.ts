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
// confirms payment (see routes/webhooks.ts) — never just because a link
// was created or the customer landed on the success page.
//
// Idempotency choice: creating a new link for a customer marks their
// older still-pending links "expired" in our database, so only the
// newest link is the live one. If a customer still pays an older link at
// the gateway, the webhook records it anyway (the money really arrived),
// as long as it does not exceed the balance at that moment.

import { config } from '../../config.js';
import { lockRow, prisma } from '../../db/prisma.js';
import { dateOnly } from '../../routes/helpers.js';
import type { Currency, Gateway } from '../../types.js';
import { HttpError, notFound } from '../../utils/httpError.js';
import { round2, todayISO } from '../../utils/validation.js';
import { customerBalance } from '../balances.js';
import { getSettings, mapPaymentLink } from '../stateService.js';
import { createRazorpayLink } from './razorpay.js';
import { createStripeLink } from './stripe.js';
import type { CreateLinkParams, CreatedLink } from './types.js';

export const NOT_SET_UP_MESSAGE =
  'Online payments are not set up yet. Add the payment gateway keys to ' +
  'server/.env (see README), or record the payment manually.';

/** Which gateway serves this currency (env override wins). */
export function resolveGateway(currency: Currency): Gateway {
  const override = config.payments.gatewayOverride;
  if (override === 'stripe' || override === 'razorpay') return override;
  return currency === 'INR' ? 'razorpay' : 'stripe';
}

// Test-only mock: PAYMENT_GATEWAY=mock with NODE_ENV=test fakes link
// creation (no network) so the full flow can be integration-tested
// without gateway accounts. It is refused outside test mode.
function mockMode(): boolean {
  return config.payments.gatewayOverride === 'mock' && config.nodeEnv === 'test';
}

export function gatewayConfigured(gateway: Gateway): boolean {
  if (mockMode()) return true;
  if (gateway === 'stripe') return Boolean(config.payments.stripe.secretKey);
  return Boolean(config.payments.razorpay.keyId && config.payments.razorpay.keySecret);
}

function webhookConfigured(gateway: Gateway): boolean {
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

async function createGatewayLink(
  gateway: Gateway,
  params: CreateLinkParams,
): Promise<CreatedLink> {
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
export async function createPaymentLinkForCustomer(customerId: number, amount: number) {
  const settings = await getSettings();
  const gateway = resolveGateway(settings.currency);
  if (!gatewayConfigured(gateway)) {
    throw new HttpError(503, NOT_SET_UP_MESSAGE);
  }
  const value = round2(amount);

  const { linkId, customer } = await prisma.$transaction(async (tx) => {
    if (!(await lockRow(tx, 'customers', BigInt(customerId)))) {
      throw notFound('customer');
    }
    const found = await tx.customer.findUnique({ where: { id: BigInt(customerId) } });
    if (!found) throw notFound('customer');

    const balance = await customerBalance(tx, BigInt(customerId));
    if (value > balance) {
      throw new HttpError(400, balance === 0
        ? 'This customer has no outstanding balance to pay.'
        : `Payment link cannot be more than the outstanding balance (${balance.toFixed(2)}).`);
    }

    // Only the newest link stays live (see idempotency note at top).
    await tx.paymentLink.updateMany({
      where: { customerId: BigInt(customerId), status: 'pending' },
      data: { status: 'expired' },
    });
    const link = await tx.paymentLink.create({
      data: {
        customerId: BigInt(customerId),
        gateway,
        amount: value,
        currency: settings.currency,
        status: 'pending',
      },
    });
    return {
      linkId: Number(link.id),
      customer: { id: Number(found.id), name: found.name, phone: found.phone },
    };
  });

  let created: CreatedLink;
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
    await prisma.paymentLink
      .update({ where: { id: BigInt(linkId) }, data: { status: 'failed' } })
      .catch(() => undefined);
    const detail =
      err instanceof Error
        ? (err as { code?: string }).code || err.message
        : String(err);
    console.error(`Payment gateway (${gateway}) link creation failed:`, detail);
    throw new HttpError(502, 'The payment gateway could not create a link. Please try again.');
  }

  const updated = await prisma.paymentLink.update({
    where: { id: BigInt(linkId) },
    data: { gatewayRef: created.ref, url: created.url },
  });
  return mapPaymentLink(updated);
}

export async function listPaymentLinks(customerId: number) {
  const customer = await prisma.customer.findUnique({
    where: { id: BigInt(customerId) },
  });
  if (!customer) throw notFound('customer');
  const rows = await prisma.paymentLink.findMany({
    where: { customerId: BigInt(customerId) },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 20,
  });
  return rows.map(mapPaymentLink);
}

export interface PaidLinkEvent {
  gateway: Gateway;
  gatewayRef: string | null;
  paymentLinkId: number | null;
  amountMinor: number | null;
  currency: string | null;
}

export interface ApplyResult {
  applied: boolean;
  reason: string;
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
export async function applyPaidPaymentLink({
  gateway, gatewayRef, paymentLinkId, amountMinor, currency,
}: PaidLinkEvent): Promise<ApplyResult> {
  return prisma.$transaction(async (tx) => {
    // Find the link first (by id from gateway metadata, else by the
    // gateway's own reference), then lock its row before judging it.
    const found = paymentLinkId
      ? await tx.paymentLink.findUnique({ where: { id: BigInt(paymentLinkId) } })
      : gatewayRef
        ? await tx.paymentLink.findFirst({ where: { gateway, gatewayRef } })
        : null;
    if (!found) {
      console.error(`Payment webhook for unknown link (gateway ${gateway}) — ignored.`);
      return { applied: false, reason: 'unknown-link' };
    }
    await lockRow(tx, 'payment_links', found.id);
    const link = await tx.paymentLink.findUnique({ where: { id: found.id } });
    if (!link) return { applied: false, reason: 'unknown-link' };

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

    if (!(await lockRow(tx, 'customers', link.customerId))) {
      return { applied: false, reason: 'customer-gone' };
    }

    const balance = await customerBalance(tx, link.customerId);
    const value = round2(Number(link.amount));
    if (value > balance) {
      console.error(
        `Online payment for link ${link.id} exceeds current balance — not applied, needs manual review.`,
      );
      return { applied: false, reason: 'over-balance' };
    }

    const entry = await tx.creditEntry.create({
      data: {
        customerId: link.customerId,
        entryType: 'payment',
        entryDate: dateOnly(todayISO()),
        amount: value,
        paymentMethod: gateway === 'stripe' ? 'Card' : 'UPI / Online',
        note: 'Online payment',
      },
    });
    await tx.paymentLink.update({
      where: { id: link.id },
      data: {
        status: 'paid',
        creditEntryId: entry.id,
        paidAt: new Date(),
        gatewayRef: link.gatewayRef ?? gatewayRef,
      },
    });
    return { applied: true, reason: 'paid' };
  });
}
