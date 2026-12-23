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
import type { Fill, Playbook, Trade, TradeJournal } from '../../domain/types';
import { formatDuration, formatInZone } from '../../domain/time';
import ConfirmDelete from '../components/ConfirmDelete';
import ReviewedBox from '../components/ReviewedBox';
import ScreenshotsEditor, { tradeFileNameHint } from '../components/ScreenshotsEditor';
import TradeReviewFields from '../components/TradeReviewFields';
import { formatAmount, formatDate, formatMoney, formatPrice, pnlClass } from '../format';
import { useDayIndex, useJournalData, useSettings, useUnit } from '../hooks';

export default function TradeDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const settings = useSettings();
  const [unit] = useUnit();
  const journalData = useJournalData(); // playbooks and grades, already loaded for the app
  const dayIndex = useDayIndex();
  const tz = settings.displayTimeZone;

  // Load the trade, its journal entry, its fills and its contract spec together.
  const data = useLiveQuery(async () => {
    const trade = await db.trades.get(id);
    if (!trade) return null;
    const [journal, fills, spec] = await Promise.all([
      db.tradeJournals.get(id),
      db.fills.bulkGet(trade.allocations.map((a) => a.fillId)),
      db.contractSpecs.where('root').equals(trade.root).first(),
    ]);
    const fillsById = new Map(fills.filter((f): f is Fill => !!f).map((f) => [f.id, f]));
    return {
      trade,
      journal: journal && !journal.deleted ? journal : null,
      fillsById,
      pointValue: spec?.pointValue ?? 1,
    };
  }, [id]);

  // Breadcrumbs back to the trades list as it was left (filters, sort).
  const crumbs = (here: string) => <Breadcrumbs parent={lastListUrl('/trades')} items={[{ label: here }]} />;
  if (data === undefined || !journalData) return <p className="muted">Loading…</p>;
  if (data === null) {
    return (
      <div className="stack">
        {crumbs('Trade not found')}
        <p>Trade not found.</p>
      </div>
    );
  }

  const { trade, pointValue } = data;
  const journal = data.journal ?? { ...EMPTY_JOURNAL };
  const fills = tradeFillRows(trade, data.fillsById);
  const dateTime = (iso: string | null) => (iso ? formatInZone(iso, tz, 'MM/dd/yyyy HH:mm:ss') : '—');
  const save = (patch: Parameters<typeof updateJournal>[2]) => updateJournal(db, trade.id, patch);
  const playbook = journalData.playbookById.get(journal.playbookId ?? '') ?? null;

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

          <TradeReviewFields
            values={journal}
            dayTagIds={dayIndex?.tagsByDate.get(trade.tradingDate)}
            position={{ ...trade, pointValue }}
            playbooks={[...journalData.playbookById.values()]}
            grades={[...journalData.gradeById.values()]}
            onChange={({ maePoints, mfePoints, levelNameIds, ...rest }) => {
              if (maePoints !== undefined) void setManualExcursion(db, trade.id, { maePoints });
              if (mfePoints !== undefined) void setManualExcursion(db, trade.id, { mfePoints });
              if (levelNameIds !== undefined) void setTradeLevels(db, trade.id, levelNameIds);
              if (Object.keys(rest).length) void save(rest);
            }}
            onPlaybook={(playbookId) => void setTradePlaybook(db, trade.id, playbookId)}
            onTick={(item, checked) => void setTradeChecklistItem(db, trade.id, item, checked)}
            playbookAction={(p) => (
              <Link to={`/settings/playbooks#playbook-${p.id}`} className="small">
                Edit playbook
              </Link>
            )}
            afterPlaybook={<ProcessVerdict journal={data.journal} playbook={playbook} />}
            afterLevels={
              <p className="muted small">
                MAE and MFE are in points per contract from the average entry price; the $ column is for the whole position
                {journal.excursionSource && (
                  <> · source: {journal.excursionSource === 'manual' ? 'manual' : `computed from ${barSizeLabel(journal.excursionBarSeconds!)} bars`}</>
                )}
                .
                {journal.excursionSource === 'bars' &&
                  ' Bars approximate the true extremes (the entry and exit bars include prices from before entry and after exit). Typing a value makes it manual.'}
              </p>
            }
          />
        </section>
      </div>

      <section className="card">
        <h2>Screenshots</h2>
        <ScreenshotsEditor
          owner={{ tradeId: trade.id }}
          fileNameHint={tradeFileNameHint(trade, tz)}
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
  const [linked, setLinked] = useState<Trade[]>([]);
  const tz = useSettings().displayTimeZone;
  const others = linked.filter((t) => t.id !== trade.id);
  return (
    <ConfirmDelete
      label="Delete trade…"
      confirmLabel={others.length ? `Delete ${linked.length} trades` : 'Delete trade'}
      onOpen={async () => setLinked(await linkedTrades(db, [trade.id]))}
      onConfirm={async () => {
        await deleteTrades(db, [trade.id]);
        onDeleted();
      }}
    >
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
    </ConfirmDelete>
  );
}

/** Whether this trade counts as following its playbook (see domain/process.ts), in one line. */
function ProcessVerdict({ journal, playbook }: { journal: TradeJournal | null; playbook: Playbook | null }) {
  const { process, skipped } = judgeProcess(journal, playbook ?? undefined);
  let text: ReactNode;
  if (!journal?.reviewedAt) text = <span className="muted">Process: rated when you tick Reviewed.</span>;
  else if (process === 'followed') text = <span className="process-mark followed">✓ Followed the playbook</span>;
  else if (process === 'broken')
    text = (
      <span className="process-mark broken">
        ✗ Didn't follow the playbook: {journal.playbookId ? `${skipped.map((i) => i.label).join(', ')} not ticked` : 'no playbook chosen'}
      </span>
    );
  else text = <span className="muted">Process: not rated, because this playbook has no checklist.</span>;
  return <p className="small process-verdict">{text}</p>;
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </>
  );
}
