import { useMemo, useState } from 'react';
import type { PageProps, PeriodId, PeriodSelection } from '../types.js';
import {
  customerBalance,
  ledgerRows,
  lowStockItems,
  reportSummary,
} from '../store.js';
import {
  chartBuckets,
  daysAgoISO,
  filterByPeriod,
  formatDate,
  formatMoney,
  formatQuantity,
  periodRange,
  sumBy,
  todayISO,
} from '../utils.js';
import {
  BarChart,
  BreakdownList,
  ChartLegend,
  EmptyState,
  PageHead,
  PeriodSelector,
  StatCard,
} from '../components/ui.js';

const LEDGER_LABELS: Record<string, string> = {
  sale: 'Sale',
  payment: 'Payment received',
  expense: 'Expense',
  credit: 'Credit given',
  purchase: 'Purchase',
  supplierPayment: 'Supplier payment',
};

export default function Dashboard({ state, goTo }: PageProps) {
  const { currency } = state.settings;
  const [period, setPeriod] = useState<PeriodSelection>({
    period: 'today', from: todayISO(), to: todayISO(),
  });
  // Expense details has its own period (defaults to This Month).
  const [expensePeriod, setExpensePeriod] = useState<PeriodId>('month');

  const range = periodRange(period.period, period);
  const summary = reportSummary(state, range);
  const periodLabel = range.label;

  const stats = [
    {
      label: period.period === 'today' ? "Today's Credit" : `Credit Given — ${periodLabel}`,
      value: summary.totalCreditGiven,
      hint: 'Added to customer balances',
      tone: 'amber',
    },
    {
      label: period.period === 'today' ? "Today's Expense" : `Expenses — ${periodLabel}`,
      value: summary.totalExpenses,
      hint: 'Day-to-day costs paid',
      tone: 'red',
    },
    {
      label: period.period === 'today' ? 'Total Sales (Today)' : `Total Sales — ${periodLabel}`,
      value: summary.totalSales,
      hint: 'Sales recorded in this period',
      tone: 'teal',
    },
    {
      label: 'Cash in Hand',
      value: summary.cashInHand,
      hint: 'All time: sales + collected − expenses − supplier payments',
      tone: 'navy',
    },
  ];

  const miniStats = [
    {
      label: 'Outstanding Credit',
      value: summary.outstandingCredit,
      hint: 'Customers still owe this',
      tone: 'amber',
      page: 'credit',
    },
    {
      label: 'Supplier Payable',
      value: summary.supplierPayable,
      hint: 'Still to pay suppliers',
      tone: 'red',
      page: 'purchases',
    },
    {
      label: `Net Cash Flow — ${periodLabel}`,
      value: summary.netCashFlow,
      hint: 'Money in − money out, this period',
      tone: 'teal',
      page: 'reports',
    },
  ];

  // Chart: for "Today" show the last 7 days (one day alone is not a chart);
  // every other period charts its own buckets.
  const chart = useMemo(() => {
    const chartRange =
      period.period === 'today'
        ? { from: daysAgoISO(6), to: todayISO(), label: 'Last 7 Days' }
        : range;
    const earliest = [...state.sales, ...state.expenses]
      .map((r) => r.date)
      .sort()[0];
    const buckets = chartBuckets(period.period, chartRange, earliest);
    return {
      title: `Sales vs Expenses — ${chartRange.label}`,
      data: buckets.map((bucket) => ({
        label: bucket.label,
        sub: bucket.sub,
        sales: sumBy(
          state.sales.filter((s) => s.date >= bucket.from && s.date <= bucket.to),
          (s) => s.amount,
        ),
        out: sumBy(
          state.expenses.filter((e) => e.date >= bucket.from && e.date <= bucket.to),
          (e) => e.amount,
        ),
      })),
    };
    // range is derived from period; state changes re-run via state dep.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, period]);

  const creditCustomers = state.customers
    .map((c) => ({ ...c, balance: customerBalance(c.id, state) }))
    .filter((c) => c.balance > 0)
    .sort((a, b) => b.balance - a.balance);

  const expenseRange = periodRange(expensePeriod, {});
  const periodExpenses = filterByPeriod(state.expenses, expenseRange);
  const expenseTotal = sumBy(periodExpenses, (e) => e.amount);
  const byCategory = Object.entries(
    periodExpenses.reduce<Record<string, number>>((acc, e) => {
      acc[e.category] = (acc[e.category] || 0) + e.amount;
      return acc;
    }, {}),
  )
    .map(([label, total]) => ({ label, total }))
    .sort((a, b) => b.total - a.total);

  const recent = useMemo(() => ledgerRows(state).slice(-6).reverse(), [state]);
  const lowStock = lowStockItems(state);

  return (
    <>
      <PageHead title="Dashboard" subtitle="Your cafeteria at a glance" />
      <PeriodSelector value={period} onChange={setPeriod} label="Dashboard period" />

      <section className="stat-grid">
        {stats.map((stat) => (
          <StatCard key={stat.label} {...stat} currency={currency} />
        ))}
      </section>

      <section className="stat-grid stat-grid-3">
        {miniStats.map((stat) => (
          <button
            key={stat.label}
            type="button"
            className="stat-card-button"
            onClick={() => goTo(stat.page)}
            title={`Open ${stat.page}`}
          >
            <StatCard {...stat} currency={currency} />
          </button>
        ))}
      </section>

      {lowStock.length > 0 && (
        <section className="card alert-card">
          <div className="card-head">
            <h2>Low Stock Alert</h2>
            <button type="button" className="link-btn" onClick={() => goTo('inventory')}>
              Open Inventory
            </button>
          </div>
          <ul className="simple-list">
            {lowStock.map((item) => (
              <li key={item.id}>
                <div>
                  <p className="list-main">{item.name}</p>
                  <p className="list-sub">
                    Low-stock level: {formatQuantity(item.lowStockThreshold)} {item.unit}
                  </p>
                </div>
                <span className="amount amount-out">
                  {formatQuantity(item.quantity)} {item.unit} left
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card">
        <div className="card-head">
          <h2>{chart.title}</h2>
          <ChartLegend />
        </div>
        <BarChart data={chart.data} currency={currency} />
      </section>

      <div className="two-col">
        <section className="card">
          <div className="card-head">
            <h2>Credit Customers</h2>
            <button type="button" className="link-btn" onClick={() => goTo('credit')}>
              View all
            </button>
          </div>
          {creditCustomers.length === 0 ? (
            <EmptyState title="No outstanding credit" hint="Customers who owe money will appear here." />
          ) : (
            <>
              <ul className="simple-list">
                {creditCustomers.slice(0, 6).map((c) => (
                  <li key={c.id}>
                    <div>
                      <p className="list-main">{c.name}</p>
                      {c.phone ? <p className="list-sub">{c.phone}</p> : null}
                    </div>
                    <span className="amount amount-credit">{formatMoney(c.balance, currency)}</span>
                  </li>
                ))}
              </ul>
              <p className="card-foot">
                Total outstanding: <strong>{formatMoney(summary.outstandingCredit, currency)}</strong>
              </p>
            </>
          )}
        </section>

        <section className="card">
          <div className="card-head">
            <h2>Expense Details</h2>
            <label className="inline-select">
              <span className="sr-only">Expense period</span>
              <select
                value={expensePeriod}
                onChange={(e) => setExpensePeriod(e.target.value as PeriodId)}
              >
                <option value="today">Today</option>
                <option value="week">This Week</option>
                <option value="month">This Month</option>
                <option value="year">This Year</option>
                <option value="all">All Time</option>
              </select>
            </label>
          </div>
          <BreakdownList
            rows={byCategory}
            currency={currency}
            emptyTitle={`No expenses — ${(expenseRange.label ?? '').toLowerCase()}`}
            emptyHint="Add expenses to see the breakdown."
          />
          {byCategory.length > 0 && (
            <p className="card-foot">
              Total ({expenseRange.label}): <strong>{formatMoney(expenseTotal, currency)}</strong>
            </p>
          )}
        </section>
      </div>

      <section className="card recent-card">
        <div className="card-head">
          <h2>Recent Transactions</h2>
          <button type="button" className="link-btn" onClick={() => goTo('ledger')}>
            Open Ledger
          </button>
        </div>
        {recent.length === 0 ? (
          <EmptyState title="No transactions yet" hint="Sales, payments and expenses will appear here." />
        ) : (
          <ul className="entry-list">
            {recent.map((row) => (
              <li key={row.id} className="entry-row">
                <div className="entry-main">
                  <p className="list-main">
                    {row.title}
                    <span className={`type-badge type-${row.type}`}>{LEDGER_LABELS[row.type]}</span>
                  </p>
                  <p className="list-sub">
                    {formatDate(row.date)}
                    {row.paymentMethod ? ` · ${row.paymentMethod}` : ''}
                    {row.note ? ` · ${row.note}` : ''}
                  </p>
                </div>
                <span
                  className={
                    row.cashEffect < 0
                      ? 'amount amount-out'
                      : row.type === 'credit'
                        ? 'amount amount-credit'
                        : 'amount amount-in'
                  }
                >
                  {row.type === 'expense' || row.type === 'purchase' || row.type === 'supplierPayment'
                    ? '− '
                    : '+ '}
                  {formatMoney(row.amount, currency)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
