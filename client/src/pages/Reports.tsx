import { useMemo, useState } from 'react';
import type { PageProps, PeriodSelection } from '../types.js';
import {
  customerBalance,
  ledgerRows,
  paymentMethodTotals,
  reportSummary,
  supplierPaymentsInPeriod,
} from '../store.js';
import {
  chartBuckets,
  filterByPeriod,
  formatDate,
  formatMoney,
  inPeriod,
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

const TYPE_LABELS: Record<string, string> = {
  sale: 'Sale',
  payment: 'Credit payment received',
  expense: 'Expense',
  credit: 'Credit given',
  purchase: 'Purchase',
  supplierPayment: 'Supplier payment',
};

function csvCell(value: unknown): string {
  const text = String(value ?? '');
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function downloadCsv(filename: string, rows: unknown[][]): void {
  const csv = rows.map((row) => row.map(csvCell).join(',')).join('\n');
  const blob = new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export default function Reports({ state, showToast }: PageProps) {
  const { currency, cafeteriaName } = state.settings;
  const [period, setPeriod] = useState<PeriodSelection>({
    period: 'month', from: todayISO(), to: todayISO(),
  });

  const range = periodRange(period.period, period);
  const summary = reportSummary(state, range);
  const methodTotals = paymentMethodTotals(state, range);

  const cards = [
    { label: 'Total Sales', value: summary.totalSales, hint: range.label, tone: 'teal' },
    { label: 'Total Expenses', value: summary.totalExpenses, hint: range.label, tone: 'red' },
    { label: 'Total Purchases', value: summary.totalPurchases, hint: `Goods bought — ${range.label}`, tone: 'amber' },
    { label: 'Credit Given', value: summary.totalCreditGiven, hint: range.label, tone: 'amber' },
    { label: 'Credit Collected', value: summary.totalCreditCollected, hint: range.label, tone: 'teal' },
    { label: 'Outstanding Credit', value: summary.outstandingCredit, hint: 'All time — customers still owe', tone: 'amber' },
    { label: 'Supplier Payable', value: summary.supplierPayable, hint: 'All time — still to pay suppliers', tone: 'red' },
    {
      label: 'Net Cash Flow',
      value: summary.netCashFlow,
      hint: '(Sales + Collected) − (Expenses + Supplier payments)',
      tone: 'navy',
    },
  ];

  const periodExpenses = filterByPeriod(state.expenses, range);
  const byCategory = Object.entries(
    periodExpenses.reduce<Record<string, number>>((acc, e) => {
      acc[e.category] = (acc[e.category] || 0) + e.amount;
      return acc;
    }, {}),
  )
    .map(([label, total]) => ({ label, total }))
    .sort((a, b) => b.total - a.total);

  const salesByMethod = methodTotals
    .map(({ method }) => ({
      label: method,
      total: sumBy(
        filterByPeriod(state.sales, range).filter((s) => s.paymentMethod === method),
        (s) => s.amount,
      ),
    }))
    .filter((row) => row.total > 0)
    .sort((a, b) => b.total - a.total);

  const topCustomers = state.customers
    .map((c) => ({ ...c, balance: customerBalance(c.id, state) }))
    .filter((c) => c.balance > 0)
    .sort((a, b) => b.balance - a.balance)
    .slice(0, 8);

  const chart = useMemo(() => {
    const earliest = [...state.sales, ...state.expenses, ...state.purchases]
      .map((r) => r.date)
      .sort()[0];
    const buckets = chartBuckets(period.period, range, earliest);
    return buckets.map((bucket) => {
      const bucketRange = { from: bucket.from, to: bucket.to };
      return {
        label: bucket.label,
        sub: bucket.sub,
        sales: sumBy(filterByPeriod(state.sales, bucketRange), (s) => s.amount),
        out:
          sumBy(filterByPeriod(state.expenses, bucketRange), (e) => e.amount) +
          supplierPaymentsInPeriod(state, bucketRange),
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, period]);

  function exportSummaryCsv() {
    downloadCsv(`cafeteria-report-${(range.label ?? 'report').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.csv`, [
      ['Cafeteria', cafeteriaName],
      ['Report period', range.label],
      ['From', range.from || 'Beginning'],
      ['To', range.to || todayISO()],
      ['Currency', currency],
      [],
      ['Item', 'Amount'],
      ['Total Sales', summary.totalSales.toFixed(2)],
      ['Total Expenses', summary.totalExpenses.toFixed(2)],
      ['Total Purchases', summary.totalPurchases.toFixed(2)],
      ['Paid to Suppliers (in period)', summary.paidToSuppliers.toFixed(2)],
      ['Credit Given', summary.totalCreditGiven.toFixed(2)],
      ['Credit Collected', summary.totalCreditCollected.toFixed(2)],
      ['Outstanding Credit (all time)', summary.outstandingCredit.toFixed(2)],
      ['Supplier Payable (all time)', summary.supplierPayable.toFixed(2)],
      ['Net Cash Flow (period)', summary.netCashFlow.toFixed(2)],
      ['Cash in Hand (all time)', summary.cashInHand.toFixed(2)],
      [],
      ['Expenses by category', 'Amount'],
      ...byCategory.map((row) => [row.label, row.total.toFixed(2)]),
      [],
      ['Payment method', 'Money in', 'Money out', 'Net'],
      ...methodTotals.map((row) => [
        row.method, row.moneyIn.toFixed(2), row.moneyOut.toFixed(2), row.net.toFixed(2),
      ]),
    ]);
    showToast('Report summary CSV downloaded.');
  }

  function exportLedgerCsv() {
    const rows = ledgerRows(state).filter((r) => inPeriod(r.date, range));
    downloadCsv(`cafeteria-ledger-${(range.label ?? 'report').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.csv`, [
      ['Date', 'Type', 'Description', 'Note', 'Payment method', 'Amount', 'Cash effect', 'Balance after'],
      ...rows.map((r) => [
        r.date,
        TYPE_LABELS[r.type],
        r.title,
        r.note || '',
        r.paymentMethod || '',
        r.amount.toFixed(2),
        r.cashEffect.toFixed(2),
        r.balanceAfter.toFixed(2),
      ]),
    ]);
    showToast('Ledger CSV downloaded.');
  }

  return (
    <div className="reports-page">
      <div className="print-only print-head">
        <h1>{cafeteriaName} — Report</h1>
        <p>
          Period: {range.label}
          {range.from ? ` (${formatDate(range.from)} – ${formatDate(range.to)})` : ''} · Currency:{' '}
          {currency} · Printed: {formatDate(todayISO())}
        </p>
      </div>

      <PageHead
        title="Reports"
        subtitle={`Daily, weekly, monthly and yearly reports — currently: ${range.label}`}
        action={
          <div className="head-actions no-print">
            <button type="button" className="btn btn-ghost" onClick={exportSummaryCsv}>
              Export Summary CSV
            </button>
            <button type="button" className="btn btn-ghost" onClick={exportLedgerCsv}>
              Export Ledger CSV
            </button>
            <button type="button" className="btn btn-primary" onClick={() => window.print()}>
              Print Report
            </button>
          </div>
        }
      />

      <div className="no-print">
        <PeriodSelector
          value={period}
          onChange={setPeriod}
          label="Report period"
          labels={{
            today: 'Daily',
            week: 'Weekly',
            month: 'Monthly',
            year: 'Yearly',
            all: 'All Time',
            custom: 'Custom',
          }}
        />
      </div>

      <section className="stat-grid">
        {cards.map((card) => (
          <StatCard key={card.label} {...card} currency={currency} />
        ))}
      </section>

      <p className="formula-note">
        Net Cash Flow = (Total Sales + Credit Collected) − (Total Expenses + Paid to Suppliers).
        Paid to suppliers in this period: <strong>{formatMoney(summary.paidToSuppliers, currency)}</strong>.
        Cash in Hand (all time): <strong>{formatMoney(summary.cashInHand, currency)}</strong> — this
        always matches the final balance in the Ledger.
      </p>

      <section className="card">
        <div className="card-head">
          <h2>Sales vs Money Out — {range.label}</h2>
          <ChartLegend outLabel="Money out" />
        </div>
        <BarChart data={chart} currency={currency} outLabel="Money out" />
      </section>

      <div className="two-col">
        <section className="card">
          <div className="card-head">
            <h2>Expenses by Category</h2>
            <span className="card-head-note">{range.label}</span>
          </div>
          <BreakdownList
            rows={byCategory}
            currency={currency}
            emptyTitle="No expenses in this period"
            emptyHint="Expenses will be grouped by category here."
          />
        </section>

        <section className="card">
          <div className="card-head">
            <h2>Sales by Payment Method</h2>
            <span className="card-head-note">{range.label}</span>
          </div>
          <BreakdownList
            rows={salesByMethod}
            currency={currency}
            emptyTitle="No sales in this period"
            emptyHint="Sales will be grouped by payment method here."
          />
        </section>
      </div>

      <div className="two-col reports-second-row">
        <section className="card">
          <div className="card-head">
            <h2>Payment Method Totals</h2>
            <span className="card-head-note">{range.label}</span>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Method</th>
                  <th className="num">Money in</th>
                  <th className="num">Money out</th>
                  <th className="num">Net</th>
                </tr>
              </thead>
              <tbody>
                {methodTotals.map((row) => (
                  <tr key={row.method}>
                    <td>{row.method}</td>
                    <td className="num amount-in">{formatMoney(row.moneyIn, currency)}</td>
                    <td className="num amount-out">{formatMoney(row.moneyOut, currency)}</td>
                    <td className="num">
                      <strong>{formatMoney(row.net, currency)}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="card-foot">
            Money in = sales + credit collected. Money out = expenses + supplier payments.
          </p>
        </section>

        <section className="card">
          <div className="card-head">
            <h2>Top Credit Customers</h2>
            <span className="card-head-note">Outstanding, all time</span>
          </div>
          {topCustomers.length === 0 ? (
            <EmptyState title="No outstanding credit" hint="Customers who owe money will appear here." />
          ) : (
            <ul className="simple-list">
              {topCustomers.map((c) => (
                <li key={c.id}>
                  <div>
                    <p className="list-main">{c.name}</p>
                    {c.phone ? <p className="list-sub">{c.phone}</p> : null}
                  </div>
                  <span className="amount amount-credit">{formatMoney(c.balance, currency)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
