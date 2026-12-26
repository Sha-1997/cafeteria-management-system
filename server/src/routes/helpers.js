// Small helpers shared by the resource routes.

import { query } from '../db/pool.js';
import { HttpError, guard, notFound } from '../utils/httpError.js';
import {
  parseId, validateAmount, validateDate, validateNote, validatePaymentMethod,
} from '../utils/validation.js';

/** Validate a :id route parameter; 404 when it is not a valid id. */
export function idParam(req, label) {
  const id = parseId(req.params.id);
  if (id === null) throw notFound(label);
  return id;
}

/** Fetch one row by id or throw a clean 404. Table is always a literal. */
export async function findById(table, id, label, connection = null) {
  const sql = `SELECT * FROM ${table} WHERE id = ?`;
  const rows = connection
    ? (await connection.execute(sql, [id]))[0]
    : await query(sql, [id]);
  if (rows.length === 0) throw notFound(label);
  return rows[0];
}

/** Date + amount + payment method + note — the common money-entry rules. */
export function guardMoneyEntry({ date, amount, paymentMethod = 'Cash', note }) {
  guard(validateDate(date));
  guard(validateAmount(amount));
  guard(validatePaymentMethod(paymentMethod));
  guard(validateNote(note));
}

export function cleanNote(note) {
  return String(note ?? '').trim();
}

/** Turn a MySQL duplicate-name error into a clean message. */
export function duplicateNameError(err, label) {
  if (err && err.code === 'ER_DUP_ENTRY') {
    return new HttpError(409, `A ${label} with this name already exists.`);
  }
  return null;
}
