import { NavLink, Navigate, Route, Routes } from 'react-router';
import ImportPage from './pages/ImportPage';

/** App shell: top navigation + the page for the current URL. */
export default function App() {
  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">Trade Journal</span>
        <nav>
          <NavLink to="/import">Import</NavLink>
        </nav>
      </header>
      <main className="page">
        <Routes>
          <Route path="/import" element={<ImportPage />} />
          <Route path="*" element={<Navigate to="/import" replace />} />
        </Routes>
      </main>
    </div>
  );
}
