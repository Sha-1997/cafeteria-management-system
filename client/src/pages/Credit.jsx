import { useState } from 'react';
import {
  addCreditEntry,
  addCustomer,
  createPaymentLink,
  customerBalance,
  deleteCreditEntry,
  deleteCustomer,
  loadState,
  totalOutstandingCredit,
  updateCustomer,
} from '../store.js';
import {
  formatDate,
  formatMoney,
  matchesSearch,
  sumBy,
  todayISO,
  validateAmount,
  validateDate,
  validateName,
  validateNote,
  validatePaymentMethod,
  validatePhone,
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
  SearchBox,
  useSaving,
} from '../components/ui.jsx';

export default function Credit({ state, showToast }) {
  const { currency } = state.settings;
  const [customerForm, setCustomerForm] = useState(null); // {id?, name, phone}
  const [entryForm, setEntryForm] = useState(null); // {customer, type, date, amount, paymentMethod, note}
  const [linkForm, setLinkForm] = useState(null); // {customer, amount, result, error}
  const [errors, setErrors] = useState({});
  const [expandedId, setExpandedId] = useState(null);
  const [confirm, setConfirm] = useState(null); // {title, message, action}
  const [search, setSearch] = useState('');
  const { saving, run } = useSaving(showToast);

  const customers = state.customers
    .map((c) => ({ ...c, balance: customerBalance(c.id, state) }))
    .filter((c) => matchesSearch(search, [c.name, c.phone]))
    .sort((a, b) => b.balance - a.balance || a.name.localeCompare(b.name));
  const totalOutstanding = totalOutstandingCredit(state);
  const totalGiven = sumBy(
    state.creditEntries.filter((e) => e.type === 'credit'),
    (e) => e.amount,
  );
  const totalCollected = sumBy(
    state.creditEntries.filter((e) => e.type === 'payment'),
    (e) => e.amount,
  );

  function submitCustomer(e) {
    e.preventDefault();
    const nextErrors = {
      name: validateName(customerForm.name, 'Customer name'),
      phone: validatePhone(customerForm.phone),
    };
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;
    if (customerForm.id) {
      run(() => updateCustomer(customerForm.id, customerForm), 'Customer updated.', () =>
        setCustomerForm(null),
      );
    } else {
      run(() => addCustomer(customerForm), 'Customer added.', () => setCustomerForm(null));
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
      paymentMethod:
        entryForm.type === 'payment' ? validatePaymentMethod(entryForm.paymentMethod) : null,
      note: validateNote(entryForm.note),
    };
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;
    run(
      () =>
        addCreditEntry({
          customerId: entryForm.customer.id,
          type: entryForm.type,
          date: entryForm.date,
          amount: entryForm.amount,
          paymentMethod: entryForm.paymentMethod,
          note: entryForm.note,
        }),
      entryForm.type === 'credit' ? 'Credit given.' : 'Payment received.',
      () => setEntryForm(null),
    );
  }

  function submitLink(e) {
    e.preventDefault();
    const balance = customerBalance(linkForm.customer.id, state);
    let amountError = validateAmount(linkForm.amount);
    if (!amountError && Number(linkForm.amount) > balance) {
      amountError = `Payment link cannot be more than the outstanding balance (${formatMoney(balance, currency)}).`;
    }
    setErrors({ amount: amountError });
    if (amountError) return;
    run(async () => {
      try {
        const result = await createPaymentLink(linkForm.customer.id, linkForm.amount);
        setLinkForm((current) => ({ ...current, result, error: null }));
      } catch (err) {
        // e.g. gateway keys not set up yet — show it inside the modal.
        setLinkForm((current) => ({ ...current, result: null, error: err.message }));
        throw err;
      }
    }, 'Payment link created.');
  }

  function linksFor(customerId) {
    return (state.paymentLinks || []).filter((link) => link.customerId === customerId);
  }

  function whatsappUrl(customer, link) {
    const text =
      `Hello ${customer.name}, please pay ${formatMoney(link.amount, link.currency)} ` +
      `towards your cafeteria credit balance using this secure link: ${link.url}`;
    const digits = (customer.phone || '').replace(/\D/g, '');
    return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
  }

  async function copyLink(url) {
    try {
      await navigator.clipboard.writeText(url);
      showToast('Payment link copied.');
    } catch {
      showToast('Could not copy — long-press the link to copy it.', 'error');
    }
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
        subtitle={`Outstanding: ${formatMoney(totalOutstanding, currency)} · Given: ${formatMoney(totalGiven, currency)} · Collected: ${formatMoney(totalCollected, currency)}`}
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

      <SearchBox value={search} onChange={setSearch} placeholder="Search customers (name or phone)…" />

      {customers.length === 0 ? (
        <section className="card">
          <EmptyState
            title={search ? 'No customers match' : 'No credit customers yet'}
            hint={search ? 'Try a different search.' : 'Tap “Add Customer” to add your first one.'}
          />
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
                    <span className="balance-label">Balance owed</span>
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
                      setEntryForm({
                        customer, type: 'credit', date: todayISO(),
                        amount: '', paymentMethod: 'Cash', note: '',
                      });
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
                      setEntryForm({
                        customer, type: 'payment', date: todayISO(),
                        amount: '', paymentMethod: 'Cash', note: '',
                      });
                    }}
                  >
                    Receive Payment
                  </button>
                  <button
                    type="button"
                    className="btn btn-small btn-ghost"
                    disabled={customer.balance === 0}
                    title={customer.balance === 0 ? 'No outstanding balance' : 'Send a card/UPI payment link'}
                    onClick={() => {
                      setErrors({});
                      setLinkForm({
                        customer,
                        amount: String(customer.balance),
                        result: null,
                        error: null,
                      });
                    }}
                  >
                    Payment Link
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
                        action: async () => {
                          try {
                            await deleteCustomer(customer.id);
                            showToast('Customer deleted.');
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

                {expanded && linksFor(customer.id).length > 0 && (
                  <div className="payment-links">
                    <div className="payment-links-head">
                      <span>Online payment links</span>
                      <button
                        type="button"
                        className="btn btn-small btn-ghost"
                        onClick={() => loadState().catch((err) => showToast(err.message, 'error'))}
                      >
                        Refresh status
                      </button>
                    </div>
                    <ul className="entry-list">
                      {linksFor(customer.id).slice(0, 5).map((link) => (
                        <li key={link.id} className="entry-row">
                          <div className="entry-main">
                            <p className="list-main">
                              {formatMoney(link.amount, link.currency)}
                              <span className="list-date"> · {link.gateway === 'stripe' ? 'Stripe (card)' : 'Razorpay (UPI/card)'}</span>
                              <span className={`method-badge link-status-${link.status}`}>{link.status}</span>
                            </p>
                            {link.status === 'pending' && link.url ? (
                              <p className="list-sub payment-link-url">{link.url}</p>
                            ) : null}
                          </div>
                          {link.status === 'pending' && link.url ? (
                            <div className="row-actions">
                              <button type="button" className="btn btn-small btn-ghost" onClick={() => copyLink(link.url)}>
                                Copy
                              </button>
                            </div>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {expanded &&
                  (history.length === 0 ? (
                    <EmptyState title="No entries yet" hint="Credit and payments will appear here." />
                  ) : (
                    <ul className="entry-list history-list">
                      {history.map((entry) => (
                        <li key={entry.id} className="entry-row">
                          <div className="entry-main">
                            <p className="list-main">
                              {entry.type === 'credit' ? 'Credit given' : 'Payment received'}
                              <span className="list-date"> · {formatDate(entry.date)}</span>
                              {entry.type === 'payment' && (
                                <MethodBadge method={entry.paymentMethod} />
                              )}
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
                                  action: async () => {
                                    try {
                                      await deleteCreditEntry(entry.id);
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
                  ))}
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
            <FormActions
              saving={saving}
              onCancel={() => setCustomerForm(null)}
              submitLabel={customerForm.id ? 'Save Changes' : 'Add Customer'}
            />
          </form>
        </Modal>
      )}

      {entryForm && (
        <Modal
          title={
            entryForm.type === 'credit'
              ? `Give Credit — ${entryForm.customer.name}`
              : `Receive Payment — ${entryForm.customer.name}`
          }
          onClose={() => setEntryForm(null)}
        >
          <form onSubmit={submitEntry} noValidate>
            {entryForm.type === 'payment' && (
              <p className="form-note">
                Outstanding balance:{' '}
                <strong>{formatMoney(customerBalance(entryForm.customer.id, state), currency)}</strong>
                <br />
                For money already received (cash/card machine/bank). Online
                link payments are recorded automatically — do not enter them
                here again.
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
            {entryForm.type === 'payment' && (
              <PaymentMethodField
                label="Received by"
                value={entryForm.paymentMethod}
                error={errors.paymentMethod}
                onChange={(paymentMethod) => setEntryForm({ ...entryForm, paymentMethod })}
              />
            )}
            <Field label="Note (optional)" error={errors.note}>
              <input
                type="text"
                maxLength={200}
                placeholder={entryForm.type === 'credit' ? 'e.g. Lunch' : 'e.g. Part payment'}
                value={entryForm.note}
                onChange={(e) => setEntryForm({ ...entryForm, note: e.target.value })}
              />
            </Field>
            <FormActions
              saving={saving}
              onCancel={() => setEntryForm(null)}
              submitLabel={entryForm.type === 'credit' ? 'Give Credit' : 'Receive Payment'}
            />
          </form>
        </Modal>
      )}

      {linkForm && (
        <Modal
          title={`Payment Link — ${linkForm.customer.name}`}
          onClose={() => setLinkForm(null)}
        >
          <form onSubmit={submitLink} noValidate>
            <p className="form-note">
              Outstanding balance:{' '}
              <strong>{formatMoney(customerBalance(linkForm.customer.id, state), currency)}</strong>
              <br />
              Customer pays online; payment is recorded automatically when it
              succeeds. The full balance is filled in — change it to collect a
              smaller part amount now.
            </p>
            <Field label={`Amount (${currency})`} error={errors.amount}>
              <input
                type="text"
                inputMode="decimal"
                placeholder="e.g. 50"
                value={linkForm.amount}
                onChange={(e) =>
                  setLinkForm({ ...linkForm, amount: e.target.value, result: null, error: null })
                }
              />
            </Field>
            {linkForm.error && <p className="form-note form-note-error">{linkForm.error}</p>}
            {linkForm.result && (
              <div className="form-note">
                <p>
                  Link ready ({linkForm.result.gateway === 'stripe' ? 'Stripe' : 'Razorpay'}):{' '}
                  <strong>{formatMoney(linkForm.result.amount, linkForm.result.currency)}</strong>
                </p>
                <p className="payment-link-url">{linkForm.result.url}</p>
                <div className="payment-link-actions">
                  <button type="button" className="btn btn-small btn-primary" onClick={() => copyLink(linkForm.result.url)}>
                    Copy Link
                  </button>
                  <a
                    className="btn btn-small btn-ghost"
                    href={whatsappUrl(linkForm.customer, linkForm.result)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Send on WhatsApp
                  </a>
                </div>
                <p className="list-sub">
                  When the customer pays, the payment is recorded here automatically.
                </p>
              </div>
            )}
            <FormActions
              saving={saving}
              onCancel={() => setLinkForm(null)}
              submitLabel="Generate Link"
            />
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
