# Cafeteria Management — Server (API)

Node.js + Express + TypeScript + Prisma ORM + MySQL backend for the
Cafeteria Management System. All database access goes through Prisma
models; the schema lives in `prisma/schema.prisma` and maps onto the
existing snake_case tables/columns, so an existing database keeps
working unchanged.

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
- **All queries are parameterized by Prisma** — no user input is ever
  pasted into SQL text (SQL-injection safe). The only raw SQL is
  `SELECT ... FOR UPDATE` row locking inside transactions (fixed table
  names, bound id parameter) and the first-user `GET_LOCK`.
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

MySQL 8 (or MariaDB 10.4+), accessed through Prisma with the
`DATABASE_URL` connection string in `.env`
(`mysql://USER:PASSWORD@HOST:PORT/DATABASE`). Money is
`DECIMAL(12,2)`, quantities `DECIMAL(12,3)`; the API returns them as
plain numbers, and ids as numbers (Prisma `BigInt`/`Decimal` are
converted in `src/services/stateService.ts`). Tables (see
`prisma/schema.prisma`):

`users`, `settings`, `sales`, `customers`, `credit_entries`,
`expenses`, `suppliers`, `purchases`, `supplier_payments`,
`stock_items`, `stock_adjustments`, `payment_links` — with foreign keys, indexes on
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
├── prisma/
│   └── schema.prisma       Database schema (Prisma, MySQL)
├── tsconfig.json           TypeScript (strict)
└── src/
    ├── index.ts            Entry point (checks DB, then listens)
    ├── app.ts              Express app: helmet, CORS, routes, errors
    ├── config.ts           Environment config, fails fast if missing
    ├── types.ts            Shared types + Express req.user
    ├── db/
    │   ├── prisma.ts       PrismaClient singleton + row locking
    │   ├── ensureSettings.ts  Last step of npm run migrate
    │   └── seed.ts         npm run seed — sample data (only if empty)
    ├── middleware/
    │   └── auth.ts         JWT cookie, requireAuth, requireOwner
    ├── routes/             auth, sales, customers, expenses, suppliers,
    │                       purchases, stock, settings, webhooks (+ helpers)
    ├── services/
    │   ├── stateService.ts Prisma rows -> client data shape, GET /api/state
    │   ├── balances.ts     Customer balance calculation
    │   ├── sampleData.ts   Sample data insert / clear
    │   └── payments/       Stripe / Razorpay payment links + webhooks
    └── utils/
        ├── validation.ts   Server-side validation rules
        └── httpError.ts    Clean HTTP errors

Commands: `npm run dev` (tsx watch), `npm run build`
(`prisma generate` + `tsc` → `dist/`), `npm start` (compiled server),
`npm run migrate` (`prisma generate` + `prisma db push` + settings row;
safe on an existing database — creates what's missing, keeps data),
`npm run seed`.
```

## Production notes

- Set `NODE_ENV=production`, a strong `JWT_SECRET`, and
  `CLIENT_ORIGIN` to your real client address; serve over HTTPS
  (the login cookie becomes `Secure` automatically).
- Run `npm run build` then `npm start` (or a process manager such as
  PM2) behind a reverse proxy. Back up the MySQL database regularly — it now holds
  the only copy of the books.

## Online payments (Stripe / Razorpay)

Collect credit payments from customers through hosted payment links —
Stripe Checkout for AED, Razorpay Payment Links for INR (chosen by the
settings currency, or forced with `PAYMENT_GATEWAY=stripe|razorpay`).
Partial amounts are allowed, up to the customer's outstanding balance.
Card/UPI details never touch this server.

Flow: `POST /api/customers/:id/payment-link` {amount} (owner+cashier)
validates the amount against the live balance in a transaction, expires
the customer's older pending links, stores a `payment_links` row, and
returns the gateway URL. The payment enters the books **only** when the
gateway webhook confirms it:

- `POST /api/webhooks/stripe` — verifies the `Stripe-Signature` header
  with `STRIPE_WEBHOOK_SECRET` over the raw body; handles
  `checkout.session.completed`.
- `POST /api/webhooks/razorpay` — verifies the `X-Razorpay-Signature`
  HMAC with `RAZORPAY_WEBHOOK_SECRET`; handles `payment_link.paid`.

Bad signature → 400, no state change. A verified paid event is applied
in one transaction (link row locked): duplicate deliveries are no-ops,
amount/currency mismatches and payments that now exceed the balance
are not applied and are logged for manual review. The credit payment
entry is recorded as method `Card` (Stripe) or `UPI / Online`
(Razorpay) with note "Online payment".

Setup: put the keys in `server/.env` (see `.env.example` — Stripe test
keys from dashboard.stripe.com → Developers → API keys; Razorpay test
keys from dashboard.razorpay.com → Settings → API Keys, Test Mode) and
register the webhook URL above in the gateway dashboard, copying its
signing secret into `.env`. Webhooks require a public HTTPS URL; for
local testing use a tunnel such as `ngrok http 5000`. Without keys the
payment-link endpoint returns a clean 503 and everything else keeps
working. `GET /api/settings/payment-status` (owner) reports the setup
state without exposing secrets. `GET /api/customers/:id/payment-links`
lists a customer's recent links; they are also included in
`/api/state` as `paymentLinks`.

Supplier payments are deliberately not gateway payouts (they need
supplier bank/KYC payout rails, and a business cannot charge its own
card through its own gateway account to pay a supplier). Instead a
supplier can carry their own `payment_link` (plus a `payout_note` for
UPI/bank details): the client opens that link for online payment,
then the payment is recorded in Purchases, partial amounts included.
