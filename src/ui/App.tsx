import { NavLink, Navigate, Route, Routes } from 'react-router';
import { SyncIndicator } from './components/DriveSync';
import { useUnit } from './hooks';
import DashboardPage from './pages/DashboardPage';
import DayPage from './pages/DayPage';
import DaysPage from './pages/DaysPage';
import ImportPage from './pages/ImportPage';
import SettingsPage from './pages/SettingsPage';
import StatsPage from './pages/StatsPage';
import DayStatsPage from './pages/DayStatsPage';
import TradeDetailPage from './pages/TradeDetailPage';
import TradesPage from './pages/TradesPage';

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
        <Routes>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/trades" element={<TradesPage />} />
          <Route path="/trades/:id" element={<TradeDetailPage />} />
          <Route path="/days" element={<DaysPage />} />
          {/* A fixed segment wins over :date, so /days/stats is never read as a date. */}
          <Route path="/days/stats" element={<DayStatsPage />} />
          <Route path="/days/:date" element={<DayPage />} />
          <Route path="/stats" element={<StatsPage />} />
          <Route path="/day-stats" element={<Navigate to="/days/stats" replace />} />
          <Route path="/import" element={<ImportPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </main>
    </div>
  );
}
