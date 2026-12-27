import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Currency, PeriodId, PeriodSelection, ShowToast } from '../types.js';
import { PAYMENT_METHODS, PERIODS, formatMoney, todayISO } from '../utils.js';

// Small shared UI pieces: icons, modal, confirm dialog, form field,
// period selector, search box, stat card, breakdown list, bar chart.

const ICON_PATHS: Record<string, string> = {
  dashboard: 'M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z',
  sales: 'M3 17l6-6 4 4 8-8M15 7h6v6',
  credit: 'M3 8h18v8H3zM3 11h18M7 15h4',
  expenses: 'M12 3v18M7 7c0-1.7 2.2-3 5-3s5 1.3 5 3-2 2.6-5 3-5 1.3-5 3 2.2 3 5 3 5-1.3 5-3',
  purchases: 'M3 4h2l2.4 12.2a1.5 1.5 0 001.5 1.2h8.9a1.5 1.5 0 001.5-1.2L21 8H6M9 21a1 1 0 100-2 1 1 0 000 2zM18 21a1 1 0 100-2 1 1 0 000 2z',
  inventory: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8',
  ledger: 'M6 3h12v18H6zM9 8h6M9 12h6M9 16h4',
  reports: 'M5 20V10M12 20V4M19 20v-7',
  settings: 'M12 9a3 3 0 100 6 3 3 0 000-6zM19 12a7 7 0 00-.1-1.2l2-1.5-2-3.4-2.3 1a7 7 0 00-2-1.2L14.2 3h-4l-.4 2.7a7 7 0 00-2 1.2l-2.3-1-2 3.4 2 1.5A7 7 0 005 12c0 .4 0 .8.1 1.2l-2 1.5 2 3.4 2.3-1a7 7 0 002 1.2l.4 2.7h4l.4-2.7a7 7 0 002-1.2l2.3 1 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  plus: 'M12 5v14M5 12h14',
  alert: 'M12 4L2.5 20h19zM12 10v4M12 17.5h.01',
};

export function Icon({ name, size = 20 }: { name: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={ICON_PATHS[name] || ICON_PATHS.dashboard} />
    </svg>
  );
}

interface ModalProps { title: string; onClose: () => void; children: ReactNode }

export function Modal({ title, onClose, children }: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Focus the first field only when the popup opens. This must run
  // once: onClose is a new function on every render, and depending on
  // it here would steal focus back to the first field on every
  // keystroke while typing in another input.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    document.addEventListener('keydown', onKey);
    const first = panelRef.current?.querySelector<HTMLElement>(
      'input, select, textarea, button',
    );
    first?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} ref={panelRef}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

interface ConfirmDialogProps {
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  title, message, confirmLabel = 'Delete', onConfirm, onCancel,
}: ConfirmDialogProps) {
  return (
    <Modal title={title} onClose={onCancel}>
      <p className="confirm-message">{message}</p>
      <div className="form-actions">
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="btn btn-danger" onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

interface FieldProps {
  label: string;
  error?: string | null;
  hint?: string;
  children: ReactNode;
}

export function Field({ label, error, hint, children }: FieldProps) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && !error ? <span className="field-hint">{hint}</span> : null}
      {error ? <span className="field-error">{error}</span> : null}
    </label>
  );
}

interface PaymentMethodFieldProps {
  value: string;
  onChange: (method: string) => void;
  error?: string | null;
  label?: string;
}

export function PaymentMethodField({
  value, onChange, error, label = 'Payment method',
}: PaymentMethodFieldProps) {
  return (
    <Field label={label} error={error}>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {PAYMENT_METHODS.map((method) => (
          <option key={method} value={method}>
            {method}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function MethodBadge({ method }: { method: string | null | undefined }) {
  if (!method) return null;
  return <span className="method-badge">{method}</span>;
}

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="empty-state">
      <p className="empty-title">{title}</p>
      {hint ? <p className="empty-hint">{hint}</p> : null}
    </div>
  );
}

/** Subtitle + action row under the top header (which carries the title). */
interface PageHeadProps {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}

export function PageHead({ title, subtitle, action }: PageHeadProps) {
  if (!subtitle && !action) return <h1 className="sr-only">{title}</h1>;
  return (
    <div className="page-head">
      <h1 className="sr-only">{title}</h1>
      <p className="page-subtitle">{subtitle}</p>
      {action}
    </div>
  );
}

/**
 * Period selector: Today / This Week / This Month / This Year /
 * All Time / Custom (from–to dates). Value: { period, from, to }.
 */
interface PeriodSelectorProps {
  value: PeriodSelection;
  onChange: (value: PeriodSelection) => void;
  label?: string;
  labels?: Partial<Record<PeriodId, string>>;
}

export function PeriodSelector({
  value, onChange, label = 'Period', labels = {},
}: PeriodSelectorProps) {
  const today = todayISO();
  const customInvalid =
    value.period === 'custom' && value.from && value.to && value.from > value.to;
  return (
    <div className="period-selector">
      <div className="filter-row period-chips" role="group" aria-label={label}>
        {PERIODS.map((p) => (
          <button
            key={p.id}
            type="button"
            className={value.period === p.id ? 'chip chip-active' : 'chip'}
            aria-pressed={value.period === p.id}
            onClick={() =>
              onChange({
                period: p.id,
                from: value.from || today,
                to: value.to || today,
              })
            }
          >
            {labels[p.id] || p.label}
          </button>
        ))}
      </div>
      {value.period === 'custom' && (
        <div className="custom-range">
          <label>
            From
            <input
              type="date"
              value={value.from || today}
              max={today}
              onChange={(e) => onChange({ ...value, from: e.target.value })}
            />
          </label>
          <label>
            To
            <input
              type="date"
              value={value.to || today}
              max={today}
              onChange={(e) => onChange({ ...value, to: e.target.value })}
            />
          </label>
          {customInvalid && (
            <span className="field-error">“From” date is after “To” date.</span>
          )}
        </div>
      )}
    </div>
  );
}

interface SearchBoxProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}

export function SearchBox({ value, onChange, placeholder = 'Search…' }: SearchBoxProps) {
  return (
    <div className="search-box">
      <input
        type="search"
        value={value}
        placeholder={placeholder}
        aria-label={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
      {value && (
        <button type="button" className="search-clear" onClick={() => onChange('')} aria-label="Clear search">
          ×
        </button>
      )}
    </div>
  );
}

interface StatCardProps {
  label: string;
  value: number;
  hint?: string;
  tone?: string;
  currency: Currency;
}

export function StatCard({ label, value, hint, tone = 'teal', currency }: StatCardProps) {
  return (
    <article className={`stat-card tone-${tone}`}>
      <p className="stat-label">{label}</p>
      <p className="stat-value">{formatMoney(value, currency)}</p>
      {hint ? <p className="stat-hint">{hint}</p> : null}
    </article>
  );
}

/** Horizontal bar breakdown: rows of { label, total } with share bars. */
export interface BreakdownRow { label: string; total: number }

interface BreakdownListProps {
  rows: BreakdownRow[];
  currency: Currency;
  emptyTitle: string;
  emptyHint?: string;
}

export function BreakdownList({
  rows, currency, emptyTitle, emptyHint,
}: BreakdownListProps) {
  if (rows.length === 0) return <EmptyState title={emptyTitle} hint={emptyHint} />;
  const max = Math.max(1, ...rows.map((r) => r.total));
  return (
    <ul className="breakdown-list">
      {rows.map((row) => (
        <li key={row.label}>
          <div className="breakdown-row">
            <span>{row.label}</span>
            <span className="amount">{formatMoney(row.total, currency)}</span>
          </div>
          <div className="breakdown-track">
            <div
              className="breakdown-fill"
              style={{ width: `${Math.max(2, (row.total / max) * 100)}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * Sales vs money-out bar chart. data: [{ label, sub, sales, out }]
 * (buckets computed by the page using utils.chartBuckets).
 */
export interface ChartDatum {
  label: string;
  sub?: string;
  sales: number;
  out: number;
}

interface BarChartProps {
  data: ChartDatum[];
  currency: Currency;
  outLabel?: string;
}

export function BarChart({ data, currency, outLabel = 'Expenses' }: BarChartProps) {
  const max = Math.max(1, ...data.flatMap((d) => [d.sales, d.out]));
  return (
    <div
      className="chart"
      style={{ gridTemplateColumns: `repeat(${Math.max(1, data.length)}, 1fr)` }}
      role="img"
      aria-label={`Bar chart of sales versus ${outLabel.toLowerCase()}`}
    >
      {data.map((bucket, i) => (
        <div key={`${bucket.label}-${i}`} className="chart-day">
          <div className="chart-bars">
            <div
              className="bar bar-sales"
              style={{ height: `${Math.max(2, (bucket.sales / max) * 100)}%` }}
              title={`Sales: ${formatMoney(bucket.sales, currency)}`}
            />
            <div
              className="bar bar-expenses"
              style={{ height: `${Math.max(2, (bucket.out / max) * 100)}%` }}
              title={`${outLabel}: ${formatMoney(bucket.out, currency)}`}
            />
          </div>
          <p className="chart-label">
            {bucket.label}
            {bucket.sub ? <span>{bucket.sub}</span> : null}
          </p>
        </div>
      ))}
    </div>
  );
}

export function ChartLegend({ outLabel = 'Expenses' }: { outLabel?: string }) {
  return (
    <div className="legend">
      <span><i className="dot dot-sales" /> Sales</span>
      <span><i className="dot dot-expenses" /> {outLabel}</span>
    </div>
  );
}

/**
 * Duplicate-submit guard + toast handling shared by all forms.
 * run(action, successMessage, close) — action throws on invalid data.
 */
export function useSaving(showToast: ShowToast) {
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  async function run(
    action: () => Promise<unknown>,
    successMessage?: string,
    close?: () => void,
  ): Promise<void> {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await action();
      if (successMessage) showToast(successMessage);
      if (close) close();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Something went wrong.', 'error');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return { saving, run };
}

interface FormActionsProps {
  saving: boolean;
  onCancel: () => void;
  submitLabel: string;
}

export function FormActions({ saving, onCancel, submitLabel }: FormActionsProps) {
  return (
    <div className="form-actions">
      <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={saving}>
        Cancel
      </button>
      <button type="submit" className="btn btn-primary" disabled={saving}>
        {saving ? 'Saving…' : submitLabel}
      </button>
    </div>
  );
}
