// Razorpay gateway (India / INR — UPI, cards, netbanking).
//
// We use Razorpay Payment Links: Razorpay hosts the payment page, so no
// card/UPI details touch our server. The customer pays on Razorpay's
// page; Razorpay then calls our webhook, and only that verified webhook
// marks the payment as received in the books.

import crypto from 'node:crypto';
import Razorpay from 'razorpay';
import { config } from '../../config.js';
import type { CreateLinkParams, CreatedLink } from './types.js';

let client: Razorpay | null = null;

export function getRazorpayClient(): Razorpay | null {
  const { keyId, keySecret } = config.payments.razorpay;
  if (!keyId || !keySecret) return null;
  if (!client) client = new Razorpay({ key_id: keyId, key_secret: keySecret });
  return client;
}

/**
 * Create a Razorpay Payment Link for one credit payment.
 * amountMinor is in paise (INR x 100). `razorpayClient` is injectable so
 * tests can pass a fake instead of calling the real Razorpay API.
 * Returns { ref, url }.
 */
export async function createRazorpayLink(
  { amountMinor, currency, customer, cafeteriaName, paymentLinkId, successUrl }: CreateLinkParams,
  razorpayClient: Razorpay | null = getRazorpayClient(),
): Promise<CreatedLink> {
  if (!razorpayClient) throw new Error('Razorpay is not configured');
  const link = await razorpayClient.paymentLink.create({
    amount: amountMinor,
    currency,
    accept_partial: false,
    description: `Credit payment — ${cafeteriaName}`,
    customer: {
      name: customer.name,
      ...(customer.phone ? { contact: customer.phone.replace(/[\s-]/g, '') } : {}),
    },
    notify: { sms: false, email: false },
    reminder_enable: false,
    notes: {
      customerId: String(customer.id),
      paymentLinkId: String(paymentLinkId),
    },
    callback_url: successUrl,
    callback_method: 'get',
  });
  return { ref: link.id, url: link.short_url };
}

/**
 * Verify a Razorpay webhook signature: HMAC-SHA256 of the raw body with
 * the webhook secret, compared in constant time. Returns true/false —
 * callers must not change any state when it returns false.
 */
export function verifyRazorpaySignature(
  rawBody: Buffer,
  signature: string | string[] | undefined,
  secret: string,
): boolean {
  if (!secret || !signature || Array.isArray(signature)) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const given = Buffer.from(String(signature), 'utf8');
  const wanted = Buffer.from(expected, 'utf8');
  return given.length === wanted.length && crypto.timingSafeEqual(given, wanted);
}
