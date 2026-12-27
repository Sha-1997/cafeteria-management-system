import { useMemo, useState } from 'react';
import type { PageProps, PeriodSelection } from '../types.js';
import { cashInHand, ledgerRows } from '../store.js';
import {
  formatDate,
  formatMoney,
  inPeriod,
  matchesSearch,
  periodRange,
  sumBy,
  todayISO,
} from '../utils.js';
import {
  EmptyState,
  MethodBadge,
  PageHead,
  PeriodSelector,
  SearchBox,
} from '../components/ui.js';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'sale', label: 'Sales' },
  { id: 'payment', label: 'Credit Payments' },
  { id: 'expense', label: 'Expenses' },
  { id: 'credit', label: 'Credit Given' },
  { id: 'purchase', label: 'Purchases' },
  { id: 'supplierPayment', label: 'Supplier Payments' },
];

const TYPE_LABELS: Record<string, string> = {
  sale: 'Sale',
  payment: 'Payment received',
  expense: 'Expense',
  credit: 'Credit given',
  purchase: 'Purchase',
  supplierPayment: 'Supplier payment',
};

export default function Ledger({ state }: PageProps) {
  const { currency } = state.settings;
  const [filter, setFilter] = useState('all');
  const [period, setPeriod] = useState<PeriodSelection>({
    period: 'all', from: todayISO(), to: todayISO(),
  });
  const [search, setSearch] = useState('');

  const range = periodRange(period.period, period);

  // Running balance is computed over ALL transactions oldest -> newest
  // (in store.ledgerRows), so the balance shown on each row is the true
  // cash position after that transaction, whatever filters are applied.
  // The list is displayed newest first.
  const rows = useMemo(() => ledgerRows(state).reverse(), [state]);

  const visible = rows
    .filter((r) => filter === 'all' || r.type === filter)
    .filter((r) => inPeriod(r.date, range))
    .filter((r) =>
      matchesSearch(search, [r.title, r.note, r.paymentMethod, TYPE_LABELS[r.type], formatDate(r.date)]),
    );

  const periodIn = sumBy(
    rows.filter((r) => inPeriod(r.date, range) && r.cashEffect > 0),
    (r) => r.cashEffect,
  );
  const periodOut = sumBy(
    rows.filter((r) => inPeriod(r.date, range) && r.cashEffect < 0),
    (r) => -r.cashEffect,
  );

  return (
    <>
      <PageHead
        title="Ledger"
        subtitle={`Cash in hand: ${formatMoney(cashInHand(state), currency)} · ${range.label}: in ${formatMoney(periodIn, currency)}, out ${formatMoney(periodOut, currency)}`}
      />

      <PeriodSelector value={period} onChange={setPeriod} label="Ledger period" />
      <SearchBox value={search} onChange={setSearch} placeholder="Search ledger…" />

      <div className="filter-row" role="group" aria-label="Filter transactions">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            className={filter === f.id ? 'chip chip-active' : 'chip'}
            aria-pressed={filter === f.id}
            onClick={() => setFilter(f.id)}
          >
            {f.label}
          </button>
        ))}
      </div>

      <section className="card">
        {visible.length === 0 ? (
          <EmptyState
            title="No transactions match"
            hint="Sales, credit, payments, expenses, purchases and supplier payments appear here."
          />
        ) : (
          <ul className="entry-list">
            {visible.map((row) => (
              <li key={row.id} className="entry-row ledger-row">
                <div className="entry-main">
                  <p className="list-main">
                    {row.title}
                    <span className={`type-badge type-${row.type}`}>{TYPE_LABELS[row.type]}</span>
                    <MethodBadge method={row.paymentMethod} />
                  </p>
                  <p className="list-sub">
                    {formatDate(row.date)}
                    {row.note ? ` · ${row.note}` : ''}
                    {row.type === 'purchase' && row.cashEffect === 0
                      ? ' · nothing paid yet'
                      : row.type === 'purchase' && -row.cashEffect < row.amount
                        ? ` · paid ${formatMoney(-row.cashEffect, currency)} of ${formatMoney(row.amount, currency)}`
                        : ''}
                  </p>
                </div>
                <div className="ledger-amounts">
                  <span
                    className={
                      row.type === 'expense' || row.type === 'supplierPayment'
                        ? 'amount amount-out'
                        : row.type === 'credit' || row.type === 'purchase'
                          ? 'amount amount-credit'
                          : 'amount amount-in'
                    }
                  >
                    {row.type === 'expense' || row.type === 'supplierPayment' || row.type === 'purchase'
                      ? '− '
                      : '+ '}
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
