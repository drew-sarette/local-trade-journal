/** Settings sections: general (timezone, default fee), contract specs, storage. */
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { requestPersistentStorage } from '../../db/init';
import { addContractSpec, deleteContractSpec, setDefaultFee, setDisplayTimeZone, updateContractSpec } from '../../db/preferences';
import { db } from '../../db/schema';
import { browserTimeZone } from '../../domain/time';
import { useSettings } from '../hooks';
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
