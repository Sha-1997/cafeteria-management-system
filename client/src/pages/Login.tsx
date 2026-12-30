import { useState, type FormEvent } from 'react';
import type { User } from '../types.js';
import { demoLogin, login, registerOwner } from '../store.js';
import { Field } from '../components/ui.js';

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

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const user = needsSetup
        ? await registerOwner({ name, email, password })
        : await login(email, password);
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
            : 'Log in to continue.'}
        </p>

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
          <Field label="Password">
            <input
              type="password"
              autoComplete={needsSetup ? 'new-password' : 'current-password'}
              maxLength={100}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </Field>
          {needsSetup && (
            <p className="login-hint">At least 8 characters. This account will be the owner.</p>
          )}
          {error && <p className="login-error" role="alert">{error}</p>}
          <button type="submit" className="btn btn-primary login-btn" disabled={busy}>
            {busy
              ? 'Please wait…'
              : needsSetup
                ? 'Create Owner Account'
                : 'Log In'}
          </button>
        </form>
        {!needsSetup && (
          <>
            <button type="button" className="btn btn-amber login-btn" style={{ marginTop: 12 }} disabled={busy} onClick={handleDemo}>
              View Live Demo
            </button>
            <p className="login-hint" style={{ marginTop: 10, textAlign: 'center' }}>
              No account needed — explore the dashboard with sample data.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
