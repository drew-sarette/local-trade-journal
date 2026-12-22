import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { importFiles } from '../../db/importService';
import { db } from '../../db/schema';
import type { ImportSummary } from '../../domain/types';
import { formatInZone } from '../../domain/time';
import { useSettings } from '../hooks';
import Breadcrumbs from '../components/Breadcrumbs';

export default function ImportPage() {
  const settings = useSettings();
  const [useFileAccount, setUseFileAccount] = useState(true);
  const [account, setAccount] = useState('');
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Prefill the account box with the last account used.
  useEffect(() => setAccount(settings.lastImportAccount), [settings.lastImportAccount]);

  const counts = useLiveQuery(async () => ({
    fills: await db.fills.count(),
    trades: (await db.trades.toArray()).filter((t) => !t.deleted).length,
  }));
  const batches = useLiveQuery(() => db.importBatches.orderBy('importedAt').reverse().limit(10).toArray(), []);

  async function handleFiles(fileList: FileList | null) {
    const files = Array.from(fileList ?? []).filter((f) => f.name.toLowerCase().endsWith('.csv'));
    if (files.length === 0) return;
    setBusy(true);
    setError(null);
    setSummary(null);
    try {
      const loaded = await Promise.all(files.map(async (f) => ({ name: f.name, text: await f.text() })));
      const result = await importFiles(db, loaded, {
        accountOverride: useFileAccount ? null : account.trim(),
      });
      setSummary(result);
    } catch (e) {
      console.error(e);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <Breadcrumbs />
      <h1>Import</h1>
      <h2>Fills from Tradovate, Interactive Brokers or TradingView</h2>
      <p className="muted">
        Drop one or more CSV files below; the app tells them apart by their columns. Fills you already imported are skipped
        automatically, so overlapping date ranges are fine.
      </p>
      <ul className="muted small import-help">
        <li>
          <strong>Tradovate:</strong> export the <strong>Fills</strong> report as CSV.
        </li>
        <li>
          <strong>Interactive Brokers:</strong> in Client Portal, Performance &amp; Reports → Flex Queries, create an <strong>Activity Flex Query</strong>{' '}
          with the <strong>Trades</strong> section at the <strong>Execution</strong> level (select all fields), format <strong>CSV</strong>, and run it for the
          dates you want. Times are read as US Eastern, IBKR's default. Only futures are imported; stock and option rows are skipped.
        </li>
        <li>
          <strong>TradingView Paper Trading:</strong> in the Trading Panel, open <strong>History</strong> and export it as CSV. Its times have no
          timezone: they are read in your display timezone (Settings → General), so set TradingView's chart timezone to match before exporting.
          Fills go to the account “TradingView Paper” unless you set one below. Only futures are imported; stock and crypto rows are skipped.
        </li>
      </ul>

      <fieldset className="card">
        <legend>Account</legend>
        <label className="row">
          <input type="radio" checked={useFileAccount} onChange={() => setUseFileAccount(true)} />
          Use the Account column from the file
        </label>
        <label className="row">
          <input type="radio" checked={!useFileAccount} onChange={() => setUseFileAccount(false)} />
          Set account:
          <input
            type="text"
            value={account}
            placeholder="(blank)"
            disabled={useFileAccount}
            onChange={(e) => setAccount(e.target.value)}
          />
        </label>
      </fieldset>

      {/* A <label> wrapping a hidden file input: clicking anywhere opens the file picker. */}
      <label
        className={`dropzone ${dragOver ? 'dragover' : ''} ${busy ? 'busy' : ''}`}
        onDragOver={(e) => {
          e.preventDefault(); // required to allow dropping
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          void handleFiles(e.dataTransfer.files);
        }}
      >
        <input
          type="file"
          accept=".csv,text/csv"
          multiple
          hidden
          disabled={busy}
          onChange={(e) => {
            void handleFiles(e.target.files);
            e.target.value = ''; // allow choosing the same file again
          }}
        />
        {busy ? 'Importing…' : 'Drop CSV files here, or click to choose'}
      </label>

      {error && <div className="card error">Import failed: {error}</div>}
      {summary && <SummaryCard summary={summary} />}

      <p className="muted">
        In the journal: {counts?.fills ?? 0} fills, {counts?.trades ?? 0} trades.
      </p>

      {batches && batches.length > 0 && (
        <section>
          <h2>Recent imports</h2>
          <table className="table">
            <thead>
              <tr>
                <th>When</th>
                <th>Files</th>
                <th className="num">Read</th>
                <th className="num">New</th>
                <th className="num">Duplicates</th>
                <th className="num">Trades created</th>
                <th className="num">Trades updated</th>
              </tr>
            </thead>
            <tbody>
              {batches.map((b) => (
                <tr key={b.id}>
                  <td>{formatInZone(b.importedAt, settings.displayTimeZone, 'MM/dd/yyyy HH:mm')}</td>
                  <td>{b.fileName}</td>
                  <td className="num">{b.summary.fillsRead}</td>
                  <td className="num">{b.summary.newFills}</td>
                  <td className="num">{b.summary.duplicatesSkipped}</td>
                  <td className="num">{b.summary.tradesCreated}</td>
                  <td className="num">{b.summary.tradesUpdated}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <hr />
      <p className="muted">
        MAE/MFE for your trades can be computed from TradingView price bars: <Link to="/import/bars">Import › Price bars</Link>.
      </p>
    </div>
  );
}

function SummaryCard({ summary: s }: { summary: ImportSummary }) {
  const stats: [string, number][] = [
    ['Fills read', s.fillsRead],
    ['New fills', s.newFills],
    ['Duplicates skipped', s.duplicatesSkipped],
    ['Trades created', s.tradesCreated],
    ['Trades updated', s.tradesUpdated],
  ];
  if (s.tradesRemoved) stats.push(['Trades removed', s.tradesRemoved]);

  return (
    <div className="card">
      <h2>Import summary</h2>
      <div className="stat-grid">
        {stats.map(([label, value]) => (
          <div key={label} className="stat">
            <div className="stat-value">{value}</div>
            <div className="stat-label">{label}</div>
          </div>
        ))}
      </div>
      {s.detectedOffset && (
        <p className="muted">
          Export timezone detected: {s.detectedOffset}. Times are stored in UTC.
        </p>
      )}
      {s.warnings.length > 0 && (
        <ul className="warnings">
          {s.warnings.map((w, i) => (
            <li key={i}>{w}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
