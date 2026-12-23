/**
 * Log a trade by hand (no import). Required: account, contract, direction, size, entry and
 * exit. Optional: the review fields of the trade's page (playbook and its checklist, grade,
 * stop, MAE/MFE, tags, levels, notes, screenshots, Reviewed). Saved as fills plus a journal entry,
 * so the trade is built, priced and journaled like an imported one (see db/manualTrade.ts).
 * Screenshots are held here until then: links are attached and images uploaded to Google
 * Drive only when the trade is saved, so an abandoned form leaves nothing in Drive.
 * After saving, the trade's page opens.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import Breadcrumbs from '../components/Breadcrumbs';
import ReviewedBox from '../components/ReviewedBox';
import { ScreenshotInput, ShotFrame, screenshotFileName, tradeFileNameHint } from '../components/ScreenshotsEditor';
import Segmented from '../components/Segmented';
import TradeReviewFields from '../components/TradeReviewFields';
import { addScreenshot } from '../../db/screenshots';
import { EMPTY_REVIEW, logManualTrade, type ManualReview } from '../../db/manualTrade';
import { db } from '../../db/schema';
import { symbolToRoot } from '../../domain/contracts';
import { describeScreenshotUrl, parseScreenshotUrl } from '../../domain/screenshots';
import type { Direction } from '../../domain/types';
import { formatMoney, formatPoints, pnlClass } from '../format';
import { useJournalData, useSettings } from '../hooks';
import { uploadScreenshot } from '../../sync/syncManager';

/** "" → null, otherwise the number (NaN if it isn't one). */
const num = (text: string) => (text.trim() === '' ? null : Number(text));

/** A screenshot waiting for the trade to be saved: a link, or an image to upload. */
interface PendingShot {
  key: number;
  caption: string;
  url: string | null;
  file: File | null;
}

export default function LogTradePage() {
  const data = useJournalData();
  const settings = useSettings();
  const navigate = useNavigate();

  // Suggestions, and the account and contract of the latest trade as defaults.
  const recent = useMemo(() => {
    // Every account's trades for the suggestions; the account chosen in the top bar first.
    const rows = [...(data?.allRows ?? [])].sort((a, b) => b.trade.entryTime.localeCompare(a.trade.entryTime));
    const chosen = data?.accountFilter.length === 1 ? data.accountFilter[0] : null;
    return {
      account: chosen ?? rows[0]?.trade.account ?? settings.lastImportAccount,
      symbol: rows[0]?.trade.symbol ?? '',
      accounts: [...new Set(rows.map((r) => r.trade.account).filter(Boolean))],
      symbols: [...new Set(rows.map((r) => r.trade.symbol))],
    };
  }, [data, settings.lastImportAccount]);

  const [account, setAccount] = useState<string | null>(null);
  const [symbol, setSymbol] = useState<string | null>(null);
  const [direction, setDirection] = useState<Direction>('long');
  const [qty, setQty] = useState('1');
  const [entryTime, setEntryTime] = useState('');
  const [entryPrice, setEntryPrice] = useState('');
  const [exitTime, setExitTime] = useState('');
  const [exitPrice, setExitPrice] = useState('');
  const [commission, setCommission] = useState('');
  // The review fields. Also kept in a ref, which save() reads: a stop typed and then saved
  // with Enter reaches the ref at once, before React shows it.
  const [review, setReview] = useState<ManualReview>(EMPTY_REVIEW);
  const reviewRef = useRef(review);
  const [shots, setShots] = useState<PendingShot[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Set when the trade was saved but a screenshot wasn't: the form is then done.
  const [savedId, setSavedId] = useState<string | null>(null);

  if (!data) return <p className="muted">Loading…</p>;
  const accountValue = account ?? recent.account;
  const symbolValue = symbol ?? recent.symbol;
  const root = symbolValue.trim() ? symbolToRoot(symbolValue.trim().toUpperCase()) : '';
  const spec = data.specs.find((s) => s.root === root);

  // A live P&L preview once both prices are in.
  const q = Number(qty);
  const entry = num(entryPrice);
  const exit = num(exitPrice);
  const set = (patch: Partial<ManualReview>) => {
    reviewRef.current = { ...reviewRef.current, ...patch };
    setReview(reviewRef.current);
  };
  const points = entry && exit ? (direction === 'long' ? exit - entry : entry - exit) : null;
  const gross = points !== null && spec && q > 0 ? points * spec.pointValue * q : null;
  const fees = num(commission) ?? (q > 0 ? settings.defaultFeePerContract * q * 2 : 0);
  // What the stop and MAE/MFE are measured against, once it's known.
  const position =
    entry !== null && spec && Number.isInteger(q) && q > 0
      ? { avgEntry: entry, direction, totalQty: q, pnlNet: gross !== null ? gross - fees : null, pointValue: spec.pointValue }
      : null;

  async function save() {
    setError(null);
    setBusy(true);
    try {
      const id = await logManualTrade(
        db,
        {
          account: accountValue,
          symbol: symbolValue,
          direction,
          qty: q,
          entryLocal: entryTime,
          entryPrice: entry ?? NaN,
          exitLocal: exitTime,
          exitPrice: exit ?? NaN,
          commission: num(commission),
        },
        reviewRef.current,
      );
      const failed = await saveShots(id);
      if (failed.length === 0) return navigate(`/trades/${id}`);
      setSavedId(id);
      setShots(shots.filter((s) => failed.includes(s)));
      setError(
        `The trade was saved, but ${failed.length === 1 ? 'a screenshot' : `${failed.length} screenshots`} couldn't be uploaded. ` +
          'Add them on the trade\'s page.',
      );
      setBusy(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  /** Attach the pending screenshots to the saved trade; returns the ones that failed. */
  async function saveShots(tradeId: string): Promise<PendingShot[]> {
    const trade = await db.trades.get(tradeId);
    const hint = trade ? tradeFileNameHint(trade, settings.displayTimeZone) : 'Trade';
    const failed: PendingShot[] = [];
    for (const shot of shots) {
      try {
        const url = shot.file ? await uploadScreenshot(shot.file, screenshotFileName(hint, shot.caption, shot.file)) : shot.url!;
        await addScreenshot(db, { tradeId }, url, shot.caption);
      } catch {
        failed.push(shot);
      }
    }
    return failed;
  }

  const addShot = (shot: Omit<PendingShot, 'key'>) => setShots((list) => [...list, { ...shot, key: Date.now() + Math.random() }]);

  return (
    <div className="stack log-trade">
      <Breadcrumbs />
      <h1>Log a trade</h1>
      <p className="muted">
        For a trade you can't import. It's saved like an imported trade: P&amp;L, stats and the journal work the same, and you can delete it
        from its page.
      </p>

      <form
        className="card stack"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <h2>Trade</h2>
        <p className="muted small">All required, except the commission. Times are in your display timezone ({settings.displayTimeZone}).</p>
        <div className="field-grid risk-grid">
          <label>
            Contract
            <input type="text" list="log-symbols" value={symbolValue} onChange={(e) => setSymbol(e.target.value)} placeholder="e.g. MNQZ6" required />
            <span className={spec || !root ? 'field-hint' : 'field-warning'}>
              {!root
                ? 'The contract as your broker shows it (MNQZ6), or just the product (MNQ).'
                : spec
                  ? `${root} · ${formatMoney(spec.pointValue)} per point per contract`
                  : `Unknown product "${root}": add it in Settings → Contracts first.`}
            </span>
          </label>
          <label>
            Account
            <input type="text" list="log-accounts" value={accountValue} onChange={(e) => setAccount(e.target.value)} placeholder="e.g. Sim101" required />
          </label>

          <div className="stack-tight">
            <span className="field-label">Direction</span>
            <Segmented
              options={[
                { value: 'long', label: 'Long' },
                { value: 'short', label: 'Short' },
              ]}
              value={direction}
              onChange={setDirection}
            />
          </div>
          <label>
            Contracts
            <input type="number" min={1} step={1} value={qty} onChange={(e) => setQty(e.target.value)} required />
          </label>

          <label>
            Entry date and time
            <input type="datetime-local" step={1} value={entryTime} onChange={(e) => setEntryTime(e.target.value)} required />
          </label>
          <label>
            Entry price
            <input type="number" step="any" value={entryPrice} onChange={(e) => setEntryPrice(e.target.value)} placeholder="average fill price" required />
          </label>

          <label>
            Exit date and time
            <input type="datetime-local" step={1} value={exitTime} onChange={(e) => setExitTime(e.target.value)} required />
          </label>
          <label>
            Exit price
            <input type="number" step="any" value={exitPrice} onChange={(e) => setExitPrice(e.target.value)} placeholder="average fill price" required />
          </label>

          <label>
            Commission ($)
            <input type="number" min={0} step="any" value={commission} onChange={(e) => setCommission(e.target.value)} placeholder={`default ${formatMoney(fees)}`} />
            <span className="field-hint">The total for the round trip, all contracts. Blank uses the default fee from Settings.</span>
          </label>
        </div>

        {points !== null && (
          <p>
            P&amp;L <strong className={pnlClass(points)}>{formatPoints(points)}</strong>
            {gross !== null && (
              <>
                {' '}
                = {formatMoney(gross)} before fees, <strong className={pnlClass(gross - fees)}>{formatMoney(gross - fees)}</strong> net
              </>
            )}
          </p>
        )}

        <h2>Review (optional)</h2>
        <p className="muted small">The same as on the trade's page; anything left out can be added there later.</p>
        <TradeReviewFields
          values={review}
          position={position}
          playbooks={[...data.playbookById.values()]}
          grades={[...data.gradeById.values()]}
          onChange={set}
          onPlaybook={(playbookId) => set({ playbookId, checklist: [] })}
          onTick={(item, checked) => set({ checklist: [...reviewRef.current.checklist.filter((c) => c.id !== item.id), ...(checked ? [item] : [])] })}
          notesStatus={false}
        />
        <div className="stack-tight">
          <span className="field-label">Screenshots</span>
          <ScreenshotInput
            // Checked now (a readable error for a non-link), saved with the trade.
            onLink={(url, caption) => addShot({ url: parseScreenshotUrl(url).url, file: null, caption: caption.trim() })}
            onImage={async (file, caption) => addShot({ url: null, file, caption: caption.trim() })}
            busyLabel="Adding…"
          >
            {shots.length > 0 && (
              <div className="shot-grid">
                {shots.map((shot) => (
                  <PendingShotCard key={shot.key} shot={shot} onRemove={() => setShots((list) => list.filter((s) => s !== shot))} />
                ))}
              </div>
            )}
          </ScreenshotInput>
        </div>
        <ReviewedBox reviewed={review.reviewed} onChange={(reviewed) => set({ reviewed })} />

        {error && <div className="card error">{error}</div>}
        <div className="row">
          {savedId ? (
            <Link to={`/trades/${savedId}`} className="button">
              Open the trade
            </Link>
          ) : (
            <button type="submit" disabled={busy}>
              {busy ? (shots.some((s) => s.file) ? 'Saving and uploading…' : 'Saving…') : 'Log trade'}
            </button>
          )}
        </div>
      </form>

      <datalist id="log-symbols">
        {[...recent.symbols, ...data.specs.map((s) => s.root).filter((r) => !recent.symbols.includes(r))].map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
      <datalist id="log-accounts">
        {recent.accounts.map((a) => (
          <option key={a} value={a} />
        ))}
      </datalist>
    </div>
  );
}

/** A screenshot not saved yet: its preview, caption and a Remove button. */
function PendingShotCard({ shot, onRemove }: { shot: PendingShot; onRemove: () => void }) {
  // An image's preview comes from the file itself; a link's from the link (if it has one).
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!shot.file) return;
    const url = URL.createObjectURL(shot.file);
    setFileUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [shot.file]);
  const src = shot.file ? fileUrl : shot.url ? describeScreenshotUrl(shot.url).imageUrl : null;
  const [broken, setBroken] = useState(false);

  return (
    <ShotFrame
      caption={<span className="small">{shot.caption || <span className="muted">No caption</span>}</span>}
      kind={shot.file ? 'Image (uploaded on save)' : 'Link'}
      onRemove={onRemove}
    >
      {src && !broken ? (
        <img src={src} alt={shot.caption || 'Screenshot'} referrerPolicy="no-referrer" onError={() => setBroken(true)} />
      ) : (
        <span className="muted small">{shot.url ? 'Preview after saving.' : 'No preview.'}</span>
      )}
    </ShotFrame>
  );
}
