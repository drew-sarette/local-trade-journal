/**
 * Settings card for Google Drive: client ID, connect/disconnect, sync status.
 * Plus SyncIndicator, the small status shown in the top bar.
 */
import { useEffect, useState } from 'react';
import { formatInZone } from '../../domain/time';
import { BUILT_IN_CLIENT_ID, getClientId, loadGoogleIdentity, setClientId } from '../../sync/googleAuth';
import { clientIdChanged, connectDrive, disconnectDrive, reconnectDrive, syncFromClick } from '../../sync/syncManager';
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
      <p className="muted small">
        It syncs only when you click <strong>Sync now</strong> (here, in the top bar or in the quick actions). Closing the tab with
        changes not synced yet asks you first. Sync when you start on another device too, to get what you changed elsewhere.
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
            {status.remoteChanges && !status.syncing && ' · another device synced changes since'}
          </p>
          <div className="row">
            <button type="button" disabled={busy || status.syncing} onClick={() => void run(syncFromClick)}>
              Sync now
            </button>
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
          {status.needsSignIn && <p className="small muted">Google sign-ins last about an hour, so Sync now may ask you to sign in again first.</p>}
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

/**
 * Top-bar sync button: only shown once Drive is connected. Click to sync (signing in again
 * first if the sign-in expired). Says when there's something to sync, either way.
 */
export function SyncIndicator() {
  const s = useSyncStatus();
  const [error, setError] = useState<string | null>(null);
  if (!s.connected) return null;
  const [text, cls, title] = s.syncing
    ? ['Syncing…', 'muted', 'Syncing with Google Drive']
    : s.error
      ? ['Sync failed: retry', 'loss', s.error]
      : s.localChanges
        ? ['Sync now', 'attention', 'You have changes not synced to Google Drive yet']
        : s.remoteChanges
          ? ['Sync now', 'attention', 'Another device synced changes to Google Drive since this one last synced']
          : ['Synced', 'muted', s.email ? `Google Drive: ${s.email}. Click to sync.` : 'Click to sync.'];
  return (
    <>
      <button
        type="button"
        className={`sync-indicator small ${cls}`}
        disabled={s.syncing}
        title={error ?? title}
        onClick={() => {
          setError(null);
          void syncFromClick().catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
        }}
      >
        ☁ {text}
      </button>
      {error && (
        <span className="loss small reconnect-error" role="alert" title={error}>
          {error}
        </span>
      )}
    </>
  );
}
