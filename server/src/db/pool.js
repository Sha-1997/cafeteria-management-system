// MySQL connection pool (mysql2/promise).
// Every query in this project uses "?" placeholders with a values array,
// so user input is never pasted into SQL text (prevents SQL injection).

import mysql from 'mysql2/promise';
import { config } from '../config.js';

export const pool = mysql.createPool({
  host: config.db.host,
  port: config.db.port,
  user: config.db.user,
  password: config.db.password,
  database: config.db.database,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  // Return DATE columns as 'YYYY-MM-DD' strings (the client's format)
  // instead of JavaScript Date objects.
  dateStrings: true,
  charset: 'utf8mb4',
});

/** Run a query and return just the rows. */
export async function query(sql, params = []) {
  const [rows] = await pool.execute(sql, params);
  return rows;
}

/**
 * Run several queries as one transaction: either all of them save,
 * or none of them do. Used wherever a balance check and a write must
 * happen together (e.g. a customer payment capped at their balance).
 * The callback receives a connection with .execute(sql, params).
 */
export async function withTransaction(work) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

/** Check the database is reachable; clear message + exit if not. */
export async function checkDatabaseConnection() {
  try {
    await pool.query('SELECT 1');
  } catch (err) {
    console.error(
      `\nCould not connect to MySQL at ${config.db.host}:${config.db.port} ` +
        `(database "${config.db.database}", user "${config.db.user}").\n` +
        'Check that MySQL is running, the database exists, and the DB_* ' +
        'values in server/.env are correct.\n' +
        `MySQL said: ${err.code || err.message}\n`,
    );
    process.exit(1);
  }
}
