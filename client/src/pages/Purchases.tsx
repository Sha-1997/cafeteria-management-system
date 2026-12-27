import { useState, type FormEvent } from 'react';
import type {
  ConfirmState, FormErrors, PageProps, PeriodSelection, Purchase,
  Supplier, SupplierPayment,
} from '../types.js';

type SupplierWithBalance = Supplier & { balance: number };

type SupplierForm = {
  id?: number;
  name: string;
  phone: string;
  paymentLink: string;
  payoutNote: string;
};

type PurchaseForm = {
  id?: number;
  supplierId: number | string;
  item: string;
  date: string;
  amount: string;
  paidAmount: string;
  paymentMethod: string;
  note: string;
};

type PayForm = {
  supplier: Supplier;
  purchaseId: number;
  date: string;
  amount: string;
  paymentMethod: string;
  note: string;
};

interface HistoryRow {
  id: string;
  kind: string;
  date: string;
  createdAt: string;
  title: string;
  sub: string;
  amount: number;
  paymentMethod: string;
  record: Purchase | SupplierPayment;
}
import {
  addPurchase,
  addSupplier,
  addSupplierPayment,
  deletePurchase,
  deleteSupplier,
  deleteSupplierPayment,
  purchasePaidTotal,
  purchaseRemaining,
  purchaseStatus,
  supplierBalance,
  totalSupplierPayable,
  updatePurchase,
  updateSupplier,
} from '../store.js';
import {
  filterByPeriod,
  formatDate,
  formatMoney,
  matchesSearch,
  periodRange,
  sumBy,
  todayISO,
  validateAmount,
  validateAmountAllowZero,
  validateDate,
  validateItemName,
  validateName,
  validateNote,
  validatePaymentLink,
  validatePaymentMethod,
  validatePayoutNote,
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
  PeriodSelector,
  SearchBox,
  useSaving,
} from '../components/ui.js';

const STATUS_CLASS: Record<string, string> = {
  Paid: 'status-paid',
  'Partially paid': 'status-partial',
  Unpaid: 'status-unpaid',
};

export default function Purchases({ state, showToast }: PageProps) {
  const { currency } = state.settings;
  const [supplierForm, setSupplierForm] = useState<SupplierForm | null>(null);
  const [purchaseForm, setPurchaseForm] = useState<PurchaseForm | null>(null);
  const [payForm, setPayForm] = useState<PayForm | null>(null);
  // Simple Pay Supplier flow: select how it was paid, enter the amount,
  // save. The payment itself happens outside the software.
  const PAY_METHODS = ['Cash', 'Card Machine', 'Bank Transfer', 'Online'];
  const [errors, setErrors] = useState<FormErrors>({});
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [period, setPeriod] = useState<PeriodSelection>({
    period: 'all', from: todayISO(), to: todayISO(),
  });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const { saving, run } = useSaving(showToast);

  const supplierName = (id: number): string => state.suppliers.find((s) => s.id === id)?.name || 'Former supplier';
  const range = periodRange(period.period, period);

  const suppliers = state.suppliers
    .map((s) => ({ ...s, balance: supplierBalance(s.id, state) }))
    .filter((s) => matchesSearch(search, [s.name, s.phone]))
    .sort((a, b) => b.balance - a.balance || a.name.localeCompare(b.name));

  const purchases = filterByPeriod(state.purchases, range)
    .map((p) => ({
      ...p,
      paidTotal: purchasePaidTotal(p.id, state),
      remaining: purchaseRemaining(p.id, state),
      status: purchaseStatus(p.id, state),
    }))
    .filter((p) => statusFilter === 'all' || p.status === statusFilter)
    .filter((p) =>
      matchesSearch(search, [supplierName(p.supplierId), p.item, p.note, p.paymentMethod, p.status]),
    )
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));

  const periodTotal = sumBy(purchases, (p) => p.amount);
  const totalPayable = totalSupplierPayable(state);

  function openPurchase(purchase?: Purchase | null) {
    setErrors({});
    if (purchase) {
      setPurchaseForm({
        id: purchase.id,
        supplierId: purchase.supplierId,
        item: purchase.item,
        date: purchase.date,
        amount: String(purchase.amount),
        paidAmount: String(purchase.paidAmount),
        paymentMethod: purchase.paymentMethod || 'Cash',
        note: purchase.note || '',
      });
    } else {
      setPurchaseForm({
        supplierId: state.suppliers[0]?.id || '',
        item: '',
        date: todayISO(),
        amount: '',
        paidAmount: '0',
        paymentMethod: 'Cash',
        note: '',
      });
    }
  }

  function submitSupplier(e: FormEvent) {
    e.preventDefault();
    if (!supplierForm) return;
    const nextErrors = {
      name: validateName(supplierForm.name, 'Supplier name'),
      phone: validatePhone(supplierForm.phone),
      paymentLink: validatePaymentLink(supplierForm.paymentLink),
      payoutNote: validatePayoutNote(supplierForm.payoutNote),
    };
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;
    if (supplierForm.id) {
      const id = supplierForm.id;
      run(() => updateSupplier(id, supplierForm), 'Supplier updated.', () =>
        setSupplierForm(null),
      );
    } else {
      run(() => addSupplier(supplierForm), 'Supplier added.', () => setSupplierForm(null));
    }
  }

  function submitPurchase(e: FormEvent) {
    e.preventDefault();
    if (!purchaseForm) return;
    let paidError = validateAmountAllowZero(purchaseForm.paidAmount, 'Amount paid now');
    if (
      !paidError &&
      !validateAmount(purchaseForm.amount) &&
      Number(purchaseForm.paidAmount) > Number(purchaseForm.amount)
    ) {
      paidError = 'Amount paid now cannot be more than the purchase amount.';
    }
    const nextErrors = {
      supplierId: purchaseForm.supplierId ? null : 'Please add a supplier first.',
      item: validateItemName(purchaseForm.item, 'Item / description'),
      date: validateDate(purchaseForm.date),
      amount: validateAmount(purchaseForm.amount),
      paidAmount: paidError,
      paymentMethod: validatePaymentMethod(purchaseForm.paymentMethod),
      note: validateNote(purchaseForm.note),
    };
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;
    if (purchaseForm.id) {
      const id = purchaseForm.id;
      run(() => updatePurchase(id, purchaseForm), 'Purchase updated.', () =>
        setPurchaseForm(null),
      );
    } else {
      run(() => addPurchase(purchaseForm), 'Purchase added.', () => setPurchaseForm(null));
    }
  }

  function openPay(supplier: Supplier | undefined) {
    if (!supplier) return;
    const unpaid = state.purchases
      .filter((p) => p.supplierId === supplier.id && purchaseRemaining(p.id, state) > 0)
      .sort((a, b) => a.date.localeCompare(b.date));
    if (unpaid.length === 0) {
      showToast('Nothing to pay this supplier.', 'error');
      return;
    }
    setErrors({});
    setPayForm({
      supplier,
      purchaseId: unpaid[0].id,
      date: todayISO(),
      amount: String(purchaseRemaining(unpaid[0].id, state)),
      paymentMethod: 'Cash',
      note: '',
    });
  }

  function submitPay(e: FormEvent) {
    e.preventDefault();
    if (!payForm) return;
    const remaining = purchaseRemaining(payForm.purchaseId, state);
    let amountError = validateAmount(payForm.amount);
    if (!amountError && Number(payForm.amount) > remaining) {
      amountError = `Payment cannot be more than the amount still payable (${formatMoney(remaining, currency)}).`;
    }
    const nextErrors = {
      date: validateDate(payForm.date),
      amount: amountError,
      paymentMethod: PAY_METHODS.includes(payForm.paymentMethod)
        ? null
        : 'Please select how the money was paid.',
      note: validateNote(payForm.note),
    };
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;
    const storedMethod =
      payForm.paymentMethod === 'Card Machine'
        ? 'Card'
        : payForm.paymentMethod === 'Online'
          ? 'UPI / Online'
          : payForm.paymentMethod;
    run(
      () => addSupplierPayment({ ...payForm, paymentMethod: storedMethod }),
      'Supplier payment recorded.',
      () => setPayForm(null),
    );
  }

  function supplierHistory(supplierId: number): HistoryRow[] {
    const rows: HistoryRow[] = [
      ...state.purchases
        .filter((p) => p.supplierId === supplierId)
        .map((p) => ({
          id: `purchase-${p.id}`,
          kind: 'purchase',
          date: p.date,
          createdAt: p.createdAt,
          title: `Purchase — ${p.item}`,
          sub: `Paid now: ${formatMoney(p.paidAmount, currency)} · ${purchaseStatus(p.id, state)}`,
          amount: p.amount,
          paymentMethod: p.paymentMethod,
          record: p,
        })),
      ...state.supplierPayments
        .filter((p) => p.supplierId === supplierId)
        .map((p) => ({
          id: `payment-${p.id}`,
          kind: 'payment',
          date: p.date,
          createdAt: p.createdAt,
          title: 'Payment to supplier',
          sub: p.note || '',
          amount: p.amount,
          paymentMethod: p.paymentMethod,
          record: p,
        })),
    ];
    return rows.sort(
      (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
    );
  }

  return (
    <>
      <PageHead
        title="Purchases & Suppliers"
        subtitle={`Total payable to suppliers: ${formatMoney(totalPayable, currency)} · Purchases (${range.label}): ${formatMoney(periodTotal, currency)}`}
        action={
          <div className="head-actions">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setErrors({});
                setSupplierForm({ name: '', phone: '', paymentLink: '', payoutNote: '' });
              }}
            >
              <Icon name="plus" size={16} /> Add Supplier
            </button>
            <button type="button" className="btn btn-primary" onClick={() => openPurchase(null)}>
              <Icon name="plus" size={16} /> Add Purchase
            </button>
          </div>
        }
      />

      <PeriodSelector value={period} onChange={setPeriod} label="Purchases period" />
      <div className="toolbar">
        <SearchBox value={search} onChange={setSearch} placeholder="Search suppliers / purchases…" />
        <label className="inline-select">
          <span className="sr-only">Payment status</span>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="all">All statuses</option>
            <option value="Paid">Paid</option>
            <option value="Partially paid">Partially paid</option>
            <option value="Unpaid">Unpaid</option>
          </select>
        </label>
      </div>

      <h2 className="section-title">Suppliers</h2>
      {suppliers.length === 0 ? (
        <section className="card">
          <EmptyState
            title={search ? 'No suppliers match' : 'No suppliers yet'}
            hint={search ? 'Try a different search.' : 'Tap “Add Supplier”, then record purchases from them.'}
          />
        </section>
      ) : (
        <div className="customer-grid">
          {suppliers.map((supplier) => {
            const expanded = expandedId === supplier.id;
            const history = expanded ? supplierHistory(supplier.id) : [];
            return (
              <section key={supplier.id} className="card customer-card">
                <div className="customer-head">
                  <div>
                    <h2 className="customer-name">{supplier.name}</h2>
                    {supplier.phone ? <p className="list-sub">{supplier.phone}</p> : null}
                  </div>
                  <div className="customer-balance">
                    <span className="balance-label">Payable</span>
                    <span className={supplier.balance > 0 ? 'amount amount-out' : 'amount amount-in'}>
                      {formatMoney(supplier.balance, currency)}
                    </span>
                  </div>
                </div>
                <div className="customer-actions">
                  <button
                    type="button"
                    className="btn btn-small btn-primary"
                    disabled={supplier.balance === 0}
                    title={supplier.balance === 0 ? 'Nothing payable' : undefined}
                    onClick={() => openPay(supplier)}
                  >
                    Pay Supplier
                  </button>
                  <button
                    type="button"
                    className="btn btn-small btn-ghost"
                    onClick={() => setExpandedId(expanded ? null : supplier.id)}
                  >
                    {expanded ? 'Hide History' : 'History'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-small btn-ghost"
                    onClick={() => {
                      setErrors({});
                      setSupplierForm({
                          id: supplier.id,
                          name: supplier.name,
                          phone: supplier.phone || '',
                          paymentLink: supplier.paymentLink || '',
                          payoutNote: supplier.payoutNote || '',
                        });
                    }}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="btn btn-small btn-ghost-danger"
                    onClick={() =>
                      setConfirm({
                        title: 'Delete supplier?',
                        message:
                          supplier.balance > 0
                            ? `You still owe ${supplier.name} ${formatMoney(supplier.balance, currency)}. Deleting will also remove all their purchases and payments. This cannot be undone.`
                            : `Delete ${supplier.name} and all their purchases and payments? This cannot be undone.`,
                        action: async () => {
                          try {
                            await deleteSupplier(supplier.id);
                            showToast('Supplier deleted.');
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

                {expanded &&
                  (history.length === 0 ? (
                    <EmptyState title="No purchases yet" hint="Purchases and payments will appear here." />
                  ) : (
                    <ul className="entry-list history-list">
                      {history.map((row) => (
                        <li key={row.id} className="entry-row">
                          <div className="entry-main">
                            <p className="list-main">
                              {row.title}
                              <span className="list-date"> · {formatDate(row.date)}</span>
                              <MethodBadge method={row.paymentMethod} />
                            </p>
                            {row.sub ? <p className="list-sub">{row.sub}</p> : null}
                          </div>
                          <span className={row.kind === 'purchase' ? 'amount amount-credit' : 'amount amount-out'}>
                            {row.kind === 'purchase' ? '' : '− '}
                            {formatMoney(row.amount, currency)}
                          </span>
                          {row.kind === 'payment' && (
                            <div className="row-actions">
                              <button
                                type="button"
                                className="btn btn-small btn-ghost-danger"
                                onClick={() =>
                                  setConfirm({
                                    title: 'Delete payment?',
                                    message: `Delete this supplier payment of ${formatMoney(row.amount, currency)}? The amount will become payable again.`,
                                    action: async () => {
                                      try {
                                        await deleteSupplierPayment(row.record.id);
                                        showToast('Payment deleted.');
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
                          )}
                        </li>
                      ))}
                    </ul>
                  ))}
              </section>
            );
          })}
        </div>
      )}

      <h2 className="section-title">Purchases ({range.label})</h2>
      <section className="card">
        {purchases.length === 0 ? (
          <EmptyState
            title="No purchases match"
            hint="Try a different period, status or search — or add a new purchase."
          />
        ) : (
          <ul className="entry-list">
            {purchases.map((purchase) => (
              <li key={purchase.id} className="entry-row">
                <div className="entry-main">
                  <p className="list-main">
                    {purchase.item}
                    <span className={`type-badge ${STATUS_CLASS[purchase.status]}`}>
                      {purchase.status}
                    </span>
                  </p>
                  <p className="list-sub">
                    {supplierName(purchase.supplierId)} · {formatDate(purchase.date)}
                    {purchase.note ? ` · ${purchase.note}` : ''}
                  </p>
                  <p className="list-sub">
                    Paid: {formatMoney(purchase.paidTotal, currency)}
                    {purchase.remaining > 0
                      ? ` · Still to pay: ${formatMoney(purchase.remaining, currency)}`
                      : ''}
                    <MethodBadge method={purchase.paymentMethod} />
                  </p>
                </div>
                <span className="amount">{formatMoney(purchase.amount, currency)}</span>
                <div className="row-actions">
                  {purchase.remaining > 0 && (
                    <button
                      type="button"
                      className="btn btn-small btn-primary"
                      onClick={() =>
                        openPay(state.suppliers.find((s) => s.id === purchase.supplierId))
                      }
                    >
                      Pay
                    </button>
                  )}
                  <button type="button" className="btn btn-small btn-ghost" onClick={() => openPurchase(purchase)}>
                    Edit
                  </button>
                  <button
                    type="button"
                    className="btn btn-small btn-ghost-danger"
                    onClick={() =>
                      setConfirm({
                        title: 'Delete purchase?',
                        message: `Delete the purchase “${purchase.item}” of ${formatMoney(purchase.amount, currency)}? This cannot be undone.`,
                        action: async () => {
                          try {
                            await deletePurchase(purchase.id);
                            showToast('Purchase deleted.');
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
        )}
      </section>

      {supplierForm && (
        <Modal title={supplierForm.id ? 'Edit Supplier' : 'Add Supplier'} onClose={() => setSupplierForm(null)}>
          <form onSubmit={submitSupplier} noValidate>
            <Field label="Supplier name" error={errors.name}>
              <input
                type="text"
                maxLength={60}
                placeholder="e.g. Al Noor Trading"
                value={supplierForm.name}
                onChange={(e) => setSupplierForm({ ...supplierForm, name: e.target.value })}
              />
            </Field>
            <Field label="Phone (optional)" error={errors.phone}>
              <input
                type="tel"
                maxLength={20}
                placeholder="e.g. +971 4 555 0132"
                value={supplierForm.phone}
                onChange={(e) => setSupplierForm({ ...supplierForm, phone: e.target.value })}
              />
            </Field>
            <Field
              label="Supplier payment link (optional)"
              error={errors.paymentLink}
              hint="The supplier's own online payment link, if they gave you one."
            >
              <input
                type="url"
                maxLength={500}
                placeholder="https://…"
                value={supplierForm.paymentLink || ''}
                onChange={(e) => setSupplierForm({ ...supplierForm, paymentLink: e.target.value })}
              />
            </Field>
            <Field label="UPI / bank details note (optional)" error={errors.payoutNote}>
              <input
                type="text"
                maxLength={200}
                placeholder="e.g. UPI ID or bank account note"
                value={supplierForm.payoutNote || ''}
                onChange={(e) => setSupplierForm({ ...supplierForm, payoutNote: e.target.value })}
              />
            </Field>
            <FormActions
              saving={saving}
              onCancel={() => setSupplierForm(null)}
              submitLabel={supplierForm.id ? 'Save Changes' : 'Add Supplier'}
            />
          </form>
        </Modal>
      )}

      {purchaseForm && (
        <Modal title={purchaseForm.id ? 'Edit Purchase' : 'Add Purchase'} onClose={() => setPurchaseForm(null)}>
          <form onSubmit={submitPurchase} noValidate>
            <Field label="Supplier" error={errors.supplierId}>
              <select
                value={purchaseForm.supplierId}
                onChange={(e) => setPurchaseForm({ ...purchaseForm, supplierId: e.target.value })}
              >
                {state.suppliers.length === 0 && <option value="">No suppliers yet</option>}
                {state.suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Item / description" error={errors.item}>
              <input
                type="text"
                maxLength={80}
                placeholder="e.g. Rice, oil, flour — monthly stock"
                value={purchaseForm.item}
                onChange={(e) => setPurchaseForm({ ...purchaseForm, item: e.target.value })}
              />
            </Field>
            <Field label="Date" error={errors.date}>
              <input
                type="date"
                value={purchaseForm.date}
                max={todayISO()}
                onChange={(e) => setPurchaseForm({ ...purchaseForm, date: e.target.value })}
              />
            </Field>
            <Field label={`Purchase amount (${currency})`} error={errors.amount}>
              <input
                type="text"
                inputMode="decimal"
                placeholder="e.g. 3850"
                value={purchaseForm.amount}
                onChange={(e) => setPurchaseForm({ ...purchaseForm, amount: e.target.value })}
              />
            </Field>
            <Field label={`Amount paid now (${currency})`} error={errors.paidAmount}>
              <input
                type="text"
                inputMode="decimal"
                placeholder="0 if paying later"
                value={purchaseForm.paidAmount}
                onChange={(e) => setPurchaseForm({ ...purchaseForm, paidAmount: e.target.value })}
              />
            </Field>
            <PaymentMethodField
              label="Paid by"
              value={purchaseForm.paymentMethod}
              error={errors.paymentMethod}
              onChange={(paymentMethod) => setPurchaseForm({ ...purchaseForm, paymentMethod })}
            />
            <Field label="Note (optional)" error={errors.note}>
              <input
                type="text"
                maxLength={200}
                placeholder="e.g. Invoice number"
                value={purchaseForm.note}
                onChange={(e) => setPurchaseForm({ ...purchaseForm, note: e.target.value })}
              />
            </Field>
            <FormActions
              saving={saving}
              onCancel={() => setPurchaseForm(null)}
              submitLabel={purchaseForm.id ? 'Save Changes' : 'Add Purchase'}
            />
          </form>
        </Modal>
      )}

      {payForm && (
        <Modal title={`Pay Supplier — ${payForm.supplier.name}`} onClose={() => setPayForm(null)}>
          <form onSubmit={submitPay} noValidate>
            <Field label="Purchase to pay against">
              <select
                value={payForm.purchaseId}
                onChange={(e) =>
                  setPayForm({
                    ...payForm,
                    purchaseId: Number(e.target.value),
                    amount: String(purchaseRemaining(Number(e.target.value), state)),
                  })
                }
              >
                {state.purchases
                  .filter(
                    (p) => p.supplierId === payForm.supplier.id && purchaseRemaining(p.id, state) > 0,
                  )
                  .sort((a, b) => a.date.localeCompare(b.date))
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.item} — {formatDate(p.date)} — payable{' '}
                      {formatMoney(purchaseRemaining(p.id, state), currency)}
                    </option>
                  ))}
              </select>
            </Field>
            <p className="form-note">
              Still payable on this purchase:{' '}
              <strong>{formatMoney(purchaseRemaining(payForm.purchaseId, state), currency)}</strong>
              <br />
              You can pay part of the balance now — enter any amount up to the
              payable amount, and the rest stays payable for later.
            </p>
            <Field label="Paid by" error={errors.paymentMethod}>
              <select
                value={payForm.paymentMethod}
                onChange={(e) => setPayForm({ ...payForm, paymentMethod: e.target.value })}
              >
                {PAY_METHODS.map((method) => (
                  <option key={method} value={method}>
                    {method}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Date" error={errors.date}>
              <input
                type="date"
                value={payForm.date}
                max={todayISO()}
                onChange={(e) => setPayForm({ ...payForm, date: e.target.value })}
              />
            </Field>
            <Field label={`Amount (${currency})`} error={errors.amount}>
              <input
                type="text"
                inputMode="decimal"
                value={payForm.amount}
                onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
              />
            </Field>
            <Field label="Note (optional)" error={errors.note}>
              <input
                type="text"
                maxLength={200}
                placeholder="e.g. Part payment"
                value={payForm.note}
                onChange={(e) => setPayForm({ ...payForm, note: e.target.value })}
              />
            </Field>
            <FormActions saving={saving} onCancel={() => setPayForm(null)} submitLabel="Record Payment" />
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
