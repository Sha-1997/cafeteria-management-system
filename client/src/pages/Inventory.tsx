import { useState, type FormEvent } from 'react';
import type {
  ConfirmState, FormErrors, PageProps, StockItem,
} from '../types.js';

type ItemForm = {
  id?: number;
  name: string;
  unit: string;
  quantity: string;
  lowStockThreshold: string;
};

type AdjustForm = {
  item: StockItem;
  direction: 'in' | 'out';
  quantity: string;
  date: string;
  reason: string;
  note: string;
};
import {
  addInventoryItem,
  adjustStock,
  deleteInventoryItem,
  deleteStockAdjustment,
  lowStockItems,
  updateInventoryItem,
} from '../store.js';
import {
  STOCK_REASONS,
  STOCK_UNITS,
  formatDate,
  formatQuantity,
  matchesSearch,
  todayISO,
  validateDate,
  validateItemName,
  validateNote,
  validateQuantity,
  validateStockReason,
  validateStockUnit,
} from '../utils.js';
import {
  ConfirmDialog,
  EmptyState,
  Field,
  FormActions,
  Icon,
  Modal,
  PageHead,
  SearchBox,
  useSaving,
} from '../components/ui.js';

export default function Inventory({ state, showToast }: PageProps) {
  const [itemForm, setItemForm] = useState<ItemForm | null>(null);
  const [adjustForm, setAdjustForm] = useState<AdjustForm | null>(null);
  const [errors, setErrors] = useState<FormErrors>({});
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [search, setSearch] = useState('');
  const [lowOnly, setLowOnly] = useState(false);
  const { saving, run } = useSaving(showToast);

  const lowStock = lowStockItems(state);
  const items = state.inventoryItems
    .filter((item) => matchesSearch(search, [item.name, item.unit]))
    .filter((item) => !lowOnly || Number(item.quantity) <= Number(item.lowStockThreshold))
    .sort((a, b) => {
      const aLow = Number(a.quantity) <= Number(a.lowStockThreshold) ? 0 : 1;
      const bLow = Number(b.quantity) <= Number(b.lowStockThreshold) ? 0 : 1;
      return aLow - bLow || a.name.localeCompare(b.name);
    });

  function submitItem(e: FormEvent) {
    e.preventDefault();
    if (!itemForm) return;
    const nextErrors = {
      name: validateItemName(itemForm.name, 'Item name'),
      unit: validateStockUnit(itemForm.unit),
      quantity: itemForm.id
        ? null
        : validateQuantity(itemForm.quantity, { allowZero: true, label: 'Opening quantity' }),
      lowStockThreshold: validateQuantity(itemForm.lowStockThreshold, {
        allowZero: true,
        label: 'Low-stock level',
      }),
    };
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;
    if (itemForm.id) {
      const id = itemForm.id;
      run(() => updateInventoryItem(id, itemForm), 'Stock item updated.', () =>
        setItemForm(null),
      );
    } else {
      run(() => addInventoryItem(itemForm), 'Stock item added.', () => setItemForm(null));
    }
  }

  function submitAdjust(e: FormEvent) {
    e.preventDefault();
    if (!adjustForm) return;
    let quantityError = validateQuantity(adjustForm.quantity);
    if (
      !quantityError &&
      adjustForm.direction === 'out' &&
      Number(adjustForm.quantity) > Number(adjustForm.item.quantity)
    ) {
      quantityError = `Only ${formatQuantity(adjustForm.item.quantity)} ${adjustForm.item.unit} in stock.`;
    }
    const nextErrors = {
      quantity: quantityError,
      date: validateDate(adjustForm.date),
      reason: validateStockReason(adjustForm.reason),
      note: validateNote(adjustForm.note),
    };
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;
    run(
      () => adjustStock({ ...adjustForm, itemId: adjustForm.item.id }),
      adjustForm.direction === 'in' ? 'Stock added.' : 'Stock removed.',
      () => setAdjustForm(null),
    );
  }

  function historyFor(itemId: number) {
    return state.stockAdjustments
      .filter((a) => a.itemId === itemId)
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }

  return (
    <>
      <PageHead
        title="Inventory"
        subtitle={`${state.inventoryItems.length} stock item${state.inventoryItems.length === 1 ? '' : 's'} · ${lowStock.length} low on stock`}
        action={
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setErrors({});
              setItemForm({ name: '', unit: 'kg', quantity: '', lowStockThreshold: '' });
            }}
          >
            <Icon name="plus" size={16} /> Add Stock Item
          </button>
        }
      />

      <div className="toolbar">
        <SearchBox value={search} onChange={setSearch} placeholder="Search stock items…" />
        <button
          type="button"
          className={lowOnly ? 'chip chip-active' : 'chip'}
          aria-pressed={lowOnly}
          onClick={() => setLowOnly((v) => !v)}
        >
          Low stock only{lowStock.length > 0 ? ` (${lowStock.length})` : ''}
        </button>
      </div>

      {items.length === 0 ? (
        <section className="card">
          <EmptyState
            title={search || lowOnly ? 'No stock items match' : 'No stock items yet'}
            hint={
              search || lowOnly
                ? 'Try a different search.'
                : 'Tap “Add Stock Item” to track rice, milk, chicken and more.'
            }
          />
        </section>
      ) : (
        <div className="customer-grid">
          {items.map((item) => {
            const isLow = Number(item.quantity) <= Number(item.lowStockThreshold);
            const expanded = expandedId === item.id;
            const history = expanded ? historyFor(item.id) : [];
            return (
              <section
                key={item.id}
                className={isLow ? 'card customer-card low-stock-card' : 'card customer-card'}
              >
                <div className="customer-head">
                  <div>
                    <h2 className="customer-name">
                      {item.name}
                      {isLow && <span className="type-badge status-unpaid">Low stock</span>}
                    </h2>
                    <p className="list-sub">
                      Low-stock level: {formatQuantity(item.lowStockThreshold)} {item.unit}
                    </p>
                  </div>
                  <div className="customer-balance">
                    <span className="balance-label">In stock</span>
                    <span className={isLow ? 'amount amount-out' : 'amount amount-in'}>
                      {formatQuantity(item.quantity)} {item.unit}
                    </span>
                  </div>
                </div>

                <div className="customer-actions">
                  <button
                    type="button"
                    className="btn btn-small btn-primary"
                    onClick={() => {
                      setErrors({});
                      setAdjustForm({
                        item, direction: 'in', quantity: '', date: todayISO(),
                        reason: 'Purchase received', note: '',
                      });
                    }}
                  >
                    + Add Stock
                  </button>
                  <button
                    type="button"
                    className="btn btn-small btn-amber"
                    disabled={Number(item.quantity) === 0}
                    onClick={() => {
                      setErrors({});
                      setAdjustForm({
                        item, direction: 'out', quantity: '', date: todayISO(),
                        reason: 'Used in kitchen', note: '',
                      });
                    }}
                  >
                    − Use Stock
                  </button>
                  <button
                    type="button"
                    className="btn btn-small btn-ghost"
                    onClick={() => setExpandedId(expanded ? null : item.id)}
                  >
                    {expanded ? 'Hide History' : 'History'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-small btn-ghost"
                    onClick={() => {
                      setErrors({});
                      setItemForm({
                        id: item.id,
                        name: item.name,
                        unit: item.unit,
                        quantity: String(item.quantity),
                        lowStockThreshold: String(item.lowStockThreshold),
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
                        title: 'Delete stock item?',
                        message: `Delete ${item.name} and its full stock history? This cannot be undone.`,
                        action: async () => {
                          try {
                            await deleteInventoryItem(item.id);
                            showToast('Stock item deleted.');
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
                    <EmptyState title="No stock changes yet" hint="Additions and usage will appear here." />
                  ) : (
                    <ul className="entry-list history-list">
                      {history.map((adjustment) => (
                        <li key={adjustment.id} className="entry-row">
                          <div className="entry-main">
                            <p className="list-main">
                              {adjustment.reason}
                              <span className="list-date"> · {formatDate(adjustment.date)}</span>
                            </p>
                            {adjustment.note ? <p className="list-sub">{adjustment.note}</p> : null}
                          </div>
                          <span className={adjustment.change >= 0 ? 'amount amount-in' : 'amount amount-out'}>
                            {adjustment.change >= 0 ? '+ ' : '− '}
                            {formatQuantity(Math.abs(adjustment.change))} {item.unit}
                          </span>
                          <div className="row-actions">
                            <button
                              type="button"
                              className="btn btn-small btn-ghost-danger"
                              onClick={() =>
                                setConfirm({
                                  title: 'Remove this stock change?',
                                  message: 'The quantity will be reversed. This cannot be undone.',
                                  action: async () => {
                                    try {
                                      await deleteStockAdjustment(adjustment.id);
                                      showToast('Stock change removed.');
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

      {itemForm && (
        <Modal title={itemForm.id ? 'Edit Stock Item' : 'Add Stock Item'} onClose={() => setItemForm(null)}>
          <form onSubmit={submitItem} noValidate>
            <Field label="Item name" error={errors.name}>
              <input
                type="text"
                maxLength={80}
                placeholder="e.g. Rice"
                value={itemForm.name}
                onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })}
              />
            </Field>
            <Field label="Unit" error={errors.unit}>
              <select
                value={itemForm.unit}
                onChange={(e) => setItemForm({ ...itemForm, unit: e.target.value })}
              >
                {STOCK_UNITS.map((unit) => (
                  <option key={unit} value={unit}>
                    {unit}
                  </option>
                ))}
              </select>
            </Field>
            {!itemForm.id && (
              <Field label={`Opening quantity (${itemForm.unit})`} error={errors.quantity}>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="e.g. 50"
                  value={itemForm.quantity}
                  onChange={(e) => setItemForm({ ...itemForm, quantity: e.target.value })}
                />
              </Field>
            )}
            {itemForm.id && (
              <p className="form-note">
                Quantity changes are recorded with “Add Stock / Use Stock” so every change has a
                date and reason.
              </p>
            )}
            <Field label={`Low-stock level (${itemForm.unit})`} error={errors.lowStockThreshold}>
              <input
                type="text"
                inputMode="decimal"
                placeholder="Warn me at or below this"
                value={itemForm.lowStockThreshold}
                onChange={(e) => setItemForm({ ...itemForm, lowStockThreshold: e.target.value })}
              />
            </Field>
            <FormActions
              saving={saving}
              onCancel={() => setItemForm(null)}
              submitLabel={itemForm.id ? 'Save Changes' : 'Add Stock Item'}
            />
          </form>
        </Modal>
      )}

      {adjustForm && (
        <Modal
          title={`${adjustForm.direction === 'in' ? 'Add Stock' : 'Use Stock'} — ${adjustForm.item.name}`}
          onClose={() => setAdjustForm(null)}
        >
          <form onSubmit={submitAdjust} noValidate>
            <p className="form-note">
              Currently in stock:{' '}
              <strong>
                {formatQuantity(adjustForm.item.quantity)} {adjustForm.item.unit}
              </strong>
            </p>
            <Field label={`Quantity (${adjustForm.item.unit})`} error={errors.quantity}>
              <input
                type="text"
                inputMode="decimal"
                placeholder="e.g. 10"
                value={adjustForm.quantity}
                onChange={(e) => setAdjustForm({ ...adjustForm, quantity: e.target.value })}
              />
            </Field>
            <Field label="Date" error={errors.date}>
              <input
                type="date"
                value={adjustForm.date}
                max={todayISO()}
                onChange={(e) => setAdjustForm({ ...adjustForm, date: e.target.value })}
              />
            </Field>
            <Field label="Reason" error={errors.reason}>
              <select
                value={adjustForm.reason}
                onChange={(e) => setAdjustForm({ ...adjustForm, reason: e.target.value })}
              >
                {STOCK_REASONS.map((reason) => (
                  <option key={reason} value={reason}>
                    {reason}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Note (optional)" error={errors.note}>
              <input
                type="text"
                maxLength={200}
                value={adjustForm.note}
                onChange={(e) => setAdjustForm({ ...adjustForm, note: e.target.value })}
              />
            </Field>
            <FormActions
              saving={saving}
              onCancel={() => setAdjustForm(null)}
              submitLabel={adjustForm.direction === 'in' ? 'Add Stock' : 'Use Stock'}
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
