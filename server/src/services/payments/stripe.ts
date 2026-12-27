// Stripe gateway (UAE / AED — cards, Apple Pay).
//
// We use Stripe Checkout Sessions: Stripe hosts the payment page, so card
// details never touch our server (no PCI burden). The customer pays on
// Stripe's page; Stripe then calls our webhook, and only that verified
// webhook marks the payment as received in the books.

import Stripe from 'stripe';
import { config } from '../../config.js';
import type { CreateLinkParams, CreatedLink } from './types.js';

let client: Stripe | null = null;

export function getStripeClient(): Stripe | null {
  if (!config.payments.stripe.secretKey) return null;
  if (!client) client = new Stripe(config.payments.stripe.secretKey);
  return client;
}

/**
 * Create a hosted Checkout Session for one credit payment.
 * amountMinor is in fils (AED x 100). `stripeClient` is injectable so
 * tests can pass a fake instead of calling the real Stripe API.
 * Returns { ref, url }.
 */
export async function createStripeLink(
  { amountMinor, currency, customer, cafeteriaName, paymentLinkId, successUrl, cancelUrl }: CreateLinkParams,
  stripeClient: Stripe | null = getStripeClient(),
): Promise<CreatedLink> {
  if (!stripeClient) throw new Error('Stripe is not configured');
  const metadata = {
    customerId: String(customer.id),
    paymentLinkId: String(paymentLinkId),
  };
  // No payment_method_types: current Stripe API rejects it on Checkout
  // Sessions. Enabled payment methods (card, Apple Pay, ...) are managed
  // in the Stripe Dashboard settings (automatic payment methods).
  const session = await stripeClient.checkout.sessions.create({
    mode: 'payment',
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: currency.toLowerCase(),
          unit_amount: amountMinor,
          product_data: {
            name: `Credit payment — ${cafeteriaName}`,
            description: `Payment towards ${customer.name}'s cafeteria credit balance`,
          },
        },
      },
    ],
    metadata,
    payment_intent_data: { metadata },
    success_url: successUrl,
    cancel_url: cancelUrl,
  });
  return { ref: session.id, url: session.url ?? '' };
}

/**
 * Verify a Stripe webhook signature and return the parsed event.
 * Throws if the signature does not match — callers must not change any
 * state in that case. The raw (unparsed) request body is required.
 */
export function verifyStripeEvent(
  rawBody: Buffer,
  signature: string | string[] | undefined,
  stripeClient: Stripe | null = getStripeClient(),
): Stripe.Event {
  const secret = config.payments.stripe.webhookSecret;
  if (!secret) throw new Error('STRIPE_WEBHOOK_SECRET is not set');
  // constructEvent only needs the webhook secret; a dummy API key is fine
  // if the secret key is not configured yet.
  const stripe = stripeClient || new Stripe('sk_test_webhook_verification_only');
  return stripe.webhooks.constructEvent(rawBody, signature as string, secret);
}
