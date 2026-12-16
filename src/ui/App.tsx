import { NavLink, Navigate, Route, Routes } from 'react-router';
import ImportPage from './pages/ImportPage';
import SettingsPage from './pages/SettingsPage';
import TradeDetailPage from './pages/TradeDetailPage';
import TradesPage from './pages/TradesPage';

/** App shell: top navigation + the page for the current URL. */
export default function App() {
  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">Trade Journal</span>
        <nav>
          <NavLink to="/trades">Trades</NavLink>
          <NavLink to="/import">Import</NavLink>
          <NavLink to="/settings">Settings</NavLink>
        </nav>
      </header>
      <main className="page">
        <Routes>
          <Route path="/trades" element={<TradesPage />} />
          <Route path="/trades/:id" element={<TradeDetailPage />} />
          <Route path="/import" element={<ImportPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/trades" replace />} />
        </Routes>
      </main>
    </div>
  );
}
