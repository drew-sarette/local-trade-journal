/** Settings sections: general (timezone, default fee), contract specs, storage. */
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import {
  backupFileName,
  checkBackup,
  deleteAllData,
  exportDatabase,
  restoreBackup,
  tableCounts,
  type BackupCheck,
} from '../../db/backup';
import { requestPersistentStorage } from '../../db/init';
import { setSetting } from '../../db/settings';
import { addContractSpec, deleteContractSpec, setDefaultFee, setDisplayTimeZone, updateContractSpec } from '../../db/preferences';
import { db } from '../../db/schema';
import { browserTimeZone, dateInZone, formatInZone } from '../../domain/time';
import { useSettings } from '../hooks';
import { getSyncStatus, localDataReplaced } from '../../sync/syncManager';
import { NumberField } from './fields';

/** Run an async action, showing "Saving…" and any error message. */
function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      throw e; // lets NumberField mark itself invalid
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run };
}

export function GeneralSettings() {
  const settings = useSettings();
  const { busy, error, run } = useAction();
  const zones = Intl.supportedValuesOf('timeZone');
  const browserTz = browserTimeZone();

  return (
    <section className="card stack-tight">
      <h2>General</h2>

      <label className="stack-tight">
        Display timezone
        <select
          value={settings.displayTimeZone}
          disabled={busy}
          onChange={(e) => void run(() => setDisplayTimeZone(db, e.target.value)).catch(() => {})}
        >
          {/* Make sure the current value is listed even if this browser's list lacks it. */}
          {!zones.includes(settings.displayTimeZone) && <option value={settings.displayTimeZone}>{settings.displayTimeZone}</option>}
          {zones.map((z) => (
            <option key={z} value={z}>
              {z}
              {z === browserTz ? ' (this computer)' : ''}
            </option>
          ))}
        </select>
      </label>
      <p className="muted small">
        Used to show times and to put each trade on a calendar day (by its entry time). Changing it re-assigns trades to
        days; day notes, tags and levels stay on their date.
      </p>

      <label className="stack-tight">
        Default fee per contract, per side ($)
        <NumberField
          value={settings.defaultFeePerContract}
          min={0}
          onSave={(v) => run(() => setDefaultFee(db, v ?? 0))}
        />
      </label>
      <p className="muted small">
        Used only for fills whose export has no commission. Those trades show "includes default fee".
      </p>

      {busy && <p className="muted small">Updating trades…</p>}
      {error && <p className="loss small">{error}</p>}
    </section>
  );
}

export function ContractSpecsManager() {
  const specs = useLiveQuery(async () => (await db.contractSpecs.toArray()).filter((s) => !s.deleted).sort((a, b) => a.root.localeCompare(b.root)), []);
  const { busy, error, run } = useAction();
  const [root, setRoot] = useState('');
  const [pointValue, setPointValue] = useState('');
  const [tickSize, setTickSize] = useState('');
  if (!specs) return null;

  async function add() {
    await run(() => addContractSpec(db, root, Number(pointValue), Number(tickSize))).catch(() => undefined);
    // Clear the form only if it worked (the new root now exists).
    if (await db.contractSpecs.where('root').equals(root.trim().toUpperCase()).first()) {
      setRoot('');
      setPointValue('');
      setTickSize('');
    }
  }

  return (
    <section className="card stack-tight">
      <h2>Contracts</h2>
      <p className="muted small">
        Point value = dollars per 1.00 point per contract. Symbols like NQZ6 are matched by their root (NQ). Changing a
        point value recalculates P&L for every trade in that product.
      </p>
      <table className="table compact spec-table">
        <colgroup>
          <col className="col-root" />
          <col />
          <col />
          <col className="col-delete" />
        </colgroup>
        <thead>
          <tr>
            <th>Root</th>
            <th className="num">Point value ($)</th>
            <th className="num">Tick size</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {specs.map((s) => (
            <tr key={s.id}>
              <td>
                <strong>{s.root}</strong>
              </td>
              <td className="num">
                <NumberField value={s.pointValue} min={0} onSave={(v) => run(() => updateContractSpec(db, s.id, { pointValue: v ?? 0 }))} />
              </td>
              <td className="num">
                <NumberField value={s.tickSize} min={0} onSave={(v) => run(() => updateContractSpec(db, s.id, { tickSize: v ?? 0 }))} />
              </td>
              <td>
                <button
                  type="button"
                  className="link"
                  title="Delete"
                  onClick={() => {
                    if (confirm(`Delete ${s.root}?`)) void run(() => deleteContractSpec(db, s.id)).catch(() => {});
                  }}
                >
                  ✕
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="row spec-add">
        <input type="text" placeholder="Root, e.g. ZN" value={root} onChange={(e) => setRoot(e.target.value)} />
        <input type="number" step="any" placeholder="Point value" value={pointValue} onChange={(e) => setPointValue(e.target.value)} />
        <input type="number" step="any" placeholder="Tick size" value={tickSize} onChange={(e) => setTickSize(e.target.value)} />
        <button type="button" disabled={busy} onClick={() => void add()}>
          Add
        </button>
      </div>
      {busy && <p className="muted small">Updating trades…</p>}
      {error && <p className="loss small">{error}</p>}
    </section>
  );
}

export function StorageStatus() {
  const settings = useSettings();
  const [usage, setUsage] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    navigator.storage
      ?.estimate?.()
      .then((e) => setUsage(e.usage !== undefined ? `${(e.usage / 1024 / 1024).toFixed(1)} MB used` : null))
      .catch(() => setUsage(null));
  }, [settings.storagePersisted]);

  const status =
    settings.storagePersisted === true
      ? { text: 'Persistent: the browser will not clear this data on its own.', cls: 'win' }
      : settings.storagePersisted === false
        ? { text: 'Not persistent: the browser may clear this data if disk space runs low.', cls: 'loss' }
        : { text: 'Not checked yet (or not supported by this browser).', cls: 'muted' };

  return (
    <section className="card stack-tight">
      <h2>Storage</h2>
      <p className={status.cls}>{status.text}</p>
      {usage && <p className="muted small">{usage}</p>}
      {settings.storagePersisted !== true && (
        <div>
          <button
            type="button"
            disabled={asking}
            onClick={async () => {
              setAsking(true);
              await requestPersistentStorage();
              setAsking(false);
            }}
          >
            Ask the browser again
          </button>
        </div>
      )}
      <p className="muted small">
        All data lives only in this browser. Browsers grant persistence based on how you use the site (bookmarking or
        installing it helps). Either way, export a backup regularly.
      </p>
    </section>
  );
}

/** Readable names for the tables shown in the import summary. */
const TABLE_LABELS: Record<string, string> = {
  fills: 'Fills',
  trades: 'Trades',
  tradeJournals: 'Trade journal entries',
  days: 'Day notes/tags',
  dayLevels: 'Day levels',
  levelNames: 'Level names',
  setups: 'Setups',
  grades: 'Grades',
  tagCategories: 'Tag categories',
  tags: 'Tags',
  contractSpecs: 'Contracts',
  screenshots: 'Screenshots',
  importBatches: 'Import history',
  settings: 'Settings',
};

/** Save a text file to the user's Downloads folder. */
function downloadText(fileName: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

export function BackupSection() {
  const settings = useSettings();
  const tz = settings.displayTimeZone;
  const [pending, setPending] = useState<{ fileName: string; check: BackupCheck; current: Record<string, number> } | null>(null);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  async function doExport() {
    setBusy(true);
    try {
      const backup = await exportDatabase(db);
      downloadText(backupFileName(dateInZone(backup.exportedAt, tz)), JSON.stringify(backup));
      await setSetting(db, 'lastBackupAt', backup.exportedAt);
      setMessage({ text: 'Backup downloaded. Keep it somewhere safe (e.g. a cloud drive).', ok: true });
    } catch (e) {
      setMessage({ text: `Export failed: ${e instanceof Error ? e.message : String(e)}`, ok: false });
    } finally {
      setBusy(false);
    }
  }

  async function chooseFile(file: File | undefined) {
    if (!file) return;
    setMessage(null);
    try {
      const check = checkBackup(db, await file.text());
      setPending({ fileName: file.name, check, current: await tableCounts(db) });
    } catch (e) {
      setPending(null);
      setMessage({ text: `${file.name}: ${e instanceof Error ? e.message : String(e)}`, ok: false });
    }
  }

  async function doRestore() {
    if (!pending) return;
    const syncNote = getSyncStatus().connected
      ? '\n\nGoogle Drive sync is connected: after restoring, it merges with the copy in Drive, and records changed more recently there win.'
      : '';
    if (!confirm(`Replace ALL current data with this backup? This cannot be undone. Consider exporting first.${syncNote}`)) return;
    setBusy(true);
    try {
      await restoreBackup(db, pending.check);
      localDataReplaced(); // with Drive sync on, merge the restored data with Drive's copy
      setPending(null);
      setMessage({ text: 'Backup restored.', ok: true });
    } catch (e) {
      setMessage({ text: `Import failed, nothing was changed: ${e instanceof Error ? e.message : String(e)}`, ok: false });
    } finally {
      setBusy(false);
    }
  }

  async function doDeleteAll() {
    const syncNote = getSyncStatus().connected
      ? '\n\nGoogle Drive sync is connected, so the data will come back from Drive on the next sync. To start over everywhere, disconnect Drive first.'
      : '';
    const typed = prompt(`This deletes ALL trades, notes, tags and settings in this browser. Type DELETE to confirm.${syncNote}`);
    if (typed !== 'DELETE') return;
    await deleteAllData(db);
    localDataReplaced();
    window.location.reload(); // start the app fresh
  }

  return (
    <section className="card stack-tight">
      <h2>Backup</h2>
      <p className="muted small">
        Last backup:{' '}
        {settings.lastBackupAt ? formatInZone(settings.lastBackupAt, tz, 'MM/dd/yyyy HH:mm') : <strong className="loss">never</strong>}
      </p>
      <div>
        <button type="button" disabled={busy} onClick={() => void doExport()}>
          Export all data (JSON)
        </button>
      </div>

      <label className="stack-tight">
        Restore from a backup file
        <input type="file" accept=".json,application/json" disabled={busy} onChange={(e) => {
          void chooseFile(e.target.files?.[0]);
          e.target.value = '';
        }} />
      </label>

      {pending && (
        <div className="stack-tight">
          <p className="small">
            <strong>{pending.fileName}</strong>, exported {formatInZone(pending.check.backup.exportedAt, tz, 'MM/dd/yyyy HH:mm')}
          </p>
          <table className="table compact">
            <thead>
              <tr>
                <th></th>
                <th className="num">In backup</th>
                <th className="num">Now</th>
              </tr>
            </thead>
            <tbody>
              {Object.keys(pending.current)
                .filter((t) => pending.check.counts[t] || pending.current[t])
                .map((t) => (
                  <tr key={t}>
                    <td>{TABLE_LABELS[t] ?? t}</td>
                    <td className="num">{pending.check.counts[t] ?? 0}</td>
                    <td className="num">{pending.current[t]}</td>
                  </tr>
                ))}
            </tbody>
          </table>
          <div className="row">
            <button type="button" className="danger" disabled={busy} onClick={() => void doRestore()}>
              Replace all data with this backup
            </button>
            <button type="button" className="link" onClick={() => setPending(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {message && <p className={`small ${message.ok ? 'win' : 'loss'}`}>{message.text}</p>}

      <details>
        <summary className="muted small">Danger zone</summary>
        <button type="button" className="danger" onClick={() => void doDeleteAll()}>
          Delete all data…
        </button>
      </details>
    </section>
  );
}
