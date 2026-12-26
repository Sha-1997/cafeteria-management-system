import { useRef, useState } from 'react';
import { addSale, deleteSale, updateSale } from '../store.js';
import {
  formatDate,
  formatMoney,
  sumBy,
  todayISO,
  validateAmount,
  validateDate,
  validateNote,
} from '../utils.js';
import { ConfirmDialog, EmptyState, Field, Icon, Modal, PageHead } from '../components/ui.jsx';

const blankForm = () => ({ date: todayISO(), amount: '', note: '' });

export default function Sales({ state, showToast }) {
  const { currency } = state.settings;
  const [form, setForm] = useState(null); // null = closed; {id?} = open
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [toDelete, setToDelete] = useState(null);
  const savingRef = useRef(false);

  const sales = [...state.sales].sort(
    (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
  );
  const total = sumBy(sales, (s) => s.amount);

  function openAdd() {
    setErrors({});
    setForm({ ...blankForm() });
  }

  function openEdit(sale) {
    setErrors({});
    setForm({ id: sale.id, date: sale.date, amount: String(sale.amount), note: sale.note || '' });
  }

  function handleSubmit(e) {
    e.preventDefault();
    if (savingRef.current) return; // duplicate-submit protection
    const nextErrors = {
      date: validateDate(form.date),
      amount: validateAmount(form.amount),
      note: validateNote(form.note),
    };
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;

    savingRef.current = true;
    setSaving(true);
    try {
      if (form.id) {
        updateSale(form.id, form);
        showToast('Sales entry updated.');
      } else {
        addSale(form);
        showToast('Sales entry added.');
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
      deleteSale(toDelete.id);
      showToast('Sales entry deleted.');
    } catch (err) {
      showToast(err.message, 'error');
    }
    setToDelete(null);
  }

  return (
    <>
      <PageHead
        title="Sales"
        subtitle={`Total recorded: ${formatMoney(total, currency)}`}
        action={
          <button type="button" className="btn btn-primary" onClick={openAdd}>
            <Icon name="plus" size={16} /> Add Sales
          </button>
        }
      />

      <section className="card">
        {sales.length === 0 ? (
          <EmptyState title="No sales entries yet" hint="Tap “Add Sales” to record today's sales." />
        ) : (
          <ul className="entry-list">
            {sales.map((sale) => (
              <li key={sale.id} className="entry-row">
                <div className="entry-main">
                  <p className="list-main">{formatDate(sale.date)}</p>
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
            <Field label="Note (optional)" error={errors.note}>
              <input
                type="text"
                maxLength={200}
                placeholder="e.g. Full day sales"
                value={form.note}
                onChange={(e) => setForm({ ...form, note: e.target.value })}
              />
            </Field>
            <div className="form-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setForm(null)} disabled={saving}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving…' : form.id ? 'Save Changes' : 'Add Sales'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {toDelete && (
        <ConfirmDialog
          title="Delete sales entry?"
          message={`Delete the sales entry of ${formatMoney(toDelete.amount, currency)} on ${formatDate(toDelete.date)}? This cannot be undone.`}
          onConfirm={handleDelete}
          onCancel={() => setToDelete(null)}
        />
      )}
    </>
  );
}
