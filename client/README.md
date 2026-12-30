# Cafeteria Management — Client

A complete cafeteria management web app (mini ERP): dashboard, sales,
customer credit, expenses, purchases & suppliers, inventory, a full
ledger, and daily / weekly / monthly / yearly reports with CSV export
and printing.

Built with **Vite + React + TypeScript + Tailwind CSS** (strict mode;
`npm run build` type-checks first, then builds). No UI libraries — just React,
plain CSS, and state-based page switching.

## Features

- **Dashboard** — period selector (Today / This Week / This Month /
  This Year / All Time / Custom), stat cards (credit given, expenses,
  total sales, cash in hand, outstanding credit, supplier payable, net
  cash flow), sales-vs-expenses chart, credit customers, expense
  details by category with its own period option, recent transactions,
  low-stock alerts.
- **Sales** — add / edit / delete daily sales, each with a payment
  method (Cash / Card / Bank Transfer / UPI-Online), period + search.
- **Credit** — customers, give credit, receive payment (never more
  than the balance), full history with payment methods, search.
- **Expenses** — by category (Vegetables, Milk, Wages, Gas, Cylinder,
  Rent, Electricity, Water, Transport, Other), payment method,
  period + category + search filters.
- **Purchases & Suppliers** — suppliers, purchase entries (amount,
  amount paid now, status Paid / Partially paid / Unpaid), supplier
  payable balances, payments recorded against a specific purchase
  (capped at what is still payable), full supplier history.
- **Inventory** — stock items with unit (kg, L, pcs, …), add / use
  stock with a reason (every change is recorded), low-stock levels
  with highlighting and dashboard/header alerts.
- **Ledger** — every transaction (sales, credit given, credit
  payments, expenses, purchases, supplier payments) in date order
  with payment method, cash effect and running balance; period, type
  and search filters.
- **Reports** — Daily / Weekly / Monthly / Yearly / All Time / Custom
  presets; summary cards (Total Sales, Total Expenses, Total
  Purchases, Credit Given, Credit Collected, Outstanding Credit,
  Supplier Payable, Net Cash Flow); expense-by-category and
  sales-by-payment-method breakdowns; payment-method money-in/out
  totals; top credit customers; chart over time; **Export Summary
  CSV**, **Export Ledger CSV**, and **Print Report**.
- **Login** — owner/cashier accounts; first run creates the owner.
  Cashiers can add sales, credit and expenses and view everything,
  but cannot delete records or change settings (enforced on the server).
- **Settings** — cafeteria name, currency (AED/INR), user management
  (owner creates cashier/owner accounts), sample data, clear all data.

Every list has search and an empty state; the layout is a sidebar +
top header on desktop and a bottom navigation (with a "More" sheet
for Purchases, Inventory, Ledger, Reports, Settings) on mobile.

## Accounting definitions (used consistently everywhere)

One set of formulas drives the dashboard, ledger and reports, so all
figures reconcile with each other:

| Term | Definition |
| --- | --- |
| **Sales** | Money earned from selling, as recorded in Sales entries. Credit given is *not* counted as a sale (that would double-count). |
| **Credit given** | Amount added to what a customer owes. No money moves yet. |
| **Credit collected** | Payments received from credit customers. Money in. |
| **Outstanding credit** | Total credit given − total credit collected (all time). |
| **Expenses** | Day-to-day costs paid out (vegetables, milk, wages, rent…). Money out. |
| **Purchases** | Goods bought from suppliers; the unpaid part is owed to the supplier. |
| **Supplier payable** | Total purchases − total paid to suppliers (all time). |
| **Paid to suppliers** | Amount paid at purchase time + later supplier payments. |
| **Cash in Hand** | (Sales + Credit collected) − (Expenses + Paid to suppliers), all time. |
| **Net Cash Flow** | The same formula for one period only. |

The Ledger's final running balance always equals Cash in Hand, and
the Reports "All Time" figures always tie out with the Ledger.
Balances can never go negative: a customer payment cannot exceed
their balance, and a supplier payment cannot exceed what is still
payable on that purchase.

## Run it (backend first, then client)

The client talks to the Node.js + MySQL backend in `../server`.
Follow the full setup in the root `README.md` (install MySQL, create
the database, configure `server/.env`, `npm run migrate`). Then:

1. Start the backend (leave it running):

   ```
   cd server
   npm run dev
   ```

2. In a second terminal, start the client:

   ```
   cd client
   npm install
   npm run dev
   ```

3. Open **http://localhost:5173** — first run asks you to create the
   owner account; after that it is a normal login page.

The API address defaults to `http://localhost:5000/api`. To use a
different one, copy `client/.env.example` to `client/.env` and set
`VITE_API_URL`.

Other commands:

```
npm run build     # production build into the dist/ folder
npm run preview   # preview the production build locally
```

## How data works

- Data lives in **MySQL on the server** — the same data on every
  device that logs in. Nothing is stored in the browser any more
  (the login session is an httpOnly cookie the page cannot read).
- Sample data can be loaded/cleared by the owner from **Settings**,
  or seeded once from the server with `npm run seed`.
- Forms are validated in the UI, and **again on the server**, along
  with balance caps and role checks — so invalid data cannot be
  saved even by calling the API directly.

## Project structure

```
client/
├── index.html              Page title + entry point
├── package.json            Dependencies and scripts
├── vite.config.js          Vite configuration
└── src/
    ├── main.jsx            App entry point
    ├── App.jsx             Auth gate + layout: sidebar, header, bottom nav
    ├── index.css           All styles (responsive + print)
    ├── store.js            Data layer — API calls + accounting formulas
    ├── utils.js            Formatting, periods, validation rules
    ├── components/
    │   └── ui.jsx          Modal, confirm dialog, period selector, search,
    │                       stat cards, breakdowns, bar chart, icons
    └── pages/
        ├── Dashboard.jsx   Period stats, chart, credit, expense details, alerts
        ├── Sales.jsx       Sales with payment method, period + search
        ├── Credit.jsx      Customers, give credit, receive payment, history
        ├── Expenses.jsx    Expenses by category, period + search
        ├── Purchases.jsx   Suppliers, purchases, payable, supplier payments
        ├── Inventory.jsx   Stock items, add/use stock, low-stock alerts
        ├── Ledger.jsx      All transactions with running cash balance
        ├── Reports.jsx     Period reports, CSV export, print
        ├── Login.jsx       Login / first-run owner registration
        └── Settings.jsx    Cafeteria, users, clear/sample data
```

## Backend

See `../server/README.md` for the API, database schema, security
measures and deployment notes.

## Online payments

On the **Credit** page, **Receive Payment** opens one popup. Manual
Save is **Cash only**. Selecting **Card**, **Bank Transfer** or
**UPI / Online** auto-generates a secure payment link for the typed
amount (full balance or a part amount, regenerated when the amount
changes) — Copy it or send it on WhatsApp. There is no manual save for
non-cash methods: the customer pays on the gateway's hosted page
(Stripe for AED, Razorpay for INR), and only after successful payment
does the webhook record it and reduce the balance automatically.
Recent links with pending/paid status are shown in the customer's
expanded history (Refresh status re-checks). If the gateway keys are
not set up on the server yet, the popup says so; Cash recording keeps
working. Owners can see the setup status in Settings → Online
Payments. Supplier payments remain recorded payments in Purchases —
partial amounts are allowed there too.
