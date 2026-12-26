import { useRef, useState } from 'react';
import {
  addCreditEntry,
  addCustomer,
  customerBalance,
  deleteCreditEntry,
  deleteCustomer,
  updateCustomer,
} from '../store.js';
import {
  formatDate,
  formatMoney,
  sumBy,
  todayISO,
  validateAmount,
  validateDate,
  validateName,
  validateNote,
  validatePhone,
} from '../utils.js';
import { ConfirmDialog, EmptyState, Field, Icon, Modal, PageHead } from '../components/ui.jsx';

export default function Credit({ state, showToast }) {
  const { currency } = state.settings;
  const [customerForm, setCustomerForm] = useState(null); // {id?, name, phone}
  const [entryForm, setEntryForm] = useState(null); // {customer, type, date, amount, note}
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [expandedId, setExpandedId] = useState(null);
  const [confirm, setConfirm] = useState(null); // {title, message, action}
  const savingRef = useRef(false);

  const customers = state.customers
    .map((c) => ({ ...c, balance: customerBalance(c.id, state) }))
    .sort((a, b) => b.balance - a.balance || a.name.localeCompare(b.name));
  const totalOutstanding = sumBy(customers, (c) => c.balance);

  function runSaving(action, successMessage, close) {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      action();
      showToast(successMessage);
      close();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  function submitCustomer(e) {
    e.preventDefault();
    const nextErrors = {
      name: validateName(customerForm.name, 'Customer name'),
      phone: validatePhone(customerForm.phone),
    };
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;
    if (customerForm.id) {
      runSaving(
        () => updateCustomer(customerForm.id, customerForm),
        'Customer updated.',
        () => setCustomerForm(null),
      );
    } else {
      runSaving(
        () => addCustomer(customerForm),
        'Customer added.',
        () => setCustomerForm(null),
      );
    }
  }

  function submitEntry(e) {
    e.preventDefault();
    const balance = customerBalance(entryForm.customer.id, state);
    let amountError = validateAmount(entryForm.amount);
    if (!amountError && entryForm.type === 'payment' && Number(entryForm.amount) > balance) {
      amountError =
        balance === 0
          ? 'This customer has no outstanding balance to pay.'
          : `Payment cannot be more than the outstanding balance (${formatMoney(balance, currency)}).`;
    }
    const nextErrors = {
      date: validateDate(entryForm.date),
      amount: amountError,
      note: validateNote(entryForm.note),
    };
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;
    runSaving(
      () =>
        addCreditEntry({
          customerId: entryForm.customer.id,
          type: entryForm.type,
          date: entryForm.date,
          amount: entryForm.amount,
          note: entryForm.note,
        }),
      entryForm.type === 'credit' ? 'Credit given.' : 'Payment received.',
      () => setEntryForm(null),
    );
  }

  function historyFor(customerId) {
    return state.creditEntries
      .filter((entry) => entry.customerId === customerId)
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }

  return (
    <>
      <PageHead
        title="Credit"
        subtitle={`Total outstanding: ${formatMoney(totalOutstanding, currency)}`}
        action={
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setErrors({});
              setCustomerForm({ name: '', phone: '' });
            }}
          >
            <Icon name="plus" size={16} /> Add Customer
          </button>
        }
      />

      {customers.length === 0 ? (
        <section className="card">
          <EmptyState title="No credit customers yet" hint="Tap “Add Customer” to add your first one." />
        </section>
      ) : (
        <div className="customer-grid">
          {customers.map((customer) => {
            const expanded = expandedId === customer.id;
            const history = expanded ? historyFor(customer.id) : [];
            return (
              <section key={customer.id} className="card customer-card">
                <div className="customer-head">
                  <div>
                    <h2 className="customer-name">{customer.name}</h2>
                    {customer.phone ? <p className="list-sub">{customer.phone}</p> : null}
                  </div>
                  <div className="customer-balance">
                    <span className="balance-label">Balance</span>
                    <span className={customer.balance > 0 ? 'amount amount-credit' : 'amount amount-in'}>
                      {formatMoney(customer.balance, currency)}
                    </span>
                  </div>
                </div>

                <div className="customer-actions">
                  <button
                    type="button"
                    className="btn btn-small btn-amber"
                    onClick={() => {
                      setErrors({});
                      setEntryForm({ customer, type: 'credit', date: todayISO(), amount: '', note: '' });
                    }}
                  >
                    Give Credit
                  </button>
                  <button
                    type="button"
                    className="btn btn-small btn-primary"
                    disabled={customer.balance === 0}
                    title={customer.balance === 0 ? 'No outstanding balance' : undefined}
                    onClick={() => {
                      setErrors({});
                      setEntryForm({ customer, type: 'payment', date: todayISO(), amount: '', note: '' });
                    }}
                  >
                    Receive Payment
                  </button>
                  <button
                    type="button"
                    className="btn btn-small btn-ghost"
                    onClick={() => setExpandedId(expanded ? null : customer.id)}
                  >
                    {expanded ? 'Hide History' : 'History'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-small btn-ghost"
                    onClick={() => {
                      setErrors({});
                      setCustomerForm({ id: customer.id, name: customer.name, phone: customer.phone || '' });
                    }}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="btn btn-small btn-ghost-danger"
                    onClick={() =>
                      setConfirm({
                        title: 'Delete customer?',
                        message:
                          customer.balance > 0
                            ? `${customer.name} still owes ${formatMoney(customer.balance, currency)}. Deleting will also remove their full credit history. This cannot be undone.`
                            : `Delete ${customer.name} and their full credit history? This cannot be undone.`,
                        action: () => {
                          deleteCustomer(customer.id);
                          showToast('Customer deleted.');
                        },
                      })
                    }
                  >
                    Delete
                  </button>
                </div>

                {expanded && (
                  history.length === 0 ? (
                    <EmptyState title="No entries yet" hint="Credit and payments will appear here." />
                  ) : (
                    <ul className="entry-list history-list">
                      {history.map((entry) => (
                        <li key={entry.id} className="entry-row">
                          <div className="entry-main">
                            <p className="list-main">
                              {entry.type === 'credit' ? 'Credit given' : 'Payment received'}
                              <span className="list-date"> · {formatDate(entry.date)}</span>
                            </p>
                            {entry.note ? <p className="list-sub">{entry.note}</p> : null}
                          </div>
                          <span className={entry.type === 'credit' ? 'amount amount-credit' : 'amount amount-in'}>
                            {entry.type === 'credit' ? '+ ' : '− '}
                            {formatMoney(entry.amount, currency)}
                          </span>
                          <div className="row-actions">
                            <button
                              type="button"
                              className="btn btn-small btn-ghost-danger"
                              onClick={() =>
                                setConfirm({
                                  title: 'Delete entry?',
                                  message: `Delete this ${entry.type === 'credit' ? 'credit' : 'payment'} entry of ${formatMoney(entry.amount, currency)}? This cannot be undone.`,
                                  action: () => {
                                    try {
                                      deleteCreditEntry(entry.id);
                                      showToast('Entry deleted.');
                                    } catch (err) {
                                      showToast(err.message, 'error');
                                    }
                                  },
                                })
                              }
                            >
                              Delete
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )
                )}
              </section>
            );
          })}
        </div>
      )}

      {customerForm && (
        <Modal title={customerForm.id ? 'Edit Customer' : 'Add Customer'} onClose={() => setCustomerForm(null)}>
          <form onSubmit={submitCustomer} noValidate>
            <Field label="Customer name" error={errors.name}>
              <input
                type="text"
                maxLength={60}
                placeholder="e.g. Rashid"
                value={customerForm.name}
                onChange={(e) => setCustomerForm({ ...customerForm, name: e.target.value })}
              />
            </Field>
            <Field label="Phone (optional)" error={errors.phone}>
              <input
                type="tel"
                maxLength={20}
                placeholder="e.g. +971 50 123 4567"
                value={customerForm.phone}
                onChange={(e) => setCustomerForm({ ...customerForm, phone: e.target.value })}
              />
            </Field>
            <div className="form-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setCustomerForm(null)} disabled={saving}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving…' : customerForm.id ? 'Save Changes' : 'Add Customer'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {entryForm && (
        <Modal
          title={entryForm.type === 'credit' ? `Give Credit — ${entryForm.customer.name}` : `Receive Payment — ${entryForm.customer.name}`}
          onClose={() => setEntryForm(null)}
        >
          <form onSubmit={submitEntry} noValidate>
            {entryForm.type === 'payment' && (
              <p className="form-note">
                Outstanding balance: <strong>{formatMoney(customerBalance(entryForm.customer.id, state), currency)}</strong>
              </p>
            )}
            <Field label="Date" error={errors.date}>
              <input
                type="date"
                value={entryForm.date}
                max={todayISO()}
                onChange={(e) => setEntryForm({ ...entryForm, date: e.target.value })}
              />
            </Field>
            <Field label={`Amount (${currency})`} error={errors.amount}>
              <input
                type="text"
                inputMode="decimal"
                placeholder="e.g. 50"
                value={entryForm.amount}
                onChange={(e) => setEntryForm({ ...entryForm, amount: e.target.value })}
              />
            </Field>
            <Field label="Note (optional)" error={errors.note}>
              <input
                type="text"
                maxLength={200}
                placeholder={entryForm.type === 'credit' ? 'e.g. Lunch' : 'e.g. Cash'}
                value={entryForm.note}
                onChange={(e) => setEntryForm({ ...entryForm, note: e.target.value })}
              />
            </Field>
            <div className="form-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setEntryForm(null)} disabled={saving}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving…' : entryForm.type === 'credit' ? 'Give Credit' : 'Receive Payment'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {confirm && (
        <ConfirmDialog
          title={confirm.title}
          message={confirm.message}
          onConfirm={() => {
            confirm.action();
            setConfirm(null);
          }}
          onCancel={() => setConfirm(null)}
        />
      )}
    </>
  );
}
