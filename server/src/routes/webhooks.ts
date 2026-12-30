// Payment gateway webhooks — the ONLY place an online payment enters
// the books. These routes have no login cookie; instead every request
// must carry a valid gateway signature over the raw body:
//
//   POST /api/webhooks/stripe    Stripe-Signature header
//   POST /api/webhooks/razorpay  X-Razorpay-Signature header
//
// Bad signature -> 400 and nothing changes. A verified "paid" event is
// applied idempotently by applyPaidPaymentLink (duplicate deliveries are
// no-ops). Payloads are never logged in full (they contain customer
// details); only link ids and outcomes are logged.

import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { config } from '../config.js';
import { applyPaidPaymentLink } from '../services/payments/index.js';
import { verifyRazorpaySignature } from '../services/payments/razorpay.js';
import { verifyStripeEvent } from '../services/payments/stripe.js';
import { asyncHandler } from '../utils/httpError.js';
import { parseId } from '../utils/validation.js';

const router = Router();
router.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: true, validate: { xForwardedForHeader: false } }));

router.post('/stripe', asyncHandler(async (req, res) => {
  if (!config.payments.stripe.webhookSecret) {
    return res.status(503).json({ error: 'Stripe webhooks are not set up yet.' });
  }
  let event;
  try {
    event = verifyStripeEvent(req.body as Buffer, req.headers['stripe-signature']);
  } catch {
    return res.status(400).json({ error: 'Invalid webhook signature.' });
  }

  if (event.type !== 'checkout.session.completed') {
    return res.json({ received: true, ignored: true });
  }
  const session = event.data.object;
  if (session.payment_status !== 'paid') {
    return res.json({ received: true, ignored: true });
  }
  const result = await applyPaidPaymentLink({
    gateway: 'stripe',
    gatewayRef: session.id,
    paymentLinkId: parseId(session.metadata?.paymentLinkId),
    amountMinor: session.amount_total,
    currency: session.currency,
  });
  return res.json({ received: true, ...result });
}));

interface RazorpayWebhookEvent {
  event?: string;
  payload?: {
    payment_link?: {
      entity?: {
        id?: string;
        amount?: number;
        currency?: string;
        notes?: { paymentLinkId?: string };
      };
    };
  };
}

router.post('/razorpay', asyncHandler(async (req, res) => {
  const secret = config.payments.razorpay.webhookSecret;
  if (!secret) {
    return res.status(503).json({ error: 'Razorpay webhooks are not set up yet.' });
  }
  const signature = req.headers['x-razorpay-signature'];
  if (!verifyRazorpaySignature(req.body as Buffer, signature, secret)) {
    return res.status(400).json({ error: 'Invalid webhook signature.' });
  }

  let event: RazorpayWebhookEvent;
  try {
    event = JSON.parse((req.body as Buffer).toString('utf8')) as RazorpayWebhookEvent;
  } catch {
    return res.status(400).json({ error: 'Invalid webhook payload.' });
  }
  if (event.event !== 'payment_link.paid') {
    return res.json({ received: true, ignored: true });
  }
  const entity = event.payload?.payment_link?.entity ?? {};
  const result = await applyPaidPaymentLink({
    gateway: 'razorpay',
    gatewayRef: entity.id ?? null,
    paymentLinkId: parseId(entity.notes?.paymentLinkId),
    amountMinor: entity.amount ?? null,
    currency: entity.currency ?? null,
  });
  return res.json({ received: true, ...result });
}));

export default router;
