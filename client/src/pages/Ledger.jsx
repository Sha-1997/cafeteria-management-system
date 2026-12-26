import { useMemo, useState } from 'react';
import { cashInHand } from '../store.js';
import { formatDate, formatMoney, round2 } from '../utils.js';
import { EmptyState, PageHead } from '../components/ui.jsx';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'sale', label: 'Sales' },
  { id: 'payment', label: 'Payments' },
  { id: 'expense', label: 'Expenses' },
  { id: 'credit', label: 'Credit Given' },
];

const TYPE_LABELS = {
  sale: 'Sale',
  payment: 'Payment received',
  expense: 'Expense',
  credit: 'Credit given',
};

export default function Ledger({ state }) {
  const { currency } = state.settings;
  const [filter, setFilter] = useState('all');

  // Build one chronological list. Credit given is shown for reference but
  // does not change cash (no money moved yet); sales and payments add cash,
  // expenses remove it. Running balance is computed oldest -> newest, then
  // the list is displayed newest first.
  const rows = useMemo(() => {
    const customerName = (id) =>
      state.customers.find((c) => c.id === id)?.name || 'Former customer';

    const entries = [
      ...state.sales.map((s) => ({
        id: `sale-${s.id}`,
        type: 'sale',
        date: s.date,
        createdAt: s.createdAt,
        title: 'Daily sales',
        note: s.note,
        amount: s.amount,
        cashEffect: s.amount,
      })),
      ...state.creditEntries.map((e) => ({
        id: `credit-${e.id}`,
        type: e.type === 'credit' ? 'credit' : 'payment',
        date: e.date,
        createdAt: e.createdAt,
        title:
          e.type === 'credit'
            ? `Credit — ${customerName(e.customerId)}`
            : `Payment — ${customerName(e.customerId)}`,
        note: e.note,
        amount: e.amount,
        cashEffect: e.type === 'payment' ? e.amount : 0,
      })),
      ...state.expenses.map((e) => ({
        id: `expense-${e.id}`,
        type: 'expense',
        date: e.date,
        createdAt: e.createdAt,
        title: e.category,
        note: e.note,
        amount: e.amount,
        cashEffect: -e.amount,
      })),
    ].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));

    let running = 0;
    const withBalance = entries.map((entry) => {
      running = round2(running + entry.cashEffect);
      return { ...entry, balanceAfter: running };
    });
    return withBalance.reverse();
  }, [state]);

  const visible = filter === 'all' ? rows : rows.filter((r) => r.type === filter);

  return (
    <>
      <PageHead
        title="Ledger"
        subtitle={`Cash in hand: ${formatMoney(cashInHand(state), currency)}`}
      />

      <div className="filter-row" role="group" aria-label="Filter transactions">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            className={filter === f.id ? 'chip chip-active' : 'chip'}
            onClick={() => setFilter(f.id)}
          >
            {f.label}
          </button>
        ))}
      </div>

      <section className="card">
        {visible.length === 0 ? (
          <EmptyState title="No transactions" hint="Sales, payments, credit and expenses will appear here." />
        ) : (
          <ul className="entry-list">
            {visible.map((row) => (
              <li key={row.id} className="entry-row ledger-row">
                <div className="entry-main">
                  <p className="list-main">
                    {row.title}
                    <span className={`type-badge type-${row.type}`}>{TYPE_LABELS[row.type]}</span>
                  </p>
                  <p className="list-sub">
                    {formatDate(row.date)}
                    {row.note ? ` · ${row.note}` : ''}
                  </p>
                </div>
                <div className="ledger-amounts">
                  <span
                    className={
                      row.type === 'expense'
                        ? 'amount amount-out'
                        : row.type === 'credit'
                          ? 'amount amount-credit'
                          : 'amount amount-in'
                    }
                  >
                    {row.type === 'expense' ? '− ' : '+ '}
                    {formatMoney(row.amount, currency)}
                  </span>
                  <span className="ledger-balance">
                    Balance: {formatMoney(row.balanceAfter, currency)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
