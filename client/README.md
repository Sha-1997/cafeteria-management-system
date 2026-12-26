# Cafeteria Management — Client

A simple cafeteria management web app: daily sales, customer credit,
expenses, and a full ledger with running cash balance.

Built with **Vite + React (JavaScript)**. No UI libraries — just React,
plain CSS, and state-based page switching.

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
  `cafeteria-management-v1`), so it stays after closing the tab — but only
  in that one browser on that one device.
- On first run, **sample data** is loaded so you can explore. Remove it any
  time from **Settings → Clear All Data**, or reload it from
  **Settings → Load Sample Data**.
- All forms are validated (amounts, dates, names, phone, categories), a
  payment can never exceed a customer's balance, and every delete asks for
  confirmation first.

## Project structure

```
client/
├── index.html              Page title + entry point
├── package.json            Dependencies and scripts
├── vite.config.js          Vite configuration
└── src/
    ├── main.jsx            App entry point
    ├── App.jsx             Layout: sidebar / mobile bottom nav, page switching
    ├── index.css           All styles (responsive)
    ├── store.js            Data layer — the ONLY file that touches storage
    ├── utils.js            Formatting + validation rules
    ├── components/
    │   └── ui.jsx          Modal, confirm dialog, form field, icons
    └── pages/
        ├── Dashboard.jsx   Stat cards, 7-day chart, credit + expense summary
        ├── Sales.jsx       Add / edit / delete daily sales
        ├── Credit.jsx      Customers, give credit, receive payment, history
        ├── Expenses.jsx    Add / edit / delete expenses by category
        ├── Ledger.jsx      All transactions with running cash balance
        └── Settings.jsx    Cafeteria name, currency (AED/INR), clear/sample data
```

## Next step: backend

The backend (Node.js + MySQL) comes next. The pages never touch
localStorage directly — they only call the functions in `src/store.js`
(`addSale`, `addCustomer`, `addCreditEntry`, …). When the API is ready,
the internals of those functions will be replaced with API calls and the
UI will stay the same. That is also when login/authentication and
multi-device access will be added.
