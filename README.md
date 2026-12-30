# Cafeteria Management System

A full-stack mini ERP for a cafeteria: daily sales, credit customers,
expenses, purchases & suppliers, inventory, a cash ledger, and
daily / weekly / monthly / yearly reports — with proper, reconciling
accounting, login with owner/cashier roles, and a MySQL database so
the same data is available on every device.

- **Client** — React + TypeScript + Tailwind CSS (Vite), in `client/`
- **Server** — Node.js + Express + TypeScript + Prisma ORM + MySQL,
  in `server/`

## Features

- **Dashboard** — Today / Week / Month / Year / All Time / Custom
  periods, stat cards, sales-vs-expenses chart, credit customers,
  expense details by category, recent transactions, low-stock alerts
- **Sales, Credit, Expenses** — add/edit/delete with payment methods
  (Cash / Card / Bank Transfer / UPI-Online), period and search
  filters; customer payments capped at their balance
- **Purchases & Suppliers** — purchase entries with paid/unpaid
  status, supplier payable balances, payments against specific
  purchases
- **Inventory** — stock items with units, add/use stock with reasons,
  low-stock highlighting and alerts
- **Ledger** — every transaction with running cash balance
- **Reports** — Daily / Weekly / Monthly / Yearly / Custom summaries,
  category and payment-method breakdowns, top credit customers,
  CSV export (summary + ledger) and print
- **Online payments** — send credit customers a card/UPI payment link
  (Stripe for AED, Razorpay for INR, partial amounts allowed); paid
  links are recorded automatically via verified webhooks
- **Login & roles** — owner (everything) and cashier (add + view,
  cannot delete or change settings), enforced on the server
- **Settings** — cafeteria name, currency (AED/INR), user management,
  sample data, clear all data

## Accounting

Defined once and used everywhere, so all figures reconcile:
Cash in Hand = (Sales + Credit collected) − (Expenses + Paid to
suppliers). Credit given is **not** counted as a sale (no
double-counting), the ledger's final balance always equals Cash in
Hand, and balances can never go negative. Full definitions are in
`client/README.md`.

## Setup on a Windows laptop (step by step)

You need [Node.js](https://nodejs.org) (LTS) and MySQL.

### 1. Install MySQL

Either option works:

- **XAMPP** (easiest): install from https://www.apachefriends.org,
  open the XAMPP Control Panel and **Start** MySQL.
- **MySQL Installer**: install "MySQL Server" from
  https://dev.mysql.com/downloads/installer/ and remember the root
  password you set.

### 2. Create the database

Open a terminal and run (XAMPP users: the `mysql` command is in
`C:\xampp\mysql\bin`, or use the "Shell" button in XAMPP):

```
mysql -u root -p
```

Enter your MySQL password (XAMPP default: just press Enter — no
password), then:

```sql
CREATE DATABASE cafeteria_management;
EXIT;
```

### 3. Configure the server

In the `server` folder, copy `.env.example` to a new file named
`.env` and fill in your values:

```
PORT=5000
NODE_ENV=development
CLIENT_ORIGIN=http://localhost:5173
JWT_SECRET=<a long random secret, at least 32 characters>
DATABASE_URL="mysql://root:yourpassword@localhost:3306/cafeteria_management"
```

`DATABASE_URL` is the Prisma/MySQL connection string:
`mysql://USER:PASSWORD@HOST:PORT/DATABASE`. XAMPP's default root has
no password, so it would be
`mysql://root:@localhost:3306/cafeteria_management`. If your password
contains special characters (`@`, `#`, `/`, …), URL-encode them.

Generate a secret with:

```
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

⚠️ Never commit or share the real `.env` file — it contains your
database password and login secret. It is already in `.gitignore`.

### 4. Create tables (and optional sample data)

```
cd server
npm install
npm run migrate
npm run seed        (optional — sample data, only if the books are empty)
```

`npm run migrate` runs `prisma generate` + `prisma db push`: it
creates any missing tables/columns from `server/prisma/schema.prisma`
and leaves existing data untouched, so it is safe to run again on a
database that already has your books.

### 5. Run the server

```
npm run dev
```

You should see: `Cafeteria Management API running at
http://localhost:5000`. Leave this terminal open.

### 6. Run the client (second terminal)

```
cd client
npm install
npm run dev
```

Open **http://localhost:5173**. The first time, it asks you to
**create the owner account** (your name, email, password). After
that, it is a normal login page. To add a cashier, log in as owner
and go to **Settings → Users**.

To stop either server, press `Ctrl + C` in its terminal.

## Security summary

bcrypt password hashing · JWT in an httpOnly cookie (SameSite=Lax,
Secure in production) · first-run-only registration · owner/cashier
roles enforced server-side · rate-limited login · helmet headers ·
CORS locked to the client origin · Prisma ORM (parameterized
queries only) ·
server-side validation mirroring the client · balance checks inside
database transactions · clean error messages (no stack traces) ·
secrets only in `.env`. Details in `server/README.md`.

## Structure

```
cafeteria-management-system/
├── client/    React + TypeScript + Tailwind CSS frontend (see client/README.md)
└── server/    Express + TypeScript + Prisma + MySQL API (see server/README.md)
```

## Online payments (card / UPI payment links)

On the **Credit** page, **Receive Payment** opens one popup. Manual
Save exists **only for Cash** (money in hand). Selecting **Card**,
**Bank Transfer** or **UPI / Online** shows no save button — instead a
secure payment link auto-generates for the typed amount (full balance
or a smaller part amount); send it by Copy or WhatsApp. The customer
pays on the gateway's hosted page — card/UPI details never touch this
app — and only after successful payment does the gateway webhook save
it to the database and reduce the balance automatically. A non-cash
payment can therefore never be recorded before the money arrives.

- Currency **AED** → **Stripe** (cards, Apple Pay). Get test keys at
  https://dashboard.stripe.com (Developers → API keys, `sk_test_...`).
  Which payment methods customers see is managed in the Stripe
  Dashboard payment-method settings, not in this code.
- Currency **INR** → **Razorpay** (UPI, cards). Get test keys at
  https://dashboard.razorpay.com (Settings → API Keys, Test Mode,
  `rzp_test_...`).
- Put the keys in `server/.env` (see `server/.env.example`) and
  register the webhook endpoint in the gateway dashboard:
  `https://YOUR-SERVER/api/webhooks/stripe` (event
  `checkout.session.completed`) or
  `https://YOUR-SERVER/api/webhooks/razorpay` (event
  `payment_link.paid`), then put the webhook secret in `server/.env`.
  Webhooks need a public HTTPS address — when testing on your laptop,
  expose the server with a tunnel such as
  [ngrok](https://ngrok.com) (`ngrok http 5000`) and use that URL.
- Without keys, online payments are simply off (the popup says so);
  Cash recording still works. Settings → Online Payments shows the
  current setup status.
- Paying **suppliers** online works through the supplier's own payment
  link: a business cannot charge its own card through its own
  Stripe/Razorpay account to pay a supplier, and direct payouts need
  payout/KYC rails. So save the supplier's payment link (and UPI/bank
  note) in their supplier details; **Pay Supplier → Pay Online** opens
  that link, you pay on the supplier's page, then **Record Payment**
  (partial amounts allowed) updates the books. Customer payment links
  above are the opposite direction — money coming in, recorded
  automatically by webhook only after successful payment.
