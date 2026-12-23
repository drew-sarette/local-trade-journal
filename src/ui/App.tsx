import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { SyncIndicator } from './components/DriveSync';
import NavMenu from './components/NavMenu';
import AccountSwitch from './components/AccountSwitch';
import { QuickActionsProvider } from './components/QuickActions';
import { useUnit } from './hooks';
import Segmented from './components/Segmented';
import JournalDataProvider from './JournalDataProvider';
import DashboardPage from './pages/DashboardPage';

// Each page's code downloads the first time it is opened, so the app starts with only the
// Dashboard (the start page). The CSV importer, charts and settings come later, when needed.
const TradesPage = lazy(() => import('./pages/TradesPage'));
const TradeDetailPage = lazy(() => import('./pages/TradeDetailPage'));
const LogTradePage = lazy(() => import('./pages/LogTradePage'));
const DaysPage = lazy(() => import('./pages/DaysPage'));
const DayPage = lazy(() => import('./pages/DayPage'));
const DayStatsPage = lazy(() => import('./pages/DayStatsPage'));
const StatsPage = lazy(() => import('./pages/StatsPage'));
const ImportPage = lazy(() => import('./pages/ImportPage'));
const BarImportPage = lazy(() => import('./pages/BarImportPage'));
const ExpensesPage = lazy(() => import('./pages/ExpensesPage'));
const HelpPage = lazy(() => import('./pages/HelpPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));

/** App shell: top navigation + the page for the current URL. */
export default function App() {
  const [unit, setUnit] = useUnit();
  return (
    // The journal data wraps the top bar too: the account switch there needs it.
    <JournalDataProvider>
      <div className="app">
        <header className="topbar">
          <span className="brand">Trade Journal</span>
          <NavMenu />
          <AccountSwitch />
          {/* P&L and MAE/MFE unit for every page. Points = per contract, before fees. */}
          <Segmented
            className="unit-toggle"
            title="Show P&L and MAE/MFE in points (per contract, before fees) or dollars (net)"
            options={[
              { value: 'points', label: 'Points' },
              { value: 'dollars', label: '$' },
            ]}
            value={unit}
            onChange={setUnit}
          />
          <SyncIndicator />
        </header>
        <main className="page">
            <QuickActionsProvider>
              <Suspense fallback={<p className="muted">Loading…</p>}>
                <Routes>
                  <Route path="/dashboard" element={<DashboardPage />} />
                  <Route path="/trades" element={<TradesPage />} />
                  <Route path="/trades/new" element={<LogTradePage />} />
                  <Route path="/trades/:id" element={<TradeDetailPage />} />
                  <Route path="/days" element={<DaysPage />} />
                  {/* A fixed segment wins over :date, so /days/stats is never read as a date. */}
                  <Route path="/days/stats" element={<DayStatsPage />} />
                  <Route path="/days/:date" element={<DayPage />} />
                  <Route path="/stats" element={<StatsPage />} />
                  <Route path="/stats/coach" element={<Navigate to="/stats" replace />} />
                  <Route path="/day-stats" element={<Navigate to="/days/stats" replace />} />
                  <Route path="/import" element={<ImportPage />} />
                  <Route path="/import/bars" element={<BarImportPage />} />
                  <Route path="/expenses" element={<ExpensesPage />} />
                  <Route path="/settings" element={<SettingsPage />} />
                  <Route path="/help" element={<HelpPage />} />
                  <Route path="/settings/:topic" element={<SettingsPage />} />
                  <Route path="*" element={<Navigate to="/dashboard" replace />} />
                </Routes>
              </Suspense>
            </QuickActionsProvider>
        </main>
      </div>
    </JournalDataProvider>
  );
}
