import { useState, type FormEvent } from 'react';
import type { User } from '../types.js';
import { demoLogin, login, registerOwner, resetPassword } from '../store.js';
import { Field } from '../components/ui.js';
import SupportButton from '../components/Support.js';
import type { Role } from '../types.js';

// Login page. On first run (no users in the database yet) it becomes
// "Create owner account" instead; after that, registration is closed
// and the owner creates cashier accounts from Settings.
interface LoginProps {
  needsSetup: boolean;
  onLoggedIn: (user: User) => void;
}

export default function Login({ needsSetup, onLoggedIn }: LoginProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Role>('owner');
  const [mode, setMode] = useState<'login' | 'reset'>(() =>
    new URLSearchParams(window.location.search).has('reset') ? 'reset' : 'login');
  const [notice, setNotice] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      if (mode === 'reset') {
        const token = new URLSearchParams(window.location.search).get('reset') ?? '';
        await resetPassword(token, password);
        window.history.replaceState(null, '', window.location.pathname);
        setMode('login');
        setNotice('Password changed. Log in with your new password.');
        return;
      }
      const user = needsSetup
        ? await registerOwner({ name, email, password })
        : await login(email, password, tab);
      onLoggedIn(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDemo() {
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      onLoggedIn(await demoLogin());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-wrap">
      <div className="login-card card">
        <div className="brand-mark login-mark" aria-hidden="true">C</div>
        <h1 className="login-title">Cafeteria Management</h1>
        <p className="login-subtitle">
          {needsSetup
            ? 'Welcome! Create the owner account to get started.'
            : mode === 'reset'
                ? 'Set a new password.'
                : 'Log in to continue.'}
        </p>

        {!needsSetup && mode === 'login' && (
          <div className="flex gap-2 mb-4" role="tablist" aria-label="Login type">
            <button type="button" role="tab" aria-selected={tab === 'owner'}
              className={`btn flex-1 justify-center ${tab === 'owner' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setTab('owner')}>Admin</button>
            <button type="button" role="tab" aria-selected={tab === 'cashier'}
              className={`btn flex-1 justify-center ${tab === 'cashier' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setTab('cashier')}>Cashier</button>
          </div>
        )}
        <form onSubmit={handleSubmit} noValidate>
          {needsSetup && (
            <Field label="Your name">
              <input
                type="text"
                autoComplete="name"
                maxLength={60}
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </Field>
          )}
          {mode !== 'reset' && (
          <Field label="Email">
            <input
              type="email"
              autoComplete="email"
              maxLength={190}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </Field>
          )}
          <Field label={mode === 'reset' ? 'New password (at least 8 characters)' : 'Password'}>
            <input
              type="password"
              autoComplete={needsSetup ? 'new-password' : 'current-password'}
              maxLength={100}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </Field>
          {notice && <p className="login-hint" role="status">{notice}</p>}
          {needsSetup && (
            <p className="login-hint">At least 8 characters. This account will be the owner.</p>
          )}
          {error && <p className="login-error" role="alert">{error}</p>}
          <button type="submit" className="btn btn-primary login-btn" disabled={busy}>
            {busy
              ? 'Please wait…'
              : needsSetup
                ? 'Create Owner Account'
                : mode === 'reset'
                    ? 'Set New Password'
                    : 'Log In'}
          </button>
        </form>
        {!needsSetup && mode !== 'login' && (
          <p className="login-hint mt-3 text-center">
            <button type="button" className="btn btn-ghost btn-small"
              onClick={() => { setMode('login'); setError(null); }}>
              Back to log in
            </button>
          </p>
        )}
        {!needsSetup && mode === 'login' && (
          <>
            <button type="button" className="btn btn-amber login-btn mt-3" disabled={busy} onClick={handleDemo}>
              View Live Demo
            </button>
            <p className="login-hint mt-2.5 text-center">
              No account needed — explore the dashboard with sample data.
            </p>
            <p className="login-hint mt-2 text-center">
              Cannot log in? <SupportButton />
            </p>
          </>
        )}
      </div>
    </div>
  );
}
