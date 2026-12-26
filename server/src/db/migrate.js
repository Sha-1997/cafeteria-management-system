// Create the database tables (npm run migrate).
// Safe to run again: every CREATE TABLE uses IF NOT EXISTS, and the
// default settings row is only inserted when missing.
// The database itself must already exist (see README setup steps).

import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { checkDatabaseConnection, pool } from './pool.js';

const schemaPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'schema.sql');

await checkDatabaseConnection();

const schema = await readFile(schemaPath, 'utf8');
const statements = schema
  .split(/;\s*\n/)
  .map((statement) => statement.trim())
  .filter((statement) => statement && !statement.startsWith('--') || statement.includes('CREATE TABLE'));

for (const statement of statements) {
  // Strip leading comment lines so MySQL receives a clean statement.
  const sql = statement
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .trim();
  if (sql) await pool.query(sql);
}

// Columns added after the first release: add them to databases that
// already have the suppliers table (CREATE TABLE IF NOT EXISTS above
// only covers brand-new databases). Safe to run repeatedly.
const supplierColumns = [
  ['payment_link', "VARCHAR(500) NOT NULL DEFAULT ''"],
  ['payout_note', "VARCHAR(200) NOT NULL DEFAULT ''"],
];
for (const [column, definition] of supplierColumns) {
  const [rows] = await pool.query(
    `SELECT COUNT(*) AS found FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'suppliers'
       AND COLUMN_NAME = ?`,
    [column],
  );
  if (rows[0].found === 0) {
    await pool.query(`ALTER TABLE suppliers ADD COLUMN ${column} ${definition}`);
    console.log(`Added suppliers.${column} column.`);
  }
}

await pool.query(
  `INSERT INTO settings (id, cafeteria_name, currency) VALUES (1, 'My Cafeteria', 'AED')
   ON DUPLICATE KEY UPDATE id = id`,
);

console.log('Database tables are ready.');
await pool.end();
