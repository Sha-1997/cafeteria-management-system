# Cafeteria Management System

A mini ERP for a cafeteria: daily sales, credit customers, expenses,
purchases & suppliers, inventory, a cash ledger, and daily / weekly /
monthly / yearly reports — with proper, reconciling accounting
throughout.

## Features (client)

- **Dashboard** — Today / Week / Month / Year / All Time / Custom
  periods, stat cards, sales-vs-expenses chart, credit customers,
  expense details by category, recent transactions, low-stock alerts
- **Sales, Credit, Expenses** — full add/edit/delete with payment
  methods (Cash / Card / Bank Transfer / UPI-Online), period and
  search filters; customer payments capped at their balance
- **Purchases & Suppliers** — purchase entries with paid/unpaid
  status, supplier payable balances, payments against specific
  purchases
- **Inventory** — stock items with units, add/use stock with reasons,
  low-stock highlighting and alerts
- **Ledger** — every transaction with running cash balance
- **Reports** — Daily / Weekly / Monthly / Yearly / Custom summaries,
  category and payment-method breakdowns, top credit customers,
  CSV export (summary + ledger) and print

Accounting is defined once and used everywhere (see
`client/README.md`): Cash in Hand = (Sales + Credit collected) −
(Expenses + Paid to suppliers), and the ledger always ties out with
the reports.

## Structure

- `client/` — React (Vite) frontend. **Current phase: client side
  complete.**
- `server/` — Node.js + MySQL backend. Coming next (login/roles and
  multi-device data arrive with it).

## Run the client

```bash
cd client
npm install
npm run dev
```

Then open http://localhost:5173

Data is currently stored in the browser (localStorage, schema v2 with
automatic migration from v1) with sample data on first run, so the
design and flows can be reviewed before the backend is connected.
Sample data can be cleared from Settings.
