# Cafeteria Management — Client

A complete cafeteria management web app (mini ERP): dashboard, sales,
customer credit, expenses, purchases & suppliers, inventory, a full
ledger, and daily / weekly / monthly / yearly reports with CSV export
and printing.

Built with **Vite + React (JavaScript)**. No UI libraries — just React,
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
- **Settings** — cafeteria name, currency (AED/INR), sample data,
  clear all data.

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

## Run it on your Windows laptop

You need [Node.js](https://nodejs.org) installed (LTS version).

1. Unzip / copy this `client` folder to your laptop.
2. Open the folder, then open a terminal inside it:
   - In File Explorer, open the `client` folder, click the address bar,
     type `cmd` and press Enter. (Or right-click → "Open in Terminal".)
3. Install dependencies (first time only):

   ```
   npm install
   ```

4. Start the app:

   ```
   npm run dev
   ```

5. Open your browser at **http://localhost:5173**

To stop the app, press `Ctrl + C` in the terminal.

Other commands:

```
npm run build     # production build into the dist/ folder
npm run preview   # preview the production build locally
```

## How data works right now

- Data is saved in your browser's **localStorage** (key
  `cafeteria-management-v1`, schema version 2), so it stays after
  closing the tab — but only in that one browser on that one device.
- Data saved by the earlier version is **migrated automatically**:
  existing sales/expenses/payments are kept (assumed Cash, the only
  option before) and the new modules start empty.
- On first run, **sample data** (about five weeks of trading) is
  loaded so you can explore. Remove it any time from **Settings →
  Clear All Data**, or reload it from **Settings → Load Sample Data**.
- All forms are validated in the UI *and* again in the data layer
  (amounts, dates, names, phone, categories, payment methods, stock
  quantities), payments are capped at balances, stock cannot go below
  zero, every delete asks for confirmation, and duplicate submits are
  blocked. Records carry created/updated timestamps.

## Project structure

```
client/
├── index.html              Page title + entry point
├── package.json            Dependencies and scripts
├── vite.config.js          Vite configuration
└── src/
    ├── main.jsx            App entry point
    ├── App.jsx             Layout: sidebar, top header, mobile bottom nav + More
    ├── index.css           All styles (responsive + print)
    ├── store.js            Data layer — the ONLY file that touches storage;
    │                       accounting formulas, migration, validation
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
        └── Settings.jsx    Cafeteria name, currency, clear/sample data
```

## Next step: backend

The backend (Node.js + MySQL) comes next. The pages never touch
localStorage directly — they only call the functions in `src/store.js`
(`addSale`, `addCustomer`, `addPurchase`, `adjustStock`, …). When the
API is ready, the internals of those functions will be replaced with
API calls and the UI will stay the same. That is also when
login/authentication, user roles and multi-device access will be
added — they are deliberately not in the client-only phase.
