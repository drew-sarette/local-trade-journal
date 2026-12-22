import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import Breadcrumbs, { lastListUrl } from '../components/Breadcrumbs';
import { deleteTrades, linkedTrades } from '../../db/deletion';
import { EMPTY_JOURNAL, setManualExcursion, setTradeChecklistItem, setTradeLevels, setTradePlaybook, updateJournal } from '../../db/journal';
import { setTradeReviewed } from '../../db/review';
import { db } from '../../db/schema';
import { tradeFillRows } from '../../domain/tradeFills';
import { barSizeLabel } from '../../domain/excursion';
import { judgeProcess } from '../../domain/process';
import { excursionDollars, levelNameIndex, rMultiple, tradeLevelNameIds } from '../../domain/tradeRows';
import type { ChecklistItem, DayLevel, Fill, Setup, Trade, TradeJournal } from '../../domain/types';
import { formatDuration, formatInZone } from '../../domain/time';
import { createNamed } from '../../db/lists';
import { Checklist } from '../components/Checklist';
import { AutoSaveTextarea, NumberField } from '../components/fields';
import GradePicker from '../components/GradePicker';
import QuickAddSelect from '../components/QuickAddSelect';
import ScreenshotsEditor from '../components/ScreenshotsEditor';
import LevelPicker from '../components/LevelPicker';
import TagInput from '../components/TagInput';
import { formatAmount, formatDate, formatMoney, formatPoints, formatPrice, formatR, pnlClass } from '../format';
import { useSettings, useUnit } from '../hooks';

export default function TradeDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const settings = useSettings();
  const [unit] = useUnit();
  const tz = settings.displayTimeZone;

  // Load the trade, its journal entry, its fills and its contract spec together.
  const data = useLiveQuery(async () => {
    const trade = await db.trades.get(id);
    if (!trade) return null;
    const [journal, fills, spec, setups, grades] = await Promise.all([
      db.tradeJournals.get(id),
      db.fills.bulkGet(trade.allocations.map((a) => a.fillId)),
      db.contractSpecs.where('root').equals(trade.root).first(),
      db.setups.toArray(),
      db.grades.orderBy('sortOrder').toArray(),
    ]);
    const fillsById = new Map(fills.filter((f): f is Fill => !!f).map((f) => [f.id, f]));
    // Older entries link to day levels instead of naming their levels: look those up.
    const legacyLevels = journal && !journal.levelNameIds && journal.levelIds.length ? await db.dayLevels.bulkGet(journal.levelIds) : [];
    const live = journal && !journal.deleted ? journal : null;
    return {
      trade,
      journal: live,
      levelNameIds: tradeLevelNameIds(live, levelNameIndex(legacyLevels.filter((l): l is DayLevel => !!l))),
      fillsById,
      pointValue: spec?.pointValue ?? 1,
      setups: setups.filter((x) => !x.deleted).sort((a, b) => a.name.localeCompare(b.name)),
      grades: grades.filter((g) => !g.deleted),
    };
  }, [id]);

  // Breadcrumbs back to the trades list as it was left (filters, sort).
  const crumbs = (here: string) => <Breadcrumbs items={[{ label: 'Trades', to: lastListUrl('/trades') }, { label: here }]} />;
  if (data === undefined) return <p className="muted">Loading…</p>;
  if (data === null) {
    return (
      <div className="stack">
        {crumbs('Trade not found')}
        <p>Trade not found.</p>
      </div>
    );
  }

  const { trade, pointValue, levelNameIds } = data;
  const journal = data.journal ?? { ...EMPTY_JOURNAL };
  const r = rMultiple(trade, journal.stopPrice, pointValue);
  // A plausible stop for the placeholder: 10 points on the losing side of the entry.
  const exampleStop = trade.avgEntry + (trade.direction === 'long' ? -10 : 10);
  const fills = tradeFillRows(trade, data.fillsById);
  const dateTime = (iso: string | null) => (iso ? formatInZone(iso, tz, 'MM/dd/yyyy HH:mm:ss') : '—');
  const save = (patch: Parameters<typeof updateJournal>[2]) => updateJournal(db, trade.id, patch);
  const playbook = data.setups.find((x) => x.id === journal.setupId) ?? null;

  return (
    <div className="stack">
      {crumbs(`${trade.symbol} ${trade.direction === 'long' ? 'Long' : 'Short'}${trade.entryTime ? ` · ${formatInZone(trade.entryTime, tz, 'MM/dd HH:mm')}` : ''}`)}

      <div className="row spread">
        <h1>
          {trade.symbol} <span className={`dir-${trade.direction}`}>{trade.direction === 'long' ? 'Long' : 'Short'}</span>{' '}
          <span className="muted">
            · <Link className="quiet-link" to={`/days/${trade.tradingDate}`} title="Open this day">{formatDate(trade.tradingDate)}</Link>
          </span>
          {trade.status === 'open' && <span className="badge">Open</span>}
        </h1>
        {/* Headline in the chosen unit; the Trade card below shows both. */}
        <div className={`headline-pnl ${pnlClass(unit === 'points' ? trade.pnlPoints : trade.pnlNet)}`}>
          {formatAmount(unit === 'points' ? trade.pnlPoints : trade.pnlNet, unit)}
        </div>
      </div>

      {trade.deleted && (
        <div className="card error">
          This trade no longer exists: it was deleted, or a later import regrouped its fills.
        </div>
      )}

      <div className="detail-grid">
        <section className="card">
          <h2>Trade</h2>
          <dl className="facts">
            <Fact label="Account">{trade.account || <span className="muted">(none)</span>}</Fact>
            <Fact label="Instrument">
              {trade.symbol} <span className="muted">(${pointValue}/point)</span>
            </Fact>
            <Fact label="Entry time">{dateTime(trade.entryTime)}</Fact>
            <Fact label="Exit time">{dateTime(trade.exitTime)}</Fact>
            <Fact label="Duration">{formatDuration(trade.durationSec) || '—'}</Fact>
            <Fact label="Avg entry">{formatPrice(trade.avgEntry)}</Fact>
            <Fact label="Avg exit">{formatPrice(trade.avgExit) || '—'}</Fact>
            <Fact label="Contracts">{trade.totalQty}</Fact>
            <Fact label="Max position">{trade.maxPosition}</Fact>
            <Fact label="Fills">{trade.fillCount}</Fact>
            <Fact label="P&L (points)">
              <span className={pnlClass(trade.pnlPoints)}>{formatPrice(trade.pnlPoints) || '—'}</span>
            </Fact>
            <Fact label="Gross P&L">
              <span className={pnlClass(trade.pnlGross)}>{formatMoney(trade.pnlGross) || '—'}</span>
            </Fact>
            <Fact label="Fees">
              {formatMoney(trade.fees)}
              {trade.feesEstimated && <span className="muted"> (includes default fee)</span>}
            </Fact>
            <Fact label="Net P&L">
              <strong className={pnlClass(trade.pnlNet)}>{formatMoney(trade.pnlNet) || '—'}</strong>
            </Fact>
          </dl>
        </section>

        <section className="card stack">
          <div className="row spread">
            <h2>Journal</h2>
            <ReviewedBox reviewed={!!journal.reviewedAt} onChange={(v) => void setTradeReviewed(db, trade.id, v)} />
          </div>

          <div className="field-grid">
            <label>
              Playbook
              <QuickAddSelect
                // Archived playbooks are hidden, except the one this trade already uses.
                options={data.setups
                  .filter((x) => !x.archived || x.id === journal.setupId)
                  .map((x) => ({ value: x.id, label: x.archived ? `${x.name} (archived)` : x.name }))}
                value={journal.setupId}
                onChange={(setupId) => {
                  // The ticks belong to the old playbook's checklist, so they go with it.
                  const ticked = journal.checklist?.length ?? 0;
                  if (ticked > 0 && !confirm(`Change the playbook? The ${ticked} ticked checklist item(s) of the current one will be cleared.`)) return;
                  void setTradePlaybook(db, trade.id, setupId);
                }}
                onCreate={(name) => createNamed(db, 'setups', name)}
                newLabel="+ New playbook…"
              />
            </label>
            <div>
              <div className="field-label">Grade</div>
              <GradePicker grades={data.grades} value={journal.gradeId} onChange={(gradeId) => save({ gradeId })} />
            </div>
          </div>

          {playbook && (
            <PlaybookPanel playbook={playbook} ticked={journal.checklist ?? []} onToggle={(item, checked) => void setTradeChecklistItem(db, trade.id, item, checked)} />
          )}
          <ProcessVerdict journal={data.journal} playbook={playbook} />

          <div className="field-grid risk-grid">
            <label>
              Initial stop (price)
              <NumberField value={journal.stopPrice} onSave={(v) => save({ stopPrice: v })} placeholder={`price, e.g. ${formatPrice(exampleStop)}`} />
              <span className="field-hint">The price your stop was at when you entered, not a distance in points.</span>
            </label>
            <div>
              <div className="field-label">Risk and P&amp;L in R</div>
              <RiskReadout trade={trade} stopPrice={journal.stopPrice} pointValue={pointValue} r={r} />
            </div>

            <label>
              MAE (points)
              <NumberField
                value={journal.maePoints}
                min={0}
                onSave={(v) => setManualExcursion(db, trade.id, { maePoints: v })}
                placeholder="points, e.g. 4.5"
              />
              <span className="field-hint">Most the trade went against you: points per contract from your average entry, not a price.</span>
            </label>
            <div>
              <div className="field-label">MAE ($)</div>
              <div>{formatMoney(excursionDollars(journal.maePoints, trade, pointValue)) || '—'}</div>
            </div>

            <label>
              MFE (points)
              <NumberField
                value={journal.mfePoints}
                min={0}
                onSave={(v) => setManualExcursion(db, trade.id, { mfePoints: v })}
                placeholder="points, e.g. 12"
              />
              <span className="field-hint">Most the trade went in your favor: points per contract from your average entry, not a price.</span>
            </label>
            <div>
              <div className="field-label">MFE ($)</div>
              <div>{formatMoney(excursionDollars(journal.mfePoints, trade, pointValue)) || '—'}</div>
            </div>
          </div>
          <label className="stack-tight">
            Tags
            <TagInput value={journal.tagIds} onChange={(tagIds) => save({ tagIds })} />
          </label>
          <div className="stack-tight">
            <span className="field-label">Levels the trade was taken at</span>
            <LevelPicker value={levelNameIds} onChange={(ids) => void setTradeLevels(db, trade.id, ids)} />
          </div>

          <p className="muted small">
            MAE and MFE are in points per contract from the average entry price; the $ column is for the whole position
            {journal.excursionSource && (
              <> · source: {journal.excursionSource === 'bars' ? `computed (${barSizeLabel(journal.excursionBarSeconds ?? 60)} bars)` : 'manual'}</>
            )}
            .
            {journal.excursionSource === 'bars' &&
              ' Bars approximate the true extremes (the entry and exit bars include prices from before entry and after exit). Typing a value makes it manual.'}
          </p>

          <label className="stack-tight">
            Notes
            <AutoSaveTextarea value={journal.notes} onSave={(notes) => save({ notes })} placeholder="What happened? What did you see?" />
          </label>
        </section>
      </div>

      <section className="card">
        <h2>Screenshots</h2>
        <ScreenshotsEditor
          owner={{ tradeId: trade.id }}
          fileNameHint={`${trade.tradingDate} ${formatInZone(trade.entryTime, tz, 'HH.mm')} ${trade.symbol} ${trade.direction}`}
        />
      </section>

      <section>
        <h2>Fills</h2>
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Side</th>
                <th>Role</th>
                <th className="num">Qty</th>
                <th className="num">Price</th>
                <th className="num">Position after</th>
                <th className="num">Commission</th>
                <th>Fill ID</th>
                <th>Order ID</th>
              </tr>
            </thead>
            <tbody>
              {fills.map(({ fill, qty, role, positionAfter }) => (
                <tr key={`${fill.id}-${role}`}>
                  <td>{formatInZone(fill.time, tz, 'MM/dd HH:mm:ss.SSS')}</td>
                  <td className={fill.side === 'buy' ? 'dir-long' : 'dir-short'}>{fill.side === 'buy' ? 'Buy' : 'Sell'}</td>
                  <td>{role === 'entry' ? 'Entry' : 'Exit'}</td>
                  <td className="num">
                    {qty}
                    {qty !== fill.qty && <span className="muted"> of {fill.qty}</span>}
                  </td>
                  <td className="num">{formatPrice(fill.price)}</td>
                  <td className="num">{positionAfter}</td>
                  <td className="num">
                    {fill.commission === null ? <span className="muted">default</span> : formatMoney(fill.commission)}
                  </td>
                  <td className="muted">{fill.externalId}</td>
                  <td className="muted">{fill.orderId}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {fills.some((f) => f.qty !== f.fill.qty) && (
          <p className="muted small">
            "x of y": this fill reversed the position, so only part of it belongs to this trade (its commission is split the same
            way).
          </p>
        )}
      </section>

      <div className="row spread">
        <p className="muted small">
          <Link to={`/days/${trade.tradingDate}`}>Day view: {formatDate(trade.tradingDate)}</Link>
        </p>
        {!trade.deleted && <DeleteTrade trade={trade} onDeleted={() => navigate(`/days/${trade.tradingDate}`, { replace: true })} />}
      </div>
    </div>
  );
}

/** "Delete trade…", then a confirmation that lists any trades deleted along with it. */
function DeleteTrade({ trade, onDeleted }: { trade: Trade; onDeleted: () => void }) {
  const [linked, setLinked] = useState<Trade[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const tz = useSettings().displayTimeZone;

  async function doDelete() {
    setBusy(true);
    try {
      await deleteTrades(db, [trade.id]);
      onDeleted();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  if (!linked) {
    return (
      <button type="button" className="danger" onClick={() => void linkedTrades(db, [trade.id]).then(setLinked)}>
        Delete trade…
      </button>
    );
  }
  const others = linked.filter((t) => t.id !== trade.id);
  return (
    <div className="card danger-zone stack-tight">
      <p className="small">
        Delete this trade with its fills, journal notes, tags and screenshot links? Importing a file that contains these fills again brings the trade
        back, without its journal.
      </p>
      {others.length > 0 && (
        <p className="small">
          It shares a fill with {others.length === 1 ? 'another trade' : `${others.length} other trades`} (the position was reversed), so{' '}
          {others.length === 1 ? 'that one is' : 'those are'} deleted too:{' '}
          {others.map((t) => `${t.symbol} ${t.direction} ${formatInZone(t.entryTime, tz, 'MM/dd HH:mm:ss')}`).join(', ')}
        </p>
      )}
      <div className="row">
        <button type="button" className="danger" disabled={busy} onClick={() => void doDelete()}>
          {busy ? 'Deleting…' : others.length ? `Delete ${linked.length} trades` : 'Delete trade'}
        </button>
        <button type="button" className="link" disabled={busy} onClick={() => setLinked(null)}>
          Cancel
        </button>
      </div>
      {error && <p className="small loss">{error}</p>}
    </div>
  );
}

/** The "Reviewed" checkbox (also used on the day page). */
export function ReviewedBox({ reviewed, onChange }: { reviewed: boolean; onChange: (reviewed: boolean) => void }) {
  return (
    <label className={`row reviewed-box ${reviewed ? 'is-reviewed' : ''}`}>
      <input type="checkbox" checked={reviewed} onChange={(e) => onChange(e.target.checked)} />
      Reviewed
    </label>
  );
}

/** Whether this trade counts as following its playbook (see domain/process.ts), in one line. */
function ProcessVerdict({ journal, playbook }: { journal: TradeJournal | null; playbook: Setup | null }) {
  const { process, skipped } = judgeProcess(journal, playbook ?? undefined);
  let text: ReactNode;
  if (!journal?.reviewedAt) text = <span className="muted">Process: rated when you tick Reviewed.</span>;
  else if (process === 'followed') text = <span className="process-mark followed">✓ Followed the playbook</span>;
  else if (process === 'broken')
    text = (
      <span className="process-mark broken">
        ✗ Didn't follow the playbook: {journal.setupId ? `${skipped.map((i) => i.label).join(', ')} not ticked` : 'no playbook chosen'}
      </span>
    );
  else text = <span className="muted">Process: not rated, because this playbook has no checklist.</span>;
  return <p className="small process-verdict">{text}</p>;
}

/** The trade's playbook: its description and its checklist, ticked for this trade. */
function PlaybookPanel({ playbook, ticked, onToggle }: { playbook: Setup; ticked: ChecklistItem[]; onToggle: (item: ChecklistItem, checked: boolean) => void }) {
  return (
    <div className="playbook-panel stack-tight">
      {playbook.description?.trim() && <p className="playbook-description small">{playbook.description}</p>}
      <Checklist
        title={`${playbook.name} checklist`}
        items={playbook.checklist ?? []}
        ticked={ticked}
        onToggle={onToggle}
        emptyText="This playbook has no checklist yet."
        action={
          <Link to={`/settings/playbooks#playbook-${playbook.id}`} className="small">
            Edit playbook
          </Link>
        }
      />
    </div>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </>
  );
}

/**
 * What the stop means: the risk it set (points per contract, and dollars for the position)
 * and the trade's P&L in R. Warns when the stop can't be a stop price for this trade.
 */
function RiskReadout({ trade, stopPrice, pointValue, r }: { trade: Trade; stopPrice: number | null; pointValue: number; r: number | null }) {
  if (stopPrice === null) return <div className="muted small">Enter the stop price to see the risk it set and the P&amp;L in R (net P&amp;L ÷ risk).</div>;
  const riskPoints = Math.abs(trade.avgEntry - stopPrice);
  const riskDollars = riskPoints * pointValue * trade.totalQty;
  const wrongSide = trade.direction === 'long' ? stopPrice >= trade.avgEntry : stopPrice <= trade.avgEntry;
  // A stop more than 20% from the entry is almost certainly a distance typed as a price.
  const looksLikeDistance = riskPoints > trade.avgEntry * 0.2;
  if (looksLikeDistance)
    return (
      <span className="field-warning">
        This looks like a distance, not a price. Enter the price of the stop: a {stopPrice}-point stop on this {trade.direction} is{' '}
        {formatPrice(trade.avgEntry + (trade.direction === 'long' ? -stopPrice : stopPrice))}.
      </span>
    );
  if (wrongSide)
    return (
      <span className="field-warning">
        The stop is {trade.direction === 'long' ? 'at or above' : 'at or below'} your entry ({formatPrice(trade.avgEntry)}) on a {trade.direction}: enter
        where the stop was when you entered.
      </span>
    );
  return (
    <div className="stack-tight">
      <div>
        Risk {formatPoints(riskPoints, false)} = {formatMoney(riskDollars)}
        <span className="muted small"> ({trade.totalQty} contract{trade.totalQty === 1 ? '' : 's'})</span>
        {r !== null && (
          <>
            {' '}
            · P&amp;L <strong className={pnlClass(r)}>{r > 0 ? '+' : ''}{formatR(r)}</strong>
          </>
        )}
      </div>
      <span className="field-hint">
        R = net P&amp;L ÷ risk.{r !== null && ` ${formatR(r)} means you ${r >= 0 ? 'made' : 'lost'} ${Math.abs(r).toFixed(2)} times what you risked.`}
      </span>
    </div>
  );
}
