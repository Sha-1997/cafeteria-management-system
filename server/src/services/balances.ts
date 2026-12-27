// Balance calculations shared by credit entries and payment links.
// Balance = SUM(credit given) - SUM(payments received).

import type { DbClient } from '../db/prisma.js';
import { round2 } from '../utils/validation.js';

export async function customerBalance(
  db: DbClient,
  customerId: bigint,
  excludeEntryId?: bigint,
): Promise<number> {
  const grouped = await db.creditEntry.groupBy({
    by: ['entryType'],
    where: {
      customerId,
      ...(excludeEntryId !== undefined ? { id: { not: excludeEntryId } } : {}),
    },
    _sum: { amount: true },
  });
  let balance = 0;
  for (const row of grouped) {
    const total = Number(row._sum.amount ?? 0);
    balance += row.entryType === 'credit' ? total : -total;
  }
  return round2(balance);
}
