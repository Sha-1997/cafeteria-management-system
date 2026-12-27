import { useState, type FormEvent } from 'react';
import type { Expense, FormErrors, PageProps, PeriodSelection } from '../types.js';
import { addExpense, deleteExpense, updateExpense } from '../store.js';
import {
  EXPENSE_CATEGORIES,
  filterByPeriod,
  formatDate,
  formatMoney,
  matchesSearch,
  periodRange,
  sumBy,
  todayISO,
  validateAmount,
  validateCategory,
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

type ExpenseForm = {
  id?: number;
  date: string;
  amount: string;
  category: string;
  paymentMethod: string;
  note: string;
};

const blankForm = (): ExpenseForm => ({
  date: todayISO(), amount: '', category: 'Vegetables', paymentMethod: 'Cash', note: '',
});

export default function Expenses({ state, showToast }: PageProps) {
  const { currency } = state.settings;
  const [form, setForm] = useState<ExpenseForm | null>(null);
  const [errors, setErrors] = useState<FormErrors>({});
  const [toDelete, setToDelete] = useState<Expense | null>(null);
  const [period, setPeriod] = useState<PeriodSelection>({
    period: 'month', from: todayISO(), to: todayISO(),
  });
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const { saving, run } = useSaving(showToast);

  const range = periodRange(period.period, period);
  const expenses = filterByPeriod(state.expenses, range)
    .filter((e) => categoryFilter === 'all' || e.category === categoryFilter)
    .filter((e) =>
      matchesSearch(search, [e.category, e.note, e.paymentMethod, formatDate(e.date), e.amount]),
    )
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  const total = sumBy(expenses, (e) => e.amount);

  function openAdd() {
    setErrors({});
    setForm(blankForm());
  }

  function openEdit(expense: Expense) {
    setErrors({});
    setForm({
      id: expense.id,
      date: expense.date,
      amount: String(expense.amount),
      category: expense.category,
      paymentMethod: expense.paymentMethod || 'Cash',
      note: expense.note || '',
    });
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    const nextErrors = {
      date: validateDate(form.date),
      amount: validateAmount(form.amount),
      category: validateCategory(form.category),
      paymentMethod: validatePaymentMethod(form.paymentMethod),
      note: validateNote(form.note),
    };
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;
    if (form.id) {
      const id = form.id;
      run(() => updateExpense(id, form), 'Expense updated.', () => setForm(null));
    } else {
      run(() => addExpense(form), 'Expense added.', () => setForm(null));
    }
  }

  return (
    <>
      <PageHead
        title="Expenses"
        subtitle={`Total (${range.label}): ${formatMoney(total, currency)}`}
        action={
          <button type="button" className="btn btn-primary" onClick={openAdd}>
            <Icon name="plus" size={16} /> Add Expense
          </button>
        }
      />

      <PeriodSelector value={period} onChange={setPeriod} label="Expenses period" />
      <div className="toolbar">
        <SearchBox value={search} onChange={setSearch} placeholder="Search expenses…" />
        <label className="inline-select">
          <span className="sr-only">Category</span>
          <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
            <option value="all">All categories</option>
            {EXPENSE_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
        </label>
      </div>

      <section className="card">
        {expenses.length === 0 ? (
          <EmptyState
            title="No expenses match"
            hint="Try a different period, category or search — or add a new expense."
          />
        ) : (
          <ul className="entry-list">
            {expenses.map((expense) => (
              <li key={expense.id} className="entry-row">
                <div className="entry-main">
                  <p className="list-main">
                    {expense.category}
                    <span className="list-date"> · {formatDate(expense.date)}</span>
                    <MethodBadge method={expense.paymentMethod} />
                  </p>
                  {expense.note ? <p className="list-sub">{expense.note}</p> : null}
                </div>
                <span className="amount amount-out">− {formatMoney(expense.amount, currency)}</span>
                <div className="row-actions">
                  <button type="button" className="btn btn-small btn-ghost" onClick={() => openEdit(expense)}>
                    Edit
                  </button>
                  <button type="button" className="btn btn-small btn-ghost-danger" onClick={() => setToDelete(expense)}>
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {form && (
        <Modal title={form.id ? 'Edit Expense' : 'Add Expense'} onClose={() => setForm(null)}>
          <form onSubmit={handleSubmit} noValidate>
            <Field label="Category" error={errors.category}>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              >
                {EXPENSE_CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
            </Field>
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
                placeholder="e.g. 150"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
              />
            </Field>
            <PaymentMethodField
              label="Paid by"
              value={form.paymentMethod}
              error={errors.paymentMethod}
              onChange={(paymentMethod) => setForm({ ...form, paymentMethod })}
            />
            <Field label="Note (optional)" error={errors.note}>
              <input
                type="text"
                maxLength={200}
                placeholder="e.g. Morning market"
                value={form.note}
                onChange={(e) => setForm({ ...form, note: e.target.value })}
              />
            </Field>
            <FormActions
              saving={saving}
              onCancel={() => setForm(null)}
              submitLabel={form.id ? 'Save Changes' : 'Add Expense'}
            />
          </form>
        </Modal>
      )}

      {toDelete && (
        <ConfirmDialog
          title="Delete expense?"
          message={`Delete the ${toDelete.category} expense of ${formatMoney(toDelete.amount, currency)} on ${formatDate(toDelete.date)}? This cannot be undone.`}
          onConfirm={() => {
            run(() => deleteExpense(toDelete.id), 'Expense deleted.', () => setToDelete(null));
          }}
          onCancel={() => setToDelete(null)}
        />
      )}
    </>
  );
}
