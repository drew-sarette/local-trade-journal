/**
 * Settings → Danger zone: delete all data in this browser, and optionally in Google Drive
 * (which also wipes your other synced devices on their next sync).
 */
import { useState } from 'react';
import { deleteAllData } from '../../db/backup';
import { db } from '../../db/schema';
import { disconnectDrive, wipeEverywhere } from '../../sync/syncManager';
import { useSyncStatus } from '../../sync/useSyncStatus';

const CONFIRM_WORD = 'DELETE';

export function DangerZoneSection() {
  const sync = useSyncStatus();
  const [open, setOpen] = useState(false);
  const [alsoDrive, setAlsoDrive] = useState(false);
  const [trashScreenshots, setTrashScreenshots] = useState(true);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const wipeDrive = sync.connected && alsoDrive;
  const canDelete = typed === CONFIRM_WORD && !busy && !(wipeDrive && sync.needsSignIn);

  function close() {
    setOpen(false);
    setTyped('');
    setError(null);
  }

  async function doDelete() {
    setBusy(true);
    setError(null);
    try {
      if (wipeDrive) {
        await wipeEverywhere({ trashScreenshots });
      } else {
        // Otherwise the next sync would bring everything back from Drive.
        if (sync.connected) await disconnectDrive();
        await deleteAllData(db);
      }
      window.location.reload(); // start the app fresh
    } catch (e) {
      setError(`Nothing was deleted: ${e instanceof Error ? e.message : String(e)}`);
      setBusy(false);
    }
  }

  return (
    <section className="card danger-zone stack-tight">
      <h2>Danger zone</h2>
      {!open ? (
        <>
          <p className="muted small">Permanently delete all trades, notes, tags, screenshot links and settings. Export a backup first if you might want them back.</p>
          <div>
            <button type="button" className="danger" onClick={() => setOpen(true)}>
              Delete all data…
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="small">
            This deletes <strong>everything in this browser</strong>: trades, fills, notes, tags, levels, screenshot links, playbooks and settings. It
            cannot be undone.
          </p>

          {sync.connected ? (
            <>
              <label className="row small">
                <input type="checkbox" checked={alsoDrive} onChange={(e) => setAlsoDrive(e.target.checked)} />
                Also delete the data in Google Drive ({sync.email})
              </label>
              {alsoDrive ? (
                <div className="stack-tight indent">
                  <p className="small muted">
                    Your other browsers and computers that sync with this Drive will also delete their data the next time they sync. This browser stays
                    connected.
                  </p>
                  <label className="row small">
                    <input type="checkbox" checked={trashScreenshots} onChange={(e) => setTrashScreenshots(e.target.checked)} />
                    Move the <em>Trade Journal Screenshots</em> folder to the Drive trash (restorable for 30 days)
                  </label>
                  {sync.needsSignIn && <p className="small loss">The Google sign-in has expired. Click Reconnect in the Google Drive section first.</p>}
                </div>
              ) : (
                <p className="small muted indent">
                  The copy in Google Drive is kept, and this browser disconnects from Drive (otherwise the next sync would bring everything back).
                  Connect again later to download it.
                </p>
              )}
            </>
          ) : (
            <p className="small muted">Google Drive isn't connected, so only this browser is affected.</p>
          )}

          <label className="stack-tight small">
            Type {CONFIRM_WORD} to confirm
            <input type="text" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" disabled={busy} />
          </label>
          <div className="row">
            <button type="button" className="danger" disabled={!canDelete} onClick={() => void doDelete()}>
              {busy ? 'Deleting…' : wipeDrive ? 'Delete everything here and in Drive' : 'Delete everything in this browser'}
            </button>
            <button type="button" className="link" disabled={busy} onClick={close}>
              Cancel
            </button>
          </div>
          {error && <p className="small loss">{error}</p>}
        </>
      )}
    </section>
  );
}
