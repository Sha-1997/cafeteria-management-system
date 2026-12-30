import { useEffect, useState, type FormEvent } from 'react';
import type {
  Currency, PageProps, PaymentStatus, Role, User,
} from '../types.js';
import {
  changePassword, clearAllData, createUser, deleteUser, fetchPaymentStatus, listUsers, loadSampleData, updateSettings, updateUser,
} from '../store.js';
import { CURRENCIES, validateCafeteriaName } from '../utils.js';
import { ConfirmDialog, Field, PageHead, useSaving } from '../components/ui.js';

export default function Settings({ state, showToast, user }: PageProps) {
  const isOwner = user?.role === 'owner';
  const [name, setName] = useState(state.settings.cafeteriaName);
  const [currency, setCurrency] = useState<Currency>(state.settings.currency);
  const [nameError, setNameError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<'clear' | 'sample' | null>(null);
  const { saving, run } = useSaving(showToast);

  const [users, setUsers] = useState<User[]>([]);
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [pwForm, setPwForm] = useState({ current: '', next: '', confirm: '' });
  const [userForm, setUserForm] = useState<{
    name: string; email: string; password: string; role: Role;
  }>({ name: '', email: '', password: '', role: 'cashier' });

  useEffect(() => {
    setName(state.settings.cafeteriaName);
    setCurrency(state.settings.currency);
  }, [state.settings.cafeteriaName, state.settings.currency]);

  useEffect(() => {
    if (!isOwner) return;
    listUsers()
      .then(setUsers)
      .catch((err: unknown) =>
        showToast(err instanceof Error ? err.message : 'Could not load users.', 'error'),
      );
    fetchPaymentStatus()
      .then(setPaymentStatus)
      .catch(() => setPaymentStatus(null));
  }, [isOwner, showToast]);

  const recordCount =
    state.sales.length + state.customers.length + state.creditEntries.length +
    state.expenses.length + state.suppliers.length + state.purchases.length +
    state.supplierPayments.length + state.inventoryItems.length +
    state.stockAdjustments.length;

  function handleSave(e: FormEvent) {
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

  function handleAddUser(e: FormEvent) {
    e.preventDefault();
    if (editingId !== null) {
      run(async () => {
        const updated = await updateUser(editingId, {
          name: userForm.name, email: userForm.email, role: userForm.role,
          ...(userForm.password ? { password: userForm.password } : {}),
        });
        setUsers((current) => current.map((u) => (u.id === updated.id ? updated : u)));
        setEditingId(null);
        setUserForm({ name: '', email: '', password: '', role: 'cashier' });
      }, 'User updated.');
      return;
    }
    run(async () => {
      const created = await createUser(userForm);
      setUsers((current) => [...current, created]);
      setUserForm({ name: '', email: '', password: '', role: 'cashier' });
    }, 'User account created.');
  }

  function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    if (pwForm.next !== pwForm.confirm) {
      showToast('New passwords do not match.', 'error');
      return;
    }
    run(async () => {
      await changePassword(pwForm.current, pwForm.next);
      setPwForm({ current: '', next: '', confirm: '' });
    }, 'Password changed.');
  }

  function startEditUser(u: User) {
    setEditingId(u.id);
    setUserForm({ name: u.name, email: u.email, password: '', role: u.role });
  }

  function handleDeleteUser(u: User) {
    if (!window.confirm(`Delete user ${u.name} (${u.email})?`)) return;
    run(async () => {
      await deleteUser(u.id);
      setUsers((current) => current.filter((x) => x.id !== u.id));
      if (editingId === u.id) setEditingId(null);
    }, 'User deleted.');
  }

  return (
    <>
      <PageHead title="Settings" subtitle="Cafeteria details, users and data" />

      <section className="card settings-card">
        <h2>Cafeteria</h2>
        <form onSubmit={handleSave} noValidate>
          <Field label="Cafeteria name" error={nameError}>
            <input type="text" maxLength={60} value={name} disabled={!isOwner}
              onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Currency">
            <select value={currency} disabled={!isOwner}
              onChange={(e) => setCurrency(e.target.value as Currency)}>
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c === 'AED' ? 'AED — UAE Dirham' : 'INR — Indian Rupee'}
                </option>
              ))}
            </select>
          </Field>
          {isOwner ? (
            <div className="form-actions form-actions-left">
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving…' : 'Save Settings'}
              </button>
            </div>
          ) : (
            <p className="settings-text">Only the owner can change these settings.</p>
          )}
        </form>
      </section>

      {isOwner && (
        <section className="card settings-card">
          <h2>Online Payments</h2>
          {paymentStatus ? (
            <p className="settings-text">
              Gateway for {paymentStatus.currency}:{' '}
              <strong>{paymentStatus.gateway === 'stripe' ? 'Stripe (card / Apple Pay)' : 'Razorpay (UPI / card)'}</strong>
              <br />
              {paymentStatus.configured
                ? 'Payment links are switched on. Use “Payment Link” on the Credit page to collect a customer payment online.'
                : 'Not set up yet. Add the gateway keys to server/.env (see README) to switch on payment links. Manual payment recording works either way.'}
              {paymentStatus.configured && !paymentStatus.webhookConfigured
                ? ' Warning: the webhook secret is missing, so paid links will not be recorded automatically.'
                : ''}
            </p>
          ) : (
            <p className="settings-text">Checking online payment setup…</p>
          )}
        </section>
      )}

      {isOwner && (
        <section className="card settings-card">
          <h2>Users</h2>
          <p className="settings-text">
            Owners can do everything. Cashiers can add sales, credit and expenses and
            view reports, but cannot delete records or change settings.
          </p>
          <ul className="simple-list">
            {users.map((u) => (
              <li key={u.id}>
                <div>
                  <p className="list-main">{u.name}</p>
                  <p className="list-sub">{u.email}</p>
                </div>
                <span className="method-badge">{u.role === 'owner' ? 'Owner' : 'Cashier'}</span>
                <button type="button" className="btn btn-ghost btn-small" onClick={() => startEditUser(u)}>Edit</button>
                {u.id !== user?.id && (
                  <button type="button" className="btn btn-ghost-danger btn-small" onClick={() => handleDeleteUser(u)}>Delete</button>
                )}
              </li>
            ))}
          </ul>

          <h3 className="settings-subhead">{editingId !== null ? 'Edit user' : 'Add a user'}</h3>
          <form onSubmit={handleAddUser} noValidate>
            <Field label="Name">
              <input type="text" maxLength={60} value={userForm.name} required
                onChange={(e) => setUserForm({ ...userForm, name: e.target.value })} />
            </Field>
            <Field label="Email">
              <input type="email" maxLength={190} value={userForm.email} required
                onChange={(e) => setUserForm({ ...userForm, email: e.target.value })} />
            </Field>
            <Field label={editingId !== null ? 'New password (leave blank to keep current)' : 'Password (at least 8 characters)'}>
              <input type="password" autoComplete="new-password" maxLength={100}
                value={userForm.password} required={editingId === null}
                onChange={(e) => setUserForm({ ...userForm, password: e.target.value })} />
            </Field>
            <Field label="Role">
              <select value={userForm.role}
                onChange={(e) =>
                  setUserForm({ ...userForm, role: e.target.value as Role })
                }>
                <option value="cashier">Cashier</option>
                <option value="owner">Owner</option>
              </select>
            </Field>
            <div className="form-actions form-actions-left">
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving…' : editingId !== null ? 'Save Changes' : 'Create User'}
              </button>
              {editingId !== null && (
                <button type="button" className="btn btn-ghost" onClick={() => {
                  setEditingId(null);
                  setUserForm({ name: '', email: '', password: '', role: 'cashier' });
                }}>Cancel</button>
              )}
            </div>
          </form>
        </section>
      )}

      <section className="card settings-card">
        <h2>Change Password</h2>
        <form onSubmit={handleChangePassword} noValidate>
          <Field label="Current password">
            <input type="password" autoComplete="current-password" maxLength={100}
              value={pwForm.current} required
              onChange={(e) => setPwForm({ ...pwForm, current: e.target.value })} />
          </Field>
          <Field label="New password (at least 8 characters)">
            <input type="password" autoComplete="new-password" maxLength={100}
              value={pwForm.next} required
              onChange={(e) => setPwForm({ ...pwForm, next: e.target.value })} />
          </Field>
          <Field label="Confirm new password">
            <input type="password" autoComplete="new-password" maxLength={100}
              value={pwForm.confirm} required
              onChange={(e) => setPwForm({ ...pwForm, confirm: e.target.value })} />
          </Field>
          <div className="form-actions form-actions-left">
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving…' : 'Change Password'}
            </button>
          </div>
        </form>
      </section>

      <section className="card settings-card">
        <h2>Data</h2>
        <p className="settings-text">
          {recordCount === 0
            ? 'There is no data saved yet.'
            : `${recordCount} record${recordCount === 1 ? '' : 's'} saved in the database ` +
              `(${state.sales.length} sales, ${state.expenses.length} expenses, ` +
              `${state.customers.length} credit customers, ${state.suppliers.length} suppliers, ` +
              `${state.purchases.length} purchases, ${state.inventoryItems.length} stock items).`}{' '}
          Data is stored in MySQL on the server, so it is the same on every device that
          logs in. Reports can be exported as CSV from the Reports page.
        </p>
        {isOwner && (
          <div className="settings-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setConfirm('sample')}>
              Load Sample Data
            </button>
            <button type="button" className="btn btn-danger-outline" onClick={() => setConfirm('clear')}>
              Clear All Data
            </button>
          </div>
        )}
      </section>

      {confirm === 'clear' && (
        <ConfirmDialog
          title="Clear all data?"
          message="This permanently deletes all sales, customers, credit entries, expenses, suppliers, purchases, payments and stock items from the database. Your cafeteria name, currency and user accounts are kept. This cannot be undone."
          confirmLabel="Clear All Data"
          onConfirm={handleConfirm}
          onCancel={() => setConfirm(null)}
        />
      )}
      {confirm === 'sample' && (
        <ConfirmDialog
          title="Load sample data?"
          message="This replaces all current data in the database with sample data, so you can explore the app. This cannot be undone."
          confirmLabel="Load Sample Data"
          onConfirm={handleConfirm}
          onCancel={() => setConfirm(null)}
        />
      )}
    </>
  );
}
