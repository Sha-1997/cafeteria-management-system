// Prisma client (MySQL) — single shared instance for the whole server.
//
// All database access goes through Prisma models (parameterized by the
// ORM, so user input is never pasted into SQL text). The one deliberate
// exception is row locking: balance-cap flows run inside an interactive
// transaction and lock the parent row with SELECT ... FOR UPDATE (via
// $queryRaw with a fixed table name from the union type below), exactly
// like the previous raw-SQL version, so two simultaneous payments cannot
// both slip past a balance check.

import { Prisma, PrismaClient } from '@prisma/client';
import { config } from '../config.js';

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma: PrismaClient =
  globalForPrisma.prisma ?? new PrismaClient();

if (!config.isProduction) globalForPrisma.prisma = prisma;

/** Either the top-level client or an interactive-transaction client. */
export type DbClient = PrismaClient | Prisma.TransactionClient;

/** Tables whose rows get locked inside balance-check transactions. */
export type LockableTable =
  | 'customers'
  | 'credit_entries'
  | 'purchases'
  | 'stock_items'
  | 'stock_adjustments'
  | 'payment_links';

/**
 * Lock one row FOR UPDATE inside a transaction. Returns true when the
 * row exists. The table name always comes from the fixed union above,
 * never from user input; the id is a bound parameter.
 */
export async function lockRow(
  tx: Prisma.TransactionClient,
  table: LockableTable,
  id: bigint,
): Promise<boolean> {
  const rows = await tx.$queryRaw<Array<{ id: bigint }>>(
    Prisma.sql`SELECT id FROM ${Prisma.raw(table)} WHERE id = ${id} FOR UPDATE`,
  );
  return rows.length > 0;
}

/** Check the database is reachable; clear message + exit if not. */
export async function checkDatabaseConnection(): Promise<void> {
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch (err) {
    const code =
      err instanceof Error ? (err as { code?: string }).code || err.message : String(err);
    console.error(
      `\nCould not connect to MySQL at ${config.db.host}:${config.db.port} ` +
        `(database "${config.db.database}", user "${config.db.user}").\n` +
        'Check that MySQL is running, the database exists, and the ' +
        'DATABASE_URL value in server/.env is correct.\n' +
        `MySQL/Prisma said: ${code}\n`,
    );
    process.exit(1);
  }
}
