import { useState, type FormEvent } from 'react';
import { contactSupport } from '../store.js';
import { Field, Modal } from './ui.js';

// Contact Support: available on the login screen and inside the app.
// The request is emailed to the support team, who verify the details
// before issuing any password reset link manually.
export default function SupportButton({ className = 'btn btn-ghost btn-small' }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', cafeteria: '', location: '', issue: '' });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setError(null);
    try {
      await contactSupport(form);
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally { setBusy(false); }
  }

  return (
    <>
      <button type="button" className={className} onClick={() => { setOpen(true); setDone(false); }}>
        Contact Support
      </button>
      {open && (
        <Modal title="Contact Support" onClose={() => setOpen(false)}>
          {done ? (
            <div>
              <p>Thank you for contacting us. Your message has been sent to our support team. We will contact you by email or phone after checking your details.</p>
              <div className="form-actions">
                <button type="button" className="btn btn-primary" onClick={() => setOpen(false)}>Close</button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate>
              <Field label="Your name">
                <input maxLength={80} value={form.name} required
                  onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </Field>
              <Field label="Email">
                <input type="email" maxLength={190} value={form.email} required
                  onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </Field>
              <Field label="Cafeteria name">
                <input maxLength={80} value={form.cafeteria}
                  onChange={(e) => setForm({ ...form, cafeteria: e.target.value })} />
              </Field>
              <Field label="Location">
                <input maxLength={120} value={form.location}
                  onChange={(e) => setForm({ ...form, location: e.target.value })} />
              </Field>
              <Field label="What help do you need?">
                <textarea maxLength={1000} rows={4} value={form.issue} required
                  placeholder="Example: I cannot log in to my admin account."
                  onChange={(e) => setForm({ ...form, issue: e.target.value })} />
              </Field>
              {error && <p className="login-error" role="alert">{error}</p>}
              <div className="form-actions">
                <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  {busy ? 'Sending…' : 'Send to Support'}
                </button>
              </div>
            </form>
          )}
        </Modal>
      )}
    </>
  );
}
