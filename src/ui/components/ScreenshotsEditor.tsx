/**
 * Screenshots on a trade or a day. Only links are stored. Two ways to add one:
 * - paste a link (TradingView snapshot, Google Drive file, or any web link);
 * - when Google Drive is connected: upload an image (choose a file, drop it here, or
 *   paste it with Ctrl/Cmd+V). It goes to the "Trade Journal Screenshots" Drive folder,
 *   stays private, and its Drive link is stored.
 * Recognised links show a preview; clicking it opens the original in a new tab.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { db } from '../../db/schema';
import { addScreenshot, deleteScreenshot, screenshotsFor, updateScreenshotCaption, type ScreenshotOwner } from '../../db/screenshots';
import { describeScreenshotUrl, type ScreenshotKind } from '../../domain/screenshots';
import type { Screenshot } from '../../domain/types';
import { drivePreview, uploadScreenshot } from '../../sync/syncManager';
import { useSyncStatus } from '../../sync/useSyncStatus';
import { InlineRename } from './ListManagers';

const KIND_LABEL: Record<ScreenshotKind, string> = {
  tradingview: 'TradingView',
  'google-drive': 'Google Drive',
  image: 'Image',
  link: 'Link',
};

const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
const EXTENSIONS: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' };

interface Props {
  owner: ScreenshotOwner;
  /** Start of uploaded file names, e.g. "2026-12-16 NQZ2026 long". */
  fileNameHint: string;
}

export default function ScreenshotsEditor({ owner, fileNameHint }: Props) {
  const key = 'tradeId' in owner ? `t:${owner.tradeId}` : `d:${owner.date}`;
  const shots = useLiveQuery(() => screenshotsFor(db, owner), [key]);
  const sync = useSyncStatus();
  const canUpload = sync.connected && !sync.needsSignIn;
  const [url, setUrl] = useState('');
  const [caption, setCaption] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!url.trim()) return;
    try {
      await addScreenshot(db, owner, url, caption);
      setUrl('');
      setCaption('');
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function upload(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith('image/')) return setError('Only images can be uploaded.');
    if (file.size > MAX_UPLOAD_BYTES) return setError('That image is larger than 20 MB.');
    setUploading(true);
    setError(null);
    try {
      const ext = EXTENSIONS[file.type] ?? file.name.split('.').pop() ?? 'png';
      const name = `${fileNameHint}${caption.trim() ? ` - ${caption.trim()}` : ''}.${ext}`.replace(/[/\\]/g, '-');
      const link = await uploadScreenshot(file, name);
      await addScreenshot(db, owner, link, caption);
      setCaption('');
    } catch (err) {
      setError(`Upload failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setUploading(false);
    }
  }

  /** Ctrl/Cmd+V with an image on the clipboard (e.g. after a screen capture). */
  function onPaste(e: React.ClipboardEvent) {
    const image = [...e.clipboardData.files].find((f) => f.type.startsWith('image/'));
    if (!image) return; // normal text paste
    e.preventDefault();
    if (canUpload) void upload(image);
    else setError('Connect Google Drive (Settings) to upload images.');
  }

  return (
    <div
      className={`stack-tight shot-editor ${dragOver ? 'dragover' : ''}`}
      onPaste={onPaste}
      onDragOver={(e) => {
        if (!canUpload || !e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        if (!canUpload) return;
        e.preventDefault();
        setDragOver(false);
        void upload(e.dataTransfer.files[0]);
      }}
    >
      {shots && shots.length === 0 && <p className="muted small">No screenshots yet.</p>}
      {shots && shots.length > 0 && (
        <div className="shot-grid">
          {shots.map((s) => (
            <ShotCard key={s.id} shot={s} />
          ))}
        </div>
      )}
      <form className="row shot-add" onSubmit={(e) => void add(e)}>
        <input
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="Paste a TradingView or Google Drive link"
          aria-label="Screenshot link"
        />
        <input type="text" value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="Caption (optional)" aria-label="Caption" />
        <button type="submit" disabled={!url.trim()}>
          Add
        </button>
        {canUpload && (
          <label className={`button ${uploading ? 'disabled' : ''}`}>
            {uploading ? 'Uploading…' : 'Upload image…'}
            <input
              type="file"
              accept="image/*"
              hidden
              disabled={uploading}
              onChange={(e) => {
                void upload(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>
        )}
      </form>
      <p className="muted small">
        {canUpload
          ? 'Upload, drop or paste (Ctrl/Cmd+V) an image to save it to your Google Drive folder "Trade Journal Screenshots".'
          : sync.connected
            ? 'Reconnect Google Drive in Settings to upload images.'
            : 'Connect Google Drive in Settings to upload images.'}
      </p>
      {error && <p className="loss small">{error}</p>}
    </div>
  );
}

function ShotCard({ shot }: { shot: Screenshot }) {
  const link = describeScreenshotUrl(shot.url);
  const sync = useSyncStatus();
  const signedIn = sync.connected && !sync.needsSignIn;
  // Private Drive images are loaded with the sign-in; otherwise use the public preview URL.
  const [src, setSrc] = useState<string | null>(link.driveFileId ? null : link.imageUrl);
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    if (!link.driveFileId) return;
    let cancelled = false;
    setBroken(false);
    if (!signedIn) setSrc(link.imageUrl);
    else void drivePreview(link.driveFileId).then((url) => !cancelled && setSrc(url ?? link.imageUrl));
    return () => {
      cancelled = true;
    };
  }, [link.driveFileId, link.imageUrl, signedIn]);

  return (
    <figure className="shot">
      <a href={link.url} target="_blank" rel="noopener noreferrer" className="shot-preview" title="Open in a new tab">
        {src && !broken ? (
          <img src={src} alt={shot.caption || 'Screenshot'} loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
        ) : link.driveFileId && !src && !broken ? (
          <span className="muted small">Loading…</span>
        ) : (
          <span className="muted small">
            {broken && link.kind === 'google-drive'
              ? signedIn
                ? 'No preview: this file is private and wasn\'t uploaded by this app. Share it as "Anyone with the link" for a preview.'
                : 'No preview. Connect Google Drive in Settings, or share the file as "Anyone with the link".'
              : broken
                ? 'Preview failed to load.'
                : 'No preview for this link.'}
            <br />
            Open link ↗
          </span>
        )}
      </a>
      <figcaption className="stack-tight">
        <InlineRename value={shot.caption} onSave={(c) => updateScreenshotCaption(db, shot.id, c)} />
        <span className="row small muted spread">
          <span>{KIND_LABEL[link.kind]}</span>
          <button
            type="button"
            className="link"
            onClick={() => {
              const driveNote = link.kind === 'google-drive' ? ' The file itself stays in your Google Drive.' : '';
              if (confirm(`Remove this screenshot from the journal?${driveNote}`)) void deleteScreenshot(db, shot.id);
            }}
          >
            Remove
          </button>
        </span>
      </figcaption>
    </figure>
  );
}
