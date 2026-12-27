import { useEffect, useRef, useState, type FormEvent } from 'react';
import type {
  ConfirmState, Customer, EntryType, FormErrors, PageProps, PaymentLink,
} from '../types.js';

type CustomerWithBalance = Customer & { balance: number };

type CustomerForm = { id?: number; name: string; phone: string };

type EntryForm = {
  customer: CustomerWithBalance;
  type: EntryType;
  date: string;
  amount: string;
  paymentMethod: string;
  note: string;
};

type ReceiveForm = {
  customer: CustomerWithBalance;
  amount: string;
  method: string;
  date: string;
  note: string;
  linkResult: PaymentLink | null;
  linkError: string | null;
};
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
  SearchBox,
  useSaving,
} from '../components/ui.js';

export default function Credit({ state, showToast }: PageProps) {
  const { currency } = state.settings;
  const [customerForm, setCustomerForm] = useState<CustomerForm | null>(null);
  const [entryForm, setEntryForm] = useState<EntryForm | null>(null); // Give Credit only
  // One Receive Payment popup. Manual Save is for Cash (money in hand)
  // and Card Machine (tap succeeded on the POS machine in the shop).
  // Online Payment Link has NO manual save: a secure Stripe link
  // auto-generates for the typed amount, the customer pays on Stripe's
  // page, and only the verified webhook saves it to the database and
  // drops the balance — so an online payment can never be recorded
  // before the money really arrives.
  const [receiveForm, setReceiveForm] = useState<ReceiveForm | null>(null);
  const [linkGenerating, setLinkGenerating] = useState(false);
  const linkRequestRef = useRef(0);
  const [errors, setErrors] = useState<FormErrors>({});
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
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

  function submitCustomer(e: FormEvent) {
    e.preventDefault();
    if (!customerForm) return;
    const nextErrors = {
      name: validateName(customerForm.name, 'Customer name'),
      phone: validatePhone(customerForm.phone),
    };
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;
    if (customerForm.id) {
      const id = customerForm.id;
      run(() => updateCustomer(id, customerForm), 'Customer updated.', () =>
        setCustomerForm(null),
      );
    } else {
      run(() => addCustomer(customerForm), 'Customer added.', () => setCustomerForm(null));
    }
  }

  function submitEntry(e: FormEvent) {
    e.preventDefault();
    if (!entryForm) return;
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

  const RECEIVE_METHODS = ['Cash', 'Card Machine', 'Online Payment Link'];
  const isOnlineMethod = (method: string): boolean => method === 'Online Payment Link';

  function receiveAmountError(
    customer: CustomerWithBalance,
    amount: string,
  ): string | null {
    const balance = customerBalance(customer.id, state);
    let amountError = validateAmount(amount);
    if (!amountError && Number(amount) > balance) {
      amountError =
        balance === 0
          ? 'This customer has no outstanding balance to pay.'
          : `Payment cannot be more than the outstanding balance (${formatMoney(balance, currency)}).`;
    }
    return amountError;
  }

  async function generateLink(
    customer: CustomerWithBalance,
    amount: string,
  ): Promise<void> {
    const amountError = receiveAmountError(customer, amount);
    setErrors({ amount: amountError });
    if (amountError) return;
    const requestId = ++linkRequestRef.current;
    setLinkGenerating(true);
    try {
      const result = await createPaymentLink(customer.id, amount);
      if (linkRequestRef.current !== requestId) return; // a newer amount superseded this
      setReceiveForm((current) =>
        current && current.customer.id === customer.id
          ? { ...current, linkResult: result, linkError: null }
          : current,
      );
    } catch (err) {
      if (linkRequestRef.current !== requestId) return;
      // e.g. gateway keys not set up yet — show it inside the modal.
      setReceiveForm((current) =>
        current && current.customer.id === customer.id
          ? {
              ...current,
              linkResult: null,
              linkError: err instanceof Error ? err.message : 'Could not create link.',
            }
          : current,
      );
    } finally {
      if (linkRequestRef.current === requestId) setLinkGenerating(false);
    }
  }

  // When Online Payment Link is selected, auto-generate the payment link
  // for the typed amount and regenerate (debounced) when the amount
  // changes — no Generate click needed. Partial amounts are normal:
  // e.g. balance 140, link for 40 today, the remaining 100 stays owed.
  useEffect(() => {
    if (!receiveForm || !isOnlineMethod(receiveForm.method)) return undefined;
    const timer = setTimeout(() => {
      generateLink(receiveForm.customer, receiveForm.amount);
    }, 700);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [receiveForm?.customer.id, receiveForm?.amount, receiveForm?.method]);

  // If the customer pays through the link (e.g. in another browser)
  // while this popup is open, the webhook saves it server-side and the
  // auto-refresh brings the paid status here — then close the popup
  // automatically and confirm with a toast. No manual save, no refresh.
  useEffect(() => {
    const currentLink = receiveForm?.linkResult;
    if (!receiveForm || !currentLink) return;
    const paid = (state.paymentLinks || []).find(
      (link) => link.id === currentLink.id && link.status === 'paid',
    );
    if (paid) {
      const remaining = customerBalance(receiveForm.customer.id, state);
      showToast(
        `Payment received: ${formatMoney(paid.amount, paid.currency)} from ${receiveForm.customer.name}. Balance saved — remaining ${formatMoney(remaining, currency)}.`,
      );
      setReceiveForm(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.paymentLinks, receiveForm?.linkResult?.id]);

  function submitReceive(e: FormEvent) {
    e.preventDefault();
    if (!receiveForm) return;
    if (isOnlineMethod(receiveForm.method)) {
      // No manual save for Online Payment Link: the gateway webhook
      // records the payment only after Stripe success.
      // Submitting here only retries link generation.
      generateLink(receiveForm.customer, receiveForm.amount);
      return;
    }
    const nextErrors = {
      date: validateDate(receiveForm.date),
      amount: receiveAmountError(receiveForm.customer, receiveForm.amount),
      note: validateNote(receiveForm.note),
    };
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;
    run(
      () =>
        addCreditEntry({
          customerId: receiveForm.customer.id,
          type: 'payment',
          date: receiveForm.date,
          amount: receiveForm.amount,
          // Manual save path: Cash, or Card Machine stored as 'Card'.
          paymentMethod: receiveForm.method === 'Card Machine' ? 'Card' : 'Cash',
          note: receiveForm.note,
        }),
      'Payment received.',
      () => setReceiveForm(null),
    );
  }

  function linksFor(customerId: number): PaymentLink[] {
    return (state.paymentLinks || []).filter((link) => link.customerId === customerId);
  }

  function whatsappUrl(customer: CustomerWithBalance, link: PaymentLink): string {
    const text =
      `Hello ${customer.name}, please pay ${formatMoney(link.amount, link.currency)} ` +
      `towards your cafeteria credit balance using this secure link: ${link.url}`;
    const digits = (customer.phone || '').replace(/\D/g, '');
    return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
  }

  async function copyLink(url: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(url);
      showToast('Payment link copied.');
    } catch {
      showToast('Could not copy — long-press the link to copy it.', 'error');
    }
  }

  function historyFor(customerId: number) {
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
                      setReceiveForm({
                        customer,
                        amount: String(customer.balance),
                        method: 'Cash',
                        date: todayISO(),
                        note: '',
                        linkResult: null,
                        linkError: null,
                      });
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
                        action: async () => {
                          try {
                            await deleteCustomer(customer.id);
                            showToast('Customer deleted.');
                          } catch (err) {
                            showToast(err instanceof Error ? err.message : 'Something went wrong.', 'error');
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
                        onClick={() => loadState().catch((err) => showToast(err instanceof Error ? err.message : 'Something went wrong.', 'error'))}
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
                                      showToast(err instanceof Error ? err.message : 'Something went wrong.', 'error');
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
          title={`Give Credit — ${entryForm.customer.name}`}
          onClose={() => setEntryForm(null)}
        >
          <form onSubmit={submitEntry} noValidate>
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
                placeholder="e.g. Lunch"
                value={entryForm.note}
                onChange={(e) => setEntryForm({ ...entryForm, note: e.target.value })}
              />
            </Field>
            <FormActions
              saving={saving}
              onCancel={() => setEntryForm(null)}
              submitLabel="Give Credit"
            />
          </form>
        </Modal>
      )}

      {receiveForm && (
        <Modal
          title={`Receive Payment — ${receiveForm.customer.name}`}
          onClose={() => setReceiveForm(null)}
        >
          <form onSubmit={submitReceive} noValidate>
            <p className="form-note">
              Outstanding balance:{' '}
              <strong>{formatMoney(customerBalance(receiveForm.customer.id, state), currency)}</strong>
              <br />
              {isOnlineMethod(receiveForm.method)
                ? 'Payment happens through this secure link — the customer pays on the payment page, and it is recorded automatically only after successful payment. There is no manual save for this method.'
                : receiveForm.method === 'Card Machine'
                  ? 'Tap the card on the machine first — Save only after the machine shows payment successful. Change the amount to record a part payment; the rest stays outstanding.'
                  : 'Cash received in hand — Save records it now. Change the amount to record a part payment; the rest stays outstanding.'}
            </p>
            <Field label={`Amount (${currency})`} error={errors.amount}>
              <input
                type="text"
                inputMode="decimal"
                placeholder="e.g. 40"
                value={receiveForm.amount}
                onChange={(e) =>
                  setReceiveForm({
                    ...receiveForm,
                    amount: e.target.value,
                    linkResult: null,
                    linkError: null,
                  })
                }
              />
            </Field>
            <Field label="Received by">
              <select
                value={receiveForm.method}
                onChange={(e) =>
                  setReceiveForm({
                    ...receiveForm,
                    method: e.target.value,
                    linkResult: null,
                    linkError: null,
                  })
                }
              >
                {RECEIVE_METHODS.map((method) => (
                  <option key={method} value={method}>
                    {method}
                  </option>
                ))}
              </select>
            </Field>

            {isOnlineMethod(receiveForm.method) ? (
              <>
                {linkGenerating && <p className="form-note">Generating payment link…</p>}
                {receiveForm.linkError && (
                  <p className="form-note form-note-error">{receiveForm.linkError}</p>
                )}
                {receiveForm.linkResult && (
                  <div className="form-note">
                    <p>
                      Link ready (
                      {receiveForm.linkResult.gateway === 'stripe' ? 'Stripe' : 'Razorpay'}):{' '}
                      <strong>
                        {formatMoney(receiveForm.linkResult.amount, receiveForm.linkResult.currency)}
                      </strong>
                    </p>
                    <p className="payment-link-url">{receiveForm.linkResult.url}</p>
                    <div className="payment-link-actions">
                      <button
                        type="button"
                        className="btn btn-small btn-primary"
                        onClick={() => copyLink(receiveForm.linkResult?.url ?? '')}
                      >
                        Copy Link
                      </button>
                      <a
                        className="btn btn-small btn-ghost"
                        href={whatsappUrl(receiveForm.customer, receiveForm.linkResult)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Send on WhatsApp
                      </a>
                    </div>
                  </div>
                )}
                <div className="form-actions">
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => setReceiveForm(null)}
                  >
                    Close
                  </button>
                  <button type="submit" className="btn btn-primary" disabled={linkGenerating}>
                    {linkGenerating
                      ? 'Generating…'
                      : receiveForm.linkResult
                        ? 'Regenerate Link'
                        : 'Generate Link'}
                  </button>
                </div>
              </>
            ) : (
              <>
                <Field label="Date" error={errors.date}>
                  <input
                    type="date"
                    value={receiveForm.date}
                    max={todayISO()}
                    onChange={(e) => setReceiveForm({ ...receiveForm, date: e.target.value })}
                  />
                </Field>
                <Field label="Note (optional)" error={errors.note}>
                  <input
                    type="text"
                    maxLength={200}
                    placeholder="e.g. Part payment"
                    value={receiveForm.note}
                    onChange={(e) => setReceiveForm({ ...receiveForm, note: e.target.value })}
                  />
                </Field>
                <FormActions
                  saving={saving}
                  onCancel={() => setReceiveForm(null)}
                  submitLabel="Save Payment"
                />
              </>
            )}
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
