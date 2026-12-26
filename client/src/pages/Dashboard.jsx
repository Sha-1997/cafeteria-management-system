import { cashInHand, customerBalance } from '../store.js';
import { daysAgoISO, formatMoney, sumBy, todayISO } from '../utils.js';
import { EmptyState, PageHead } from '../components/ui.jsx';

export default function Dashboard({ state, goTo }) {
  const { currency } = state.settings;
  const today = todayISO();

  const todaysCredit = sumBy(
    state.creditEntries.filter((e) => e.type === 'credit' && e.date === today),
    (e) => e.amount,
  );
  const todaysExpense = sumBy(state.expenses.filter((e) => e.date === today), (e) => e.amount);
  const todaysSales = sumBy(state.sales.filter((s) => s.date === today), (s) => s.amount);
  const cash = cashInHand(state);

  const stats = [
    { label: "Today's Credit", value: todaysCredit, hint: 'Credit given today', tone: 'amber' },
    { label: "Today's Expense", value: todaysExpense, hint: 'Spent today', tone: 'red' },
    { label: 'Total Sales (Today)', value: todaysSales, hint: 'Sales recorded today', tone: 'teal' },
    { label: 'Cash in Hand', value: cash, hint: 'Sales + payments − expenses', tone: 'navy' },
  ];

  // Last 7 days, oldest first, for the sales-vs-expenses chart.
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = daysAgoISO(6 - i);
    const d = new Date(`${date}T00:00:00`);
    return {
      date,
      label: d.toLocaleDateString('en-GB', { weekday: 'short' }),
      dayNum: d.getDate(),
      sales: sumBy(state.sales.filter((s) => s.date === date), (s) => s.amount),
      expenses: sumBy(state.expenses.filter((e) => e.date === date), (e) => e.amount),
    };
  });
  const chartMax = Math.max(1, ...days.flatMap((d) => [d.sales, d.expenses]));

  const creditCustomers = state.customers
    .map((c) => ({ ...c, balance: customerBalance(c.id, state) }))
    .filter((c) => c.balance > 0)
    .sort((a, b) => b.balance - a.balance);
  const totalOutstanding = sumBy(creditCustomers, (c) => c.balance);

  // Expense breakdown for the current calendar month.
  const monthPrefix = today.slice(0, 7);
  const monthExpenses = state.expenses.filter((e) => e.date.startsWith(monthPrefix));
  const monthTotal = sumBy(monthExpenses, (e) => e.amount);
  const byCategory = Object.entries(
    monthExpenses.reduce((acc, e) => {
      acc[e.category] = (acc[e.category] || 0) + e.amount;
      return acc;
    }, {}),
  )
    .map(([category, total]) => ({ category, total }))
    .sort((a, b) => b.total - a.total);

  return (
    <>
      <PageHead title="Dashboard" subtitle="Today at a glance" />

      <section className="stat-grid">
        {stats.map((stat) => (
          <article key={stat.label} className={`stat-card tone-${stat.tone}`}>
            <p className="stat-label">{stat.label}</p>
            <p className="stat-value">{formatMoney(stat.value, currency)}</p>
            <p className="stat-hint">{stat.hint}</p>
          </article>
        ))}
      </section>

      <section className="card">
        <div className="card-head">
          <h2>Sales vs Expenses — Last 7 Days</h2>
          <div className="legend">
            <span><i className="dot dot-sales" /> Sales</span>
            <span><i className="dot dot-expenses" /> Expenses</span>
          </div>
        </div>
        <div className="chart" role="img" aria-label="Bar chart of sales versus expenses for the last 7 days">
          {days.map((day) => (
            <div key={day.date} className="chart-day">
              <div className="chart-bars">
                <div
                  className="bar bar-sales"
                  style={{ height: `${Math.max(2, (day.sales / chartMax) * 100)}%` }}
                  title={`Sales: ${formatMoney(day.sales, currency)}`}
                />
                <div
                  className="bar bar-expenses"
                  style={{ height: `${Math.max(2, (day.expenses / chartMax) * 100)}%` }}
                  title={`Expenses: ${formatMoney(day.expenses, currency)}`}
                />
              </div>
              <p className="chart-label">
                {day.label}
                <span>{day.dayNum}</span>
              </p>
            </div>
          ))}
        </div>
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
                Total outstanding: <strong>{formatMoney(totalOutstanding, currency)}</strong>
              </p>
            </>
          )}
        </section>

        <section className="card">
          <div className="card-head">
            <h2>Expenses by Category</h2>
            <span className="card-head-note">This month</span>
          </div>
          {byCategory.length === 0 ? (
            <EmptyState title="No expenses this month" hint="Add expenses to see the breakdown." />
          ) : (
            <ul className="breakdown-list">
              {byCategory.map(({ category, total }) => (
                <li key={category}>
                  <div className="breakdown-row">
                    <span>{category}</span>
                    <span className="amount">{formatMoney(total, currency)}</span>
                  </div>
                  <div className="breakdown-track">
                    <div
                      className="breakdown-fill"
                      style={{ width: `${monthTotal > 0 ? (total / monthTotal) * 100 : 0}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
