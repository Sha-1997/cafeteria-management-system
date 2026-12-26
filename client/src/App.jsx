import { useCallback, useEffect, useRef, useState } from 'react';
import { getState, lowStockItems, subscribe } from './store.js';
import { formatLongDate } from './utils.js';
import { Icon } from './components/ui.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Sales from './pages/Sales.jsx';
import Credit from './pages/Credit.jsx';
import Expenses from './pages/Expenses.jsx';
import Purchases from './pages/Purchases.jsx';
import Inventory from './pages/Inventory.jsx';
import Ledger from './pages/Ledger.jsx';
import Reports from './pages/Reports.jsx';
import Settings from './pages/Settings.jsx';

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
  const [state, setState] = useState(getState);
  const [toast, setToast] = useState(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const toastTimer = useRef(null);

  useEffect(() => subscribe(setState), []);

  const showToast = useCallback((message, type = 'success') => {
    clearTimeout(toastTimer.current);
    setToast({ message, type });
    toastTimer.current = setTimeout(() => setToast(null), 3200);
  }, []);

  const goTo = useCallback((next) => {
    setPage(next);
    setMoreOpen(false);
    window.scrollTo({ top: 0 });
  }, []);

  const pageProps = { state, showToast, goTo };
  const currentPage = PAGES.find((p) => p.id === page) || PAGES[0];
  const lowStockCount = lowStockItems(state).length;
  const moreActive = MOBILE_MORE.some((p) => p.id === page);

  const navButton = (p, className, activeClass) => (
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

  return (
    <div className="app">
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
        <p className="sidebar-foot">Sales · Credit · Expenses · Stock</p>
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
