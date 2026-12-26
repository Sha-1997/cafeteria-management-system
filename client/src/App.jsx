import { useCallback, useEffect, useRef, useState } from 'react';
import { getState, subscribe } from './store.js';
import { Icon } from './components/ui.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Sales from './pages/Sales.jsx';
import Credit from './pages/Credit.jsx';
import Expenses from './pages/Expenses.jsx';
import Ledger from './pages/Ledger.jsx';
import Settings from './pages/Settings.jsx';

const PAGES = [
  { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
  { id: 'sales', label: 'Sales', icon: 'sales' },
  { id: 'credit', label: 'Credit', icon: 'credit' },
  { id: 'expenses', label: 'Expenses', icon: 'expenses' },
  { id: 'ledger', label: 'Ledger', icon: 'ledger' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
];

export default function App() {
  const [page, setPage] = useState('dashboard');
  const [state, setState] = useState(getState);
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);

  useEffect(() => subscribe(setState), []);

  const showToast = useCallback((message, type = 'success') => {
    clearTimeout(toastTimer.current);
    setToast({ message, type });
    toastTimer.current = setTimeout(() => setToast(null), 3200);
  }, []);

  const goTo = useCallback((next) => {
    setPage(next);
    window.scrollTo({ top: 0 });
  }, []);

  const pageProps = { state, showToast, goTo };

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">C</div>
          <div>
            <p className="brand-name">{state.settings.cafeteriaName}</p>
            <p className="brand-sub">Cafeteria Management</p>
          </div>
        </div>
        <nav className="side-nav" aria-label="Main">
          {PAGES.map((p) => (
            <button
              key={p.id}
              type="button"
              className={page === p.id ? 'nav-item nav-active' : 'nav-item'}
              onClick={() => goTo(p.id)}
              aria-current={page === p.id ? 'page' : undefined}
            >
              <Icon name={p.icon} />
              <span>{p.label}</span>
            </button>
          ))}
        </nav>
        <p className="sidebar-foot">Sales · Credit · Expenses</p>
      </aside>

      <main className="main">
        <div className="main-inner">
          {page === 'dashboard' && <Dashboard {...pageProps} />}
          {page === 'sales' && <Sales {...pageProps} />}
          {page === 'credit' && <Credit {...pageProps} />}
          {page === 'expenses' && <Expenses {...pageProps} />}
          {page === 'ledger' && <Ledger {...pageProps} />}
          {page === 'settings' && <Settings {...pageProps} />}
        </div>
      </main>

      <nav className="bottom-nav" aria-label="Main">
        {PAGES.map((p) => (
          <button
            key={p.id}
            type="button"
            className={page === p.id ? 'bottom-item bottom-active' : 'bottom-item'}
            onClick={() => goTo(p.id)}
            aria-current={page === p.id ? 'page' : undefined}
          >
            <Icon name={p.icon} size={21} />
            <span>{p.label}</span>
          </button>
        ))}
      </nav>

      {toast && (
        <div className={toast.type === 'error' ? 'toast toast-error' : 'toast'} role="status">
          {toast.message}
        </div>
      )}
    </div>
  );
}
