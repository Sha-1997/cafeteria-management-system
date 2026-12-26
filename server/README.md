# Cafeteria Management — Server (API)

Node.js + Express + MySQL backend for the Cafeteria Management System.
Raw SQL with parameterized queries (mysql2/promise) — no ORM, so every
query is readable in the route files.

## Security

- **Login with roles** — `owner` (everything) and `cashier` (add
  sales/credit/expenses/purchases/stock, edit, view; **cannot** delete
  records, change settings, manage users, or clear data). Roles are
  enforced on the server on every route.
- **First-run registration only** — when no users exist, the first
  account created becomes the owner; after that registration is closed
  and the owner creates further accounts from Settings.
- **Passwords** stored only as bcrypt hashes (12 rounds).
- **Session** is a JWT in an **httpOnly cookie** (JavaScript cannot
  read it), `SameSite=Lax`, `Secure` in production, 7-day expiry.
- **Rate limiting** on login/register (20 attempts / 15 min / IP).
- **helmet** security headers; **CORS** restricted to `CLIENT_ORIGIN`
  with credentials; JSON body limited to 100 KB.
- **All SQL is parameterized** (`?` placeholders) — no user input is
  ever pasted into SQL text (SQL-injection safe).
- **Server-side validation** mirrors the client rules: amount > 0,
  max 2 decimals, max 1,000,000; no future dates; category / payment
  method / unit / reason allow-lists; name, phone, note length checks.
- **Balance protection in transactions** — a customer payment cannot
  exceed their balance and a supplier payment cannot exceed what is
  payable; the check and the insert happen together with the row
  locked (`SELECT ... FOR UPDATE`), so balances never go negative.
- **Clean errors** — clients only ever see a short message; stack
  traces and database details stay in the server log.
- **Secrets** live in `.env` (git-ignored). `.env.example` has
  placeholders only. The server refuses to start with a weak
  `JWT_SECRET`.

## Database

MySQL 8 (or MariaDB 10.4+). Money is `DECIMAL(12,2)`, quantities
`DECIMAL(12,3)`. Tables (see `src/db/schema.sql`):

`users`, `settings`, `sales`, `customers`, `credit_entries`,
`expenses`, `suppliers`, `purchases`, `supplier_payments`,
`stock_items`, `stock_adjustments` — with foreign keys, indexes on
date/customer/supplier columns, and `created_at`/`updated_at` audit
timestamps on every table.

Accounting rules are identical to the client (see root README):
credit given is not a sale; Cash in Hand = (Sales + Credit collected)
− (Expenses + Paid to suppliers); the ledger always reconciles.

## API

All routes are under `/api`. Everything except health and auth
requires the login cookie. 🔒 = owner only.

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Server check |
| GET | `/api/auth/status` | `{ needsSetup, user }` for the login page |
| POST | `/api/auth/register` | Create the first (owner) account — first run only |
| POST | `/api/auth/login` | Log in (sets cookie) |
| POST | `/api/auth/logout` | Log out (clears cookie) |
| GET | `/api/auth/me` | Current user |
| GET / POST | `/api/auth/users` 🔒 | List / create users |
| GET | `/api/state` | Full app state in the client's data shape |
| POST / PUT / DELETE 🔒 | `/api/sales`, `/api/sales/:id` | Sales entries |
| POST / PUT / DELETE 🔒 | `/api/customers`, `/api/customers/:id` | Credit customers |
| POST | `/api/customers/:id/entries` | Give credit / receive payment |
| DELETE 🔒 | `/api/customers/entries/:entryId` | Delete a credit/payment entry |
| POST / PUT / DELETE 🔒 | `/api/expenses`, `/api/expenses/:id` | Expenses |
| POST / PUT / DELETE 🔒 | `/api/suppliers`, `/api/suppliers/:id` | Suppliers |
| POST / PUT / DELETE 🔒 | `/api/purchases`, `/api/purchases/:id` | Purchases |
| POST | `/api/purchases/:id/payments` | Pay a supplier against a purchase |
| DELETE 🔒 | `/api/purchases/payments/:paymentId` | Delete a supplier payment |
| POST / PUT / DELETE 🔒 | `/api/stock`, `/api/stock/:id` | Stock items |
| POST | `/api/stock/:id/adjustments` | Add / use stock with a reason |
| DELETE 🔒 | `/api/stock/adjustments/:adjustmentId` | Undo a stock adjustment |
| PUT 🔒 | `/api/settings` | Cafeteria name + currency |
| POST 🔒 | `/api/settings/clear-data` | Delete all business data |
| POST 🔒 | `/api/settings/load-sample` | Replace data with sample data |

## Setup (Windows)

See the root `README.md` for the full step-by-step (MySQL install,
database creation, `.env`, migrate, seed, run server + client).

## Structure

```
server/
├── .env.example            Copy to .env and fill in (never commit .env)
├── package.json
└── src/
    ├── index.js            Entry point (checks DB, then listens)
    ├── app.js              Express app: helmet, CORS, routes, errors
    ├── config.js           Environment config, fails fast if missing
    ├── db/
    │   ├── pool.js         MySQL pool + transaction helper
    │   ├── schema.sql      Table definitions
    │   ├── migrate.js      npm run migrate — create tables
    │   └── seed.js         npm run seed — sample data (only if empty)
    ├── middleware/
    │   └── auth.js         JWT cookie, requireAuth, requireOwner
    ├── routes/             auth, sales, customers, expenses, suppliers,
    │                       purchases, stock, settings (+ helpers)
    ├── services/
    │   ├── stateService.js DB rows -> client data shape, GET /api/state
    │   └── sampleData.js   Sample data insert / clear
    └── utils/
        ├── validation.js   Server-side validation rules
        └── httpError.js    Clean HTTP errors
```

## Production notes

- Set `NODE_ENV=production`, a strong `JWT_SECRET`, and
  `CLIENT_ORIGIN` to your real client address; serve over HTTPS
  (the login cookie becomes `Secure` automatically).
- Run `npm start` (or a process manager such as PM2) behind a
  reverse proxy. Back up the MySQL database regularly — it now holds
  the only copy of the books.
