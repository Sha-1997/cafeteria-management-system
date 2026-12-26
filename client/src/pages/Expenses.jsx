import { useRef, useState } from 'react';
import { addExpense, deleteExpense, updateExpense } from '../store.js';
import {
  EXPENSE_CATEGORIES,
  formatDate,
  formatMoney,
  sumBy,
  todayISO,
  validateAmount,
  validateCategory,
  validateDate,
  validateNote,
} from '../utils.js';
import { ConfirmDialog, EmptyState, Field, Icon, Modal, PageHead } from '../components/ui.jsx';

const blankForm = () => ({ date: todayISO(), amount: '', category: 'Vegetables', note: '' });

export default function Expenses({ state, showToast }) {
  const { currency } = state.settings;
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [toDelete, setToDelete] = useState(null);
  const savingRef = useRef(false);

  const expenses = [...state.expenses].sort(
    (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
  );
  const total = sumBy(expenses, (e) => e.amount);

  function openAdd() {
    setErrors({});
    setForm(blankForm());
  }

  function openEdit(expense) {
    setErrors({});
    setForm({
      id: expense.id,
      date: expense.date,
      amount: String(expense.amount),
      category: expense.category,
      note: expense.note || '',
    });
  }

  function handleSubmit(e) {
    e.preventDefault();
    if (savingRef.current) return; // duplicate-submit protection
    const nextErrors = {
      date: validateDate(form.date),
      amount: validateAmount(form.amount),
      category: validateCategory(form.category),
      note: validateNote(form.note),
    };
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;

    savingRef.current = true;
    setSaving(true);
    try {
      if (form.id) {
        updateExpense(form.id, form);
        showToast('Expense updated.');
      } else {
        addExpense(form);
        showToast('Expense added.');
      }
      setForm(null);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  function handleDelete() {
    try {
      deleteExpense(toDelete.id);
      showToast('Expense deleted.');
    } catch (err) {
      showToast(err.message, 'error');
    }
    setToDelete(null);
  }

  return (
    <>
      <PageHead
        title="Expenses"
        subtitle={`Total recorded: ${formatMoney(total, currency)}`}
        action={
          <button type="button" className="btn btn-primary" onClick={openAdd}>
            <Icon name="plus" size={16} /> Add Expense
          </button>
        }
      />

      <section className="card">
        {expenses.length === 0 ? (
          <EmptyState title="No expenses yet" hint="Tap “Add Expense” to record a cost." />
        ) : (
          <ul className="entry-list">
            {expenses.map((expense) => (
              <li key={expense.id} className="entry-row">
                <div className="entry-main">
                  <p className="list-main">
                    {expense.category}
                    <span className="list-date"> · {formatDate(expense.date)}</span>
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
            <Field label="Note (optional)" error={errors.note}>
              <input
                type="text"
                maxLength={200}
                placeholder="e.g. Morning market"
                value={form.note}
                onChange={(e) => setForm({ ...form, note: e.target.value })}
              />
            </Field>
            <div className="form-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setForm(null)} disabled={saving}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving…' : form.id ? 'Save Changes' : 'Add Expense'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {toDelete && (
        <ConfirmDialog
          title="Delete expense?"
          message={`Delete the ${toDelete.category} expense of ${formatMoney(toDelete.amount, currency)} on ${formatDate(toDelete.date)}? This cannot be undone.`}
          onConfirm={handleDelete}
          onCancel={() => setToDelete(null)}
        />
      )}
    </>
  );
}
