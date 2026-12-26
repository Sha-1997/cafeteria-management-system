import { useState } from 'react';
import { clearAllData, loadSampleData, updateSettings } from '../store.js';
import { CURRENCIES, validateCafeteriaName } from '../utils.js';
import { ConfirmDialog, Field, PageHead, useSaving } from '../components/ui.jsx';

export default function Settings({ state, showToast }) {
  const [name, setName] = useState(state.settings.cafeteriaName);
  const [currency, setCurrency] = useState(state.settings.currency);
  const [nameError, setNameError] = useState(null);
  const [confirm, setConfirm] = useState(null); // 'clear' | 'sample'
  const { saving, run } = useSaving(showToast);

  const recordCount =
    state.sales.length +
    state.customers.length +
    state.creditEntries.length +
    state.expenses.length +
    state.suppliers.length +
    state.purchases.length +
    state.supplierPayments.length +
    state.inventoryItems.length +
    state.stockAdjustments.length;

  function handleSave(e) {
    e.preventDefault();
    const error = validateCafeteriaName(name);
    setNameError(error);
    if (error) return;
    run(() => updateSettings({ cafeteriaName: name, currency }), 'Settings saved.');
  }

  function handleConfirm() {
    if (confirm === 'clear') {
      run(() => clearAllData(), 'All data cleared.', () => setConfirm(null));
    } else if (confirm === 'sample') {
      run(() => loadSampleData(), 'Sample data loaded.', () => setConfirm(null));
    }
  }

  return (
    <>
      <PageHead title="Settings" subtitle="Cafeteria details and data" />

      <section className="card settings-card">
        <h2>Cafeteria</h2>
        <form onSubmit={handleSave} noValidate>
          <Field label="Cafeteria name" error={nameError}>
            <input
              type="text"
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field label="Currency">
            <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c === 'AED' ? 'AED — UAE Dirham' : 'INR — Indian Rupee'}
                </option>
              ))}
            </select>
          </Field>
          <div className="form-actions form-actions-left">
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving…' : 'Save Settings'}
            </button>
          </div>
        </form>
      </section>

      <section className="card settings-card">
        <h2>Data</h2>
        <p className="settings-text">
          {recordCount === 0
            ? 'There is no data saved yet.'
            : `${recordCount} record${recordCount === 1 ? '' : 's'} saved on this device ` +
              `(${state.sales.length} sales, ${state.expenses.length} expenses, ` +
              `${state.customers.length} credit customers, ${state.suppliers.length} suppliers, ` +
              `${state.purchases.length} purchases, ${state.inventoryItems.length} stock items).`}{' '}
          Data is stored in this browser only for now; it will move to the server when the
          backend is ready. Reports can be exported as CSV from the Reports page.
        </p>
        <div className="settings-actions">
          <button type="button" className="btn btn-ghost" onClick={() => setConfirm('sample')}>
            Load Sample Data
          </button>
          <button type="button" className="btn btn-danger-outline" onClick={() => setConfirm('clear')}>
            Clear All Data
          </button>
        </div>
      </section>

      {confirm === 'clear' && (
        <ConfirmDialog
          title="Clear all data?"
          message="This permanently deletes all sales, customers, credit entries, expenses, suppliers, purchases, payments and stock items on this device. Your cafeteria name and currency settings are kept. This cannot be undone."
          confirmLabel="Clear All Data"
          onConfirm={handleConfirm}
          onCancel={() => setConfirm(null)}
        />
      )}
      {confirm === 'sample' && (
        <ConfirmDialog
          title="Load sample data?"
          message="This replaces all current data with sample data, so you can explore the app. This cannot be undone."
          confirmLabel="Load Sample Data"
          onConfirm={handleConfirm}
          onCancel={() => setConfirm(null)}
        />
      )}
    </>
  );
}
