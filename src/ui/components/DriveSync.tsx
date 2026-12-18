/**
 * Settings card for Google Drive: client ID, connect/disconnect, sync status.
 * Plus SyncIndicator, the small status shown in the top bar.
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { formatInZone } from '../../domain/time';
import { BUILT_IN_CLIENT_ID, getClientId, loadGoogleIdentity, setClientId } from '../../sync/googleAuth';
import { clientIdChanged, connectDrive, disconnectDrive, reconnectDrive, syncNow } from '../../sync/syncManager';
import { useSyncStatus } from '../../sync/useSyncStatus';
import { useSettings } from '../hooks';

export function DriveSyncSection() {
  const status = useSyncStatus();
  const settings = useSettings();
  const [clientId, setClientIdText] = useState(getClientId());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  function saveClientId() {
    setClientId(clientId);
    clientIdChanged();
  }

  const shownError = error ?? status.error;

  return (
    <section className="card stack-tight">
      <h2>Google Drive</h2>
      <p className="muted small">
        Keeps the journal in sync between browsers and computers through a hidden app folder in your Google Drive, and lets you upload
        screenshots to a <em>Trade Journal Screenshots</em> folder. The app can only see files it created.
      </p>

      {/* Only when the app was built without a client ID (see README). */}
      {!status.connected && !BUILT_IN_CLIENT_ID && (
        <label className="stack-tight">
          OAuth client ID
          <input
            type="text"
            value={clientId}
            onChange={(e) => setClientIdText(e.target.value)}
            onBlur={saveClientId}
            placeholder="1234…apps.googleusercontent.com"
          />
          <span className="muted small">From Google Cloud Console. The README explains how to create one.</span>
        </label>
      )}

      {!status.connected ? (
        <div>
          <button type="button" disabled={busy || !status.clientId} onClick={() => void run(connectDrive)}>
            Connect Google Drive
          </button>
        </div>
      ) : (
        <>
          <p className="small">
            Connected as <strong>{status.email}</strong>
          </p>
          <p className="small muted">
            {status.syncing
              ? 'Syncing…'
              : status.lastSyncAt
                ? `Last synced ${formatInZone(status.lastSyncAt, settings.displayTimeZone, 'MM/dd HH:mm:ss')}`
                : 'Not synced yet.'}
            {status.localChanges && !status.syncing && ' · changes waiting to sync'}
          </p>
          <div className="row">
            {status.needsSignIn ? (
              <button type="button" disabled={busy} onClick={() => void run(reconnectDrive)}>
                Reconnect
              </button>
            ) : (
              <button type="button" disabled={busy || status.syncing} onClick={() => void run(syncNow)}>
                Sync now
              </button>
            )}
            <button
              type="button"
              className="link"
              disabled={busy}
              onClick={() => {
                if (confirm('Stop syncing with Google Drive? Your data stays in this browser and in Drive.')) void run(disconnectDrive);
              }}
            >
              Disconnect
            </button>
          </div>
          {status.needsSignIn && <p className="small muted">Google sign-ins last about an hour. Click Reconnect to continue syncing.</p>}
        </>
      )}
      {status.notice && <p className="small">{status.notice}</p>}
      {shownError && <p className="loss small">{shownError}</p>}
    </section>
  );
}

/**
 * Reconnect Google Drive in place, without leaving the page: the click opens Google's
 * sign-in popup straight away. The Google script is loaded beforehand, because browsers
 * only allow a popup that opens right after a click.
 */
export function ReconnectButton({ className, label = 'Reconnect' }: { className?: string; label?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    loadGoogleIdentity().catch(() => {}); // a failure shows up on click
  }, []);

  async function reconnect() {
    setBusy(true);
    setError(null);
    try {
      await reconnectDrive();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className={className} disabled={busy} onClick={() => void reconnect()} title={error ?? 'Sign in to Google again to keep syncing'}>
        {busy ? 'Reconnecting…' : label}
      </button>
      {error && (
        <span className="loss small reconnect-error" role="alert" title={error}>
          {error}
        </span>
      )}
    </>
  );
}

/** Top-bar status: only shown once Drive is connected. Links to Settings, except Reconnect, which works in place. */
export function SyncIndicator() {
  const s = useSyncStatus();
  if (!s.connected) return null;
  if (!s.error && s.needsSignIn) return <ReconnectButton className="sync-indicator sync-reconnect small loss" label="☁ Drive: reconnect" />;
  const [text, cls] = s.error
    ? ['Sync error', 'loss']
    : s.syncing
        ? ['Syncing…', 'muted']
        : s.localChanges
          ? ['Not synced yet', 'muted']
          : ['Synced', 'muted'];
  return (
    <Link to="/settings/backup-sync" className={`sync-indicator small ${cls}`} title={s.error ?? (s.email ? `Google Drive: ${s.email}` : undefined)}>
      ☁ {text}
    </Link>
  );
}
