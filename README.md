# Cafeteria Management System

A mini ERP for a cafeteria: daily sales, credit customers, expenses, and a cash ledger in one place.

## Structure

- `client/` — React (Vite) frontend. **Current phase: client side complete.**
- `server/` — Node.js + MySQL backend. Coming next.

## Run the client

```bash
cd client
npm install
npm run dev
```

Then open http://localhost:5173

Data is currently stored in the browser (localStorage) with sample data on first run, so the design and flows can be reviewed before the backend is connected. Sample data can be cleared from Settings.
