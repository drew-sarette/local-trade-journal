/**
 * Screenshots on a trade or a day. Only links are stored. Two ways to add one:
 * - paste a link (TradingView snapshot, Google Drive file, or any web link);
 * - when Google Drive is connected: upload an image (choose a file, drop it here, or
 *   paste it with Ctrl/Cmd+V). It goes to the "Trade Journal Screenshots" Drive folder,
 *   stays private, and its Drive link is stored.
 * Recognised links show a preview; clicking it opens the original in a new tab.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState, type ReactNode } from 'react';
import { db } from '../../db/schema';
import { addScreenshot, deleteScreenshot, screenshotsFor, updateScreenshotCaption, type ScreenshotOwner } from '../../db/screenshots';
import { describeScreenshotUrl, type ScreenshotKind } from '../../domain/screenshots';
import { formatInZone } from '../../domain/time';
import type { Screenshot, Trade } from '../../domain/types';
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

/** The start of a trade's screenshot file names, e.g. "2026-12-16 09.31 MNQZ6 long". */
export function tradeFileNameHint(trade: Pick<Trade, 'tradingDate' | 'entryTime' | 'symbol' | 'direction'>, timeZone: string): string {
  return `${trade.tradingDate} ${formatInZone(trade.entryTime, timeZone, 'HH.mm')} ${trade.symbol} ${trade.direction}`;
}

/** File name for an uploaded image: "<hint> - <caption>.<ext>". */
export function screenshotFileName(hint: string, caption: string, file: File): string {
  const ext = EXTENSIONS[file.type] ?? file.name.split('.').pop() ?? 'png';
  return `${hint}${caption.trim() ? ` - ${caption.trim()}` : ''}.${ext}`.replace(/[/\\]/g, '-');
}

interface InputProps {
  /** A pasted link and its caption. Throws (with a readable message) to refuse it. */
  onLink: (url: string, caption: string) => Promise<void> | void;
  /** An image chosen, dropped or pasted (already checked to be an image under 20 MB). */
  onImage: (file: File, caption: string) => Promise<void>;
  /** Shown while onImage runs, e.g. "Uploading…". */
  busyLabel: string;
  /** The screenshots so far, shown above the inputs. */
  children: React.ReactNode;
}

/**
 * The inputs for adding screenshots: a link + caption, and (with Google Drive connected)
 * an image to choose, drop or paste. No <form> of its own, so it can sit inside another
 * form (the Log a trade page): Enter in the link box adds the link.
 */
export function ScreenshotInput({ onLink, onImage, busyLabel, children }: InputProps) {
  const sync = useSyncStatus();
  const canUpload = sync.connected && !sync.needsSignIn;
  const [url, setUrl] = useState('');
  const [caption, setCaption] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  async function addLink() {
    if (!url.trim()) return;
    try {
      await onLink(url, caption);
      setUrl('');
      setCaption('');
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function addImage(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith('image/')) return setError('Only images can be uploaded.');
    if (file.size > MAX_UPLOAD_BYTES) return setError('That image is larger than 20 MB.');
    setBusy(true);
    setError(null);
    try {
      await onImage(file, caption);
      setCaption('');
    } catch (err) {
      setError(`Upload failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  }

  /** Ctrl/Cmd+V with an image on the clipboard (e.g. after a screen capture). */
  function onPaste(e: React.ClipboardEvent) {
    const image = [...e.clipboardData.files].find((f) => f.type.startsWith('image/'));
    if (!image) return; // normal text paste
    e.preventDefault();
    if (canUpload) void addImage(image);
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
        void addImage(e.dataTransfer.files[0]);
      }}
    >
      {children}
      <div className="row shot-add">
        <input
          type="text"
          inputMode="url"
          className="shot-url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault(); // don't submit a surrounding form
            void addLink();
          }}
          placeholder="Paste a TradingView or Google Drive link"
          aria-label="Screenshot link"
        />
        <input
          type="text"
          className="shot-caption"
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            void addLink();
          }}
          placeholder="Caption (optional)"
          aria-label="Caption"
        />
        <button type="button" disabled={!url.trim()} onClick={() => void addLink()}>
          Add
        </button>
        {canUpload && (
          <label className={`button ${busy ? 'disabled' : ''}`}>
            {busy ? busyLabel : 'Upload image…'}
            <input
              type="file"
              accept="image/*"
              hidden
              disabled={busy}
              onChange={(e) => {
                void addImage(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>
        )}
      </div>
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

/** The screenshots of a saved trade or day: each one is saved as soon as it's added. */
export default function ScreenshotsEditor({ owner, fileNameHint }: Props) {
  const key = 'tradeId' in owner ? `t:${owner.tradeId}` : `d:${owner.date}`;
  const shots = useLiveQuery(() => screenshotsFor(db, owner), [key]);
  return (
    <ScreenshotInput
      onLink={async (url, caption) => void (await addScreenshot(db, owner, url, caption))}
      onImage={async (file, caption) => {
        const link = await uploadScreenshot(file, screenshotFileName(fileNameHint, caption, file));
        await addScreenshot(db, owner, link, caption);
      }}
      busyLabel="Uploading…"
    >
      {shots && shots.length === 0 && <p className="muted small">No screenshots yet.</p>}
      {shots && shots.length > 0 && (
        <div className="shot-grid">
          {shots.map((s) => (
            <ShotCard key={s.id} shot={s} />
          ))}
        </div>
      )}
    </ScreenshotInput>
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
    <ShotFrame
      href={link.url}
      caption={<InlineRename value={shot.caption} onSave={(c) => updateScreenshotCaption(db, shot.id, c)} />}
      kind={KIND_LABEL[link.kind]}
      onRemove={() => {
        const driveNote = link.kind === 'google-drive' ? ' The file itself stays in your Google Drive.' : '';
        if (confirm(`Remove this screenshot from the journal?${driveNote}`)) void deleteScreenshot(db, shot.id);
      }}
    >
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
    </ShotFrame>
  );
}

interface FrameProps {
  /** The preview: an image or a short message. */
  children: ReactNode;
  /** Where clicking the preview goes (a new tab); none for a screenshot not saved yet. */
  href?: string;
  caption: ReactNode;
  /** What it is, e.g. "TradingView". */
  kind: string;
  onRemove: () => void;
}

/** One screenshot card: preview, caption, kind and Remove (saved ones and ones waiting to be saved). */
export function ShotFrame({ children, href, caption, kind, onRemove }: FrameProps) {
  return (
    <figure className="shot">
      {href ? (
        <a href={href} target="_blank" rel="noopener noreferrer" className="shot-preview" title="Open in a new tab">
          {children}
        </a>
      ) : (
        <span className="shot-preview">{children}</span>
      )}
      <figcaption className="stack-tight">
        {caption}
        <span className="row small muted spread">
          <span>{kind}</span>
          <button type="button" className="link" onClick={onRemove}>
            Remove
          </button>
        </span>
      </figcaption>
    </figure>
  );
}
