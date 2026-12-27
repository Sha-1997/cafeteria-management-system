// Shared shapes for the payment gateway integrations.

import type { Currency } from '../../types.js';

export interface LinkCustomer {
  id: number;
  name: string;
  phone: string;
}

export interface CreateLinkParams {
  amountMinor: number;
  currency: Currency;
  customer: LinkCustomer;
  cafeteriaName: string;
  paymentLinkId: number;
  successUrl: string;
  cancelUrl: string;
}

export interface CreatedLink {
  ref: string;
  url: string;
}
