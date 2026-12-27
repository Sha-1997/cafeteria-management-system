// Small helpers shared by the resource routes.

import { Prisma } from '@prisma/client';
import type { Request } from 'express';
import { HttpError, guard, notFound } from '../utils/httpError.js';
import {
  parseId, validateAmount, validateDate, validateNote, validatePaymentMethod,
} from '../utils/validation.js';

/** Validate a :id route parameter; 404 when it is not a valid id. */
export function idParam(req: Request, label: string): number {
  const id = parseId(req.params.id);
  if (id === null) throw notFound(label);
  return id;
}

/** Return the row, or throw a clean 404 when it does not exist. */
export function mustFind<T>(row: T | null, label: string): T {
  if (row === null) throw notFound(label);
  return row;
}

export interface MoneyEntryInput {
  date: unknown;
  amount: unknown;
  paymentMethod?: unknown;
  note?: unknown;
}

/** Date + amount + payment method + note — the common money-entry rules. */
export function guardMoneyEntry({ date, amount, paymentMethod = 'Cash', note }: MoneyEntryInput): void {
  guard(validateDate(date));
  guard(validateAmount(amount));
  guard(validatePaymentMethod(paymentMethod));
  guard(validateNote(note));
}

export function cleanNote(note: unknown): string {
  return String(note ?? '').trim();
}

/** Turn a Prisma unique-constraint error into a clean message. */
export function duplicateNameError(err: unknown, label: string): HttpError | null {
  if (
    err instanceof Prisma.PrismaClientKnownRequestError &&
    err.code === 'P2002'
  ) {
    return new HttpError(409, `A ${label} with this name already exists.`);
  }
  return null;
}

/** 'YYYY-MM-DD' (client format) -> Date for a Prisma @db.Date column. */
export function dateOnly(iso: string): Date {
  return new Date(`${iso}T00:00:00.000Z`);
}
