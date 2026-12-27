import { useState, type FormEvent } from 'react';
import type { FormErrors, PageProps, PeriodSelection, Sale } from '../types.js';
import { addSale, deleteSale, updateSale } from '../store.js';
import {
  filterByPeriod,
  formatDate,
  formatMoney,
  matchesSearch,
  periodRange,
  sumBy,
  todayISO,
  validateAmount,
  validateDate,
  validateNote,
  validatePaymentMethod,
} from '../utils.js';
import {
  ConfirmDialog,
  EmptyState,
  Field,
  FormActions,
  Icon,
  MethodBadge,
  Modal,
  PageHead,
  PaymentMethodField,
  PeriodSelector,
  SearchBox,
  useSaving,
} from '../components/ui.js';

type SaleForm = {
  id?: number;
  date: string;
  amount: string;
  paymentMethod: string;
  note: string;
};

const blankForm = (): SaleForm => ({
  date: todayISO(), amount: '', paymentMethod: 'Cash', note: '',
});

export default function Sales({ state, showToast }: PageProps) {
  const { currency } = state.settings;
  const [form, setForm] = useState<SaleForm | null>(null); // null = closed
  const [errors, setErrors] = useState<FormErrors>({});
  const [toDelete, setToDelete] = useState<Sale | null>(null);
  const [period, setPeriod] = useState<PeriodSelection>({
    period: 'all', from: todayISO(), to: todayISO(),
  });
  const [search, setSearch] = useState('');
  const { saving, run } = useSaving(showToast);

  const range = periodRange(period.period, period);
  const sales = filterByPeriod(state.sales, range)
    .filter((s) => matchesSearch(search, [s.note, s.paymentMethod, formatDate(s.date), s.amount]))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  const total = sumBy(sales, (s) => s.amount);

  function openAdd() {
    setErrors({});
    setForm(blankForm());
  }

  function openEdit(sale: Sale) {
    setErrors({});
    setForm({
      id: sale.id,
      date: sale.date,
      amount: String(sale.amount),
      paymentMethod: sale.paymentMethod || 'Cash',
      note: sale.note || '',
    });
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    const nextErrors = {
      date: validateDate(form.date),
      amount: validateAmount(form.amount),
      paymentMethod: validatePaymentMethod(form.paymentMethod),
      note: validateNote(form.note),
    };
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;
    if (form.id) {
      const id = form.id;
      run(() => updateSale(id, form), 'Sales entry updated.', () => setForm(null));
    } else {
      run(() => addSale(form), 'Sales entry added.', () => setForm(null));
    }
  }

  return (
    <>
      <PageHead
        title="Sales"
        subtitle={`Total (${range.label}): ${formatMoney(total, currency)}`}
        action={
          <button type="button" className="btn btn-primary" onClick={openAdd}>
            <Icon name="plus" size={16} /> Add Sales
          </button>
        }
      />

      <PeriodSelector value={period} onChange={setPeriod} label="Sales period" />
      <SearchBox value={search} onChange={setSearch} placeholder="Search sales (note, method, date)…" />

      <section className="card">
        {sales.length === 0 ? (
          <EmptyState
            title={search || period.period !== 'all' ? 'No sales match' : 'No sales entries yet'}
            hint={
              search || period.period !== 'all'
                ? 'Try a different period or search.'
                : 'Tap “Add Sales” to record today’s sales.'
            }
          />
        ) : (
          <ul className="entry-list">
            {sales.map((sale) => (
              <li key={sale.id} className="entry-row">
                <div className="entry-main">
                  <p className="list-main">
                    {formatDate(sale.date)}
                    <MethodBadge method={sale.paymentMethod} />
                  </p>
                  {sale.note ? <p className="list-sub">{sale.note}</p> : null}
                </div>
                <span className="amount amount-in">+ {formatMoney(sale.amount, currency)}</span>
                <div className="row-actions">
                  <button type="button" className="btn btn-small btn-ghost" onClick={() => openEdit(sale)}>
                    Edit
                  </button>
                  <button type="button" className="btn btn-small btn-ghost-danger" onClick={() => setToDelete(sale)}>
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {form && (
        <Modal title={form.id ? 'Edit Sales Entry' : 'Add Sales'} onClose={() => setForm(null)}>
          <form onSubmit={handleSubmit} noValidate>
            <Field label="Date" error={errors.date}>
              <input
                type="date"
                value={form.date}
                max={todayISO()}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
              />
            </Field>
            <Field label={`Amount (${currency})`} error={errors.amount}>
              <input
                type="text"
                inputMode="decimal"
                placeholder="e.g. 1250.50"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
              />
            </Field>
            <PaymentMethodField
              label="Received by"
              value={form.paymentMethod}
              error={errors.paymentMethod}
              onChange={(paymentMethod) => setForm({ ...form, paymentMethod })}
            />
            <Field label="Note (optional)" error={errors.note}>
              <input
                type="text"
                maxLength={200}
                placeholder="e.g. Full day sales"
                value={form.note}
                onChange={(e) => setForm({ ...form, note: e.target.value })}
              />
            </Field>
            <FormActions
              saving={saving}
              onCancel={() => setForm(null)}
              submitLabel={form.id ? 'Save Changes' : 'Add Sales'}
            />
          </form>
        </Modal>
      )}

      {toDelete && (
        <ConfirmDialog
          title="Delete sales entry?"
          message={`Delete the sales entry of ${formatMoney(toDelete.amount, currency)} on ${formatDate(toDelete.date)}? This cannot be undone.`}
          onConfirm={() => {
            run(() => deleteSale(toDelete.id), 'Sales entry deleted.', () => setToDelete(null));
          }}
          onCancel={() => setToDelete(null)}
        />
      )}
    </>
  );
}
