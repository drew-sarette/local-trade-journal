/**
 * Screenshot links on a trade or a day: paste a link (TradingView snapshot, Google Drive
 * file, or any web link), optionally with a caption. Recognised links show a preview;
 * clicking it opens the original in a new tab. Only the link is stored.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db } from '../../db/schema';
import { addScreenshot, deleteScreenshot, screenshotsFor, updateScreenshotCaption, type ScreenshotOwner } from '../../db/screenshots';
import { describeScreenshotUrl, type ScreenshotKind } from '../../domain/screenshots';
import type { Screenshot } from '../../domain/types';
import { InlineRename } from './ListManagers';

const KIND_LABEL: Record<ScreenshotKind, string> = {
  tradingview: 'TradingView',
  'google-drive': 'Google Drive',
  image: 'Image',
  link: 'Link',
};

export default function ScreenshotsEditor({ owner }: { owner: ScreenshotOwner }) {
  const key = 'tradeId' in owner ? `t:${owner.tradeId}` : `d:${owner.date}`;
  const shots = useLiveQuery(() => screenshotsFor(db, owner), [key]);
  const [url, setUrl] = useState('');
  const [caption, setCaption] = useState('');
  const [error, setError] = useState<string | null>(null);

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

  return (
    <div className="stack-tight">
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
      </form>
      {error && <p className="loss small">{error}</p>}
    </div>
  );
}

function ShotCard({ shot }: { shot: Screenshot }) {
  const link = describeScreenshotUrl(shot.url);
  const [broken, setBroken] = useState(false);

  return (
    <figure className="shot">
      <a href={link.url} target="_blank" rel="noopener noreferrer" className="shot-preview" title="Open in a new tab">
        {link.imageUrl && !broken ? (
          <img src={link.imageUrl} alt={shot.caption || 'Screenshot'} loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
        ) : (
          <span className="muted small">
            {broken && link.kind === 'google-drive'
              ? 'No preview. In Google Drive, share the file as "Anyone with the link".'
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
              if (confirm('Remove this screenshot link?')) void deleteScreenshot(db, shot.id);
            }}
          >
            Remove
          </button>
        </span>
      </figcaption>
    </figure>
  );
}
