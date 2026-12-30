import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchSession, getState, loadState, logout, lowStockItems, subscribe,
} from './store.js';
import { formatLongDate } from './utils.js';
import { Icon } from './components/ui.js';
import Dashboard from './pages/Dashboard.js';
import Sales from './pages/Sales.js';
import Credit from './pages/Credit.js';
import Expenses from './pages/Expenses.js';
import Purchases from './pages/Purchases.js';
import Inventory from './pages/Inventory.js';
import Ledger from './pages/Ledger.js';
import Reports from './pages/Reports.js';
import Settings from './pages/Settings.js';
import Login from './pages/Login.js';
import SupportButton from './components/Support.js';
import type { AppState, PageProps, ShowToast, User } from './types.js';

const PAGES = [
  { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
  { id: 'sales', label: 'Sales', icon: 'sales' },
  { id: 'credit', label: 'Credit', icon: 'credit' },
  { id: 'expenses', label: 'Expenses', icon: 'expenses' },
  { id: 'purchases', label: 'Purchases', icon: 'purchases' },
  { id: 'inventory', label: 'Inventory', icon: 'inventory' },
  { id: 'ledger', label: 'Ledger', icon: 'ledger' },
  { id: 'reports', label: 'Reports', icon: 'reports' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
];

// Mobile bottom nav keeps the four daily pages; the rest live under "More".
const MOBILE_MAIN = ['dashboard', 'sales', 'credit', 'expenses'];
const MOBILE_MORE = PAGES.filter((p) => !MOBILE_MAIN.includes(p.id));

export default function App() {
  const [page, setPage] = useState('dashboard');
  const [state, setState] = useState<AppState>(getState);
  const [toast, setToast] = useState<{ message: string; type: string } | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  // Auth: 'loading' until the session check answers, then user or null.
  const [authLoading, setAuthLoading] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => subscribe((next) => setState(next)), []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const session = await fetchSession();
        if (cancelled) return;
        setNeedsSetup(session.needsSetup);
        if (session.user) {
          await loadState();
          if (!cancelled) setUser(session.user);
        }
      } catch (err) {
        if (!cancelled) {
          setServerError(err instanceof Error ? err.message : 'Could not reach the server.');
        }
      } finally {
        if (!cancelled) setAuthLoading(false);
      }
    })();
    const onUnauthorized = () => setUser(null);
    window.addEventListener('cafeteria:unauthorized', onUnauthorized);
    return () => {
      cancelled = true;
      window.removeEventListener('cafeteria:unauthorized', onUnauthorized);
    };
  }, []);

  // Auto-refresh so balances update on screen after an online payment
  // (webhook records it server-side) without a manual page refresh:
  // refetch quietly when the window regains focus, and every 5 seconds
  // while a payment link is still pending. This only replaces the data
  // state — open modals/forms keep their own local state untouched.
  const hasPendingPaymentLink = (state.paymentLinks || []).some(
    (link) => link.status === 'pending',
  );
  useEffect(() => {
    if (!user) return undefined;
    const refreshQuietly = () => {
      if (document.visibilityState === 'visible') loadState().catch(() => undefined);
    };
    window.addEventListener('focus', refreshQuietly);
    document.addEventListener('visibilitychange', refreshQuietly);
    const timer = hasPendingPaymentLink
      ? setInterval(refreshQuietly, 5000)
      : null;
    return () => {
      window.removeEventListener('focus', refreshQuietly);
      document.removeEventListener('visibilitychange', refreshQuietly);
      if (timer) clearInterval(timer);
    };
  }, [user, hasPendingPaymentLink]);

  async function handleLogout() {
    await logout();
    setUser(null);
    setPage('dashboard');
  }

  const showToast: ShowToast = useCallback((message, type = 'success') => {
    clearTimeout(toastTimer.current);
    setToast({ message, type });
    toastTimer.current = setTimeout(() => setToast(null), 3200);
  }, []);

  const goTo = useCallback((next: string) => {
    setPage(next);
    setMoreOpen(false);
    window.scrollTo({ top: 0 });
  }, []);

  const pageProps: PageProps = { state, showToast, goTo, user: user as User };
  const currentPage = PAGES.find((p) => p.id === page) || PAGES[0];
  const lowStockCount = lowStockItems(state).length;
  const moreActive = MOBILE_MORE.some((p) => p.id === page);

  const navButton = (
    p: (typeof PAGES)[number],
    className: string,
    activeClass: string,
  ) => (
    <button
      key={p.id}
      type="button"
      className={page === p.id ? `${className} ${activeClass}` : className}
      onClick={() => goTo(p.id)}
      aria-current={page === p.id ? 'page' : undefined}
    >
      <span className="nav-icon-wrap">
        <Icon name={p.icon} size={className === 'bottom-item' ? 21 : 20} />
        {p.id === 'inventory' && lowStockCount > 0 && (
          <span className="nav-badge" aria-label={`${lowStockCount} low-stock items`}>
            {lowStockCount}
          </span>
        )}
      </span>
      <span>{p.label}</span>
    </button>
  );

  if (authLoading) {
    return (
      <div className="login-wrap">
        <p className="login-subtitle">Loading…</p>
      </div>
    );
  }

  if (serverError && !user) {
    return (
      <div className="login-wrap">
        <div className="login-card card">
          <h1 className="login-title">Cafeteria Management</h1>
          <p className="login-error" role="alert">{serverError}</p>
          <p className="login-hint">
            Start the backend first: in the server folder run npm run dev,
            then refresh this page.
          </p>
          <button
            type="button"
            className="btn btn-primary login-btn"
            onClick={() => window.location.reload()}
          >
            Try Again
          </button>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <Login
        needsSetup={needsSetup}
        onLoggedIn={(loggedInUser) => {
          setNeedsSetup(false);
          setServerError(null);
          setUser(loggedInUser);
        }}
      />
    );
  }

  return (
    <div className={user.role === 'owner' ? 'app' : 'app role-cashier'}>
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            {state.settings.cafeteriaName.trim().charAt(0).toUpperCase() || 'C'}
          </div>
          <div>
            <p className="brand-name">{state.settings.cafeteriaName}</p>
            <p className="brand-sub">Cafeteria Management</p>
          </div>
        </div>
        <nav className="side-nav" aria-label="Main">
          {PAGES.map((p) => navButton(p, 'nav-item', 'nav-active'))}
        </nav>
        <div className="sidebar-user">
          <p className="sidebar-user-name">{user.name}</p>
          <p className="sidebar-user-role">{user.role === 'owner' ? 'Owner' : 'Cashier'}</p>
          <SupportButton className="btn btn-small sidebar-logout" />
          <button type="button" className="btn btn-small sidebar-logout" onClick={handleLogout}>
            Log Out
          </button>
        </div>
      </aside>

      <div className="content">
        <header className="top-header">
          <div className="header-left">
            <div className="brand-mark header-mark" aria-hidden="true">
              {state.settings.cafeteriaName.trim().charAt(0).toUpperCase() || 'C'}
            </div>
            <div className="header-titles">
              <p className="header-cafeteria">{state.settings.cafeteriaName}</p>
              <p className="header-page">{currentPage.label}</p>
            </div>
          </div>
          <div className="header-right">
            {lowStockCount > 0 && (
              <button
                type="button"
                className="header-alert"
                onClick={() => goTo('inventory')}
                title="View low-stock items"
              >
                <Icon name="alert" size={16} />
                <span>
                  {lowStockCount} low-stock item{lowStockCount === 1 ? '' : 's'}
                </span>
              </button>
            )}
            <p className="header-date">{formatLongDate()}</p>
            <button type="button" className="btn btn-small btn-ghost header-logout" onClick={handleLogout}>
              Log Out
            </button>
          </div>
        </header>

        <main className="main">
          <div className="main-inner">
            {page === 'dashboard' && <Dashboard {...pageProps} />}
            {page === 'sales' && <Sales {...pageProps} />}
            {page === 'credit' && <Credit {...pageProps} />}
            {page === 'expenses' && <Expenses {...pageProps} />}
            {page === 'purchases' && <Purchases {...pageProps} />}
            {page === 'inventory' && <Inventory {...pageProps} />}
            {page === 'ledger' && <Ledger {...pageProps} />}
            {page === 'reports' && <Reports {...pageProps} />}
            {page === 'settings' && <Settings {...pageProps} />}
          </div>
        </main>
      </div>

      {moreOpen && (
        <div className="more-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setMoreOpen(false)}>
          <div className="more-sheet" role="dialog" aria-modal="true" aria-label="More pages">
            <p className="more-title">More</p>
            <div className="more-grid">
              {MOBILE_MORE.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={page === p.id ? 'more-item more-active' : 'more-item'}
                  onClick={() => goTo(p.id)}
                >
                  <span className="nav-icon-wrap">
                    <Icon name={p.icon} size={24} />
                    {p.id === 'inventory' && lowStockCount > 0 && (
                      <span className="nav-badge">{lowStockCount}</span>
                    )}
                  </span>
                  <span>{p.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <nav className="bottom-nav" aria-label="Main">
        {PAGES.filter((p) => MOBILE_MAIN.includes(p.id)).map((p) =>
          navButton(p, 'bottom-item', 'bottom-active'),
        )}
        <button
          type="button"
          className={moreActive || moreOpen ? 'bottom-item bottom-active' : 'bottom-item'}
          onClick={() => setMoreOpen((open) => !open)}
          aria-expanded={moreOpen}
        >
          <Icon name="more" size={21} />
          <span>More</span>
        </button>
      </nav>

      {toast && (
        <div className={toast.type === 'error' ? 'toast toast-error' : 'toast'} role="status">
          {toast.message}
        </div>
      )}
    </div>
  );
}
