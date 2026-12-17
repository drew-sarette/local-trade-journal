import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// HashRouter keeps the page path in the "#" part of the URL (e.g. /#/import), which works
// on static hosting like GitHub Pages without any server configuration.
import { HashRouter } from 'react-router';
import App from './ui/App';
import { requestPersistentStorage } from './db/init';
import { db } from './db/schema';
import { startSync } from './sync/syncManager';
import './ui/styles.css';

requestPersistentStorage();
startSync(db); // Google Drive sync, if connected

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </StrictMode>,
);
