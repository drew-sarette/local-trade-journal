import { lazy, Suspense } from 'react';
import { NavLink, Navigate, Route, Routes } from 'react-router';
import { SyncIndicator } from './components/DriveSync';
import { useUnit } from './hooks';
import JournalDataProvider from './JournalDataProvider';
import DashboardPage from './pages/DashboardPage';

// Each page's code downloads the first time it is opened, so the app starts with only the
// Dashboard (the start page). The CSV importer, charts and settings come later, when needed.
const TradesPage = lazy(() => import('./pages/TradesPage'));
const TradeDetailPage = lazy(() => import('./pages/TradeDetailPage'));
const DaysPage = lazy(() => import('./pages/DaysPage'));
const DayPage = lazy(() => import('./pages/DayPage'));
const DayStatsPage = lazy(() => import('./pages/DayStatsPage'));
const StatsPage = lazy(() => import('./pages/StatsPage'));
const ImportPage = lazy(() => import('./pages/ImportPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));

/** App shell: top navigation + the page for the current URL. */
export default function App() {
  const [unit, setUnit] = useUnit();
  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">Trade Journal</span>
        <nav>
          <NavLink to="/dashboard">Dashboard</NavLink>
          <NavLink to="/trades">Trades</NavLink>
          <NavLink to="/days">Days</NavLink>
          <NavLink to="/stats">Trade stats</NavLink>
          <NavLink to="/import">Import</NavLink>
          <NavLink to="/settings">Settings</NavLink>
        </nav>
        {/* P&L and MAE/MFE unit for every page. Points = per contract, before fees. */}
        <div className="segmented unit-toggle" title="Show P&L and MAE/MFE in points (per contract, before fees) or dollars (net)">
          <button type="button" className={unit === 'points' ? 'selected' : ''} onClick={() => setUnit('points')}>
            Points
          </button>
          <button type="button" className={unit === 'dollars' ? 'selected' : ''} onClick={() => setUnit('dollars')}>
            $
          </button>
        </div>
        <SyncIndicator />
      </header>
      <main className="page">
        <JournalDataProvider>
          <Suspense fallback={<p className="muted">Loading…</p>}>
            <Routes>
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/trades" element={<TradesPage />} />
              <Route path="/trades/:id" element={<TradeDetailPage />} />
              <Route path="/days" element={<DaysPage />} />
              {/* A fixed segment wins over :date, so /days/stats is never read as a date. */}
              <Route path="/days/stats" element={<DayStatsPage />} />
              <Route path="/days/:date" element={<DayPage />} />
              <Route path="/stats" element={<StatsPage />} />
            <Route path="/stats/coach" element={<Navigate to="/stats" replace />} />
              <Route path="/day-stats" element={<Navigate to="/days/stats" replace />} />
              <Route path="/import" element={<ImportPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/settings/:topic" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
          </Suspense>
        </JournalDataProvider>
      </main>
    </div>
  );
}
