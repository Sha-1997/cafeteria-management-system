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

await pool.query(
  `INSERT INTO settings (id, cafeteria_name, currency) VALUES (1, 'My Cafeteria', 'AED')
   ON DUPLICATE KEY UPDATE id = id`,
);

console.log('Database tables are ready.');
await pool.end();
