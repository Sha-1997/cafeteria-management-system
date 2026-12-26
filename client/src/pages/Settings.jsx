import { useRef, useState } from 'react';
import { clearAllData, loadSampleData, updateSettings } from '../store.js';
import { CURRENCIES, validateCafeteriaName } from '../utils.js';
import { ConfirmDialog, Field, PageHead } from '../components/ui.jsx';

export default function Settings({ state, showToast }) {
  const [name, setName] = useState(state.settings.cafeteriaName);
  const [currency, setCurrency] = useState(state.settings.currency);
  const [nameError, setNameError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState(null); // 'clear' | 'sample'
  const savingRef = useRef(false);

  const recordCount =
    state.sales.length + state.customers.length + state.creditEntries.length + state.expenses.length;

  function handleSave(e) {
    e.preventDefault();
    if (savingRef.current) return;
    const error = validateCafeteriaName(name);
    setNameError(error);
    if (error) return;
    savingRef.current = true;
    setSaving(true);
    try {
      updateSettings({ cafeteriaName: name, currency });
      showToast('Settings saved.');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  function handleConfirm() {
    try {
      if (confirm === 'clear') {
        clearAllData();
        showToast('All data cleared.');
      } else if (confirm === 'sample') {
        loadSampleData();
        showToast('Sample data loaded.');
      }
    } catch (err) {
      showToast(err.message, 'error');
    }
    setConfirm(null);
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
            : `${recordCount} record${recordCount === 1 ? '' : 's'} saved on this device.`}{' '}
          Data is stored in this browser only for now; it will move to the server when the
          backend is ready.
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
          message="This permanently deletes all sales, customers, credit entries and expenses on this device. Your cafeteria name and currency settings are kept. This cannot be undone."
          confirmLabel="Clear All Data"
          onConfirm={handleConfirm}
          onCancel={() => setConfirm(null)}
        />
      )}
      {confirm === 'sample' && (
        <ConfirmDialog
          title="Load sample data?"
          message="This replaces all current sales, customers, credit entries and expenses with sample data, so you can explore the app. This cannot be undone."
          confirmLabel="Load Sample Data"
          onConfirm={handleConfirm}
          onCancel={() => setConfirm(null)}
        />
      )}
    </>
  );
}
