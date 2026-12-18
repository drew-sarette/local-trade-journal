/**
 * A day's journal entry, as one card: P&L against the day's loss limit and profit
 * target, day tags, notes and screenshots. Used on the Day page and, for today, on the
 * Dashboard.
 *
 * The day's trades are not part of the entry (they have journals of their own): DayTrades
 * shows them below it as the trades list filtered to that date.
 */
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { updateDay } from '../../db/days';
import { setDayReviewed } from '../../db/review';
import { db } from '../../db/schema';
import { dayLimitStatus, type LimitStatus } from '../../domain/dayLimits';
import { summarizeDays } from '../../domain/days';
import { applyFilter, EMPTY_FILTER, filterToParams } from '../../domain/filters';
import { pnlIn, type TradeRow, type Unit } from '../../domain/tradeRows';
import type { Day } from '../../domain/types';
import { formatAmount, formatMoney, pnlClass } from '../format';
import type { JournalData } from '../hooks';
import { ReviewedBox } from '../pages/TradeDetailPage';
import DayJournalFields from './DayJournalFields';
import { NumberField } from './fields';
import ScreenshotsEditor from './ScreenshotsEditor';
import TradesTable, { type SortState } from './TradesTable';

/** The trades list's filter for one trading day. */
const dayFilter = (date: string) => ({ ...EMPTY_FILTER, from: date, to: date });

/** The trades of one trading day, from the trades list's own filter. */
export function tradesOn(rows: TradeRow[], date: string, unit: Unit): TradeRow[] {
  return applyFilter(rows, dayFilter(date), unit);
}

interface EntryProps {
  date: string;
  /** The day's record, or null if it has none yet. */
  day: Day | null;
  /** The day's trades (for its $ P&L against the limits). */
  rows: TradeRow[];
  title: string;
  /** Shown at the right of the header, e.g. a link. */
  action?: ReactNode;
  /** Show the Reviewed box (only on the Day page: days are marked reviewed there). */
  reviewable?: boolean;
}

/** The journal entry card. */
export default function DayEntry({ date, day, rows, title, action, reviewable = false }: EntryProps) {
  // Limits are in dollars, so they are always checked against net $ P&L.
  const [dollars] = summarizeDays(rows, [date], 'dollars');
  return (
    <section className="card day-entry">
      <div className="row spread day-entry-head">
        <h2>{title}</h2>
        <div className="row">
          {action}
          {reviewable && <ReviewedBox reviewed={!!day?.reviewedAt} onChange={(v) => void setDayReviewed(db, date, v)} />}
        </div>
      </div>

      <DayLimits date={date} day={day} net={dollars.net} traded={dollars.trades > 0} />

      <div className="day-entry-body">
        <div className="stack">
          <DayJournalFields date={date} day={day} />
        </div>
        <div className="day-entry-shots">
          <span>Screenshots</span>
          <ScreenshotsEditor owner={{ date }} fileNameHint={date} />
        </div>
      </div>
    </section>
  );
}

interface TradesProps {
  date: string;
  rows: TradeRow[];
  data: JournalData;
  unit: Unit;
  timeZone: string;
  title?: string;
  emptyText?: string;
}

/** The day's trades: the trades list filtered to this date, sortable, in time order by default. */
export function DayTrades({ date, rows, data, unit, timeZone, title = 'Trades', emptyText = 'No trades on this day.' }: TradesProps) {
  const [sort, setSort] = useState<SortState>({ id: 'entryTime', order: 'asc' });
  const total = Math.round(rows.reduce((sum, r) => sum + (pnlIn(r, unit) ?? 0), 0) * 100) / 100;
  return (
    <section className="day-section">
      <div className="row spread">
        <div className="row">
          <h2>
            {title} {rows.length > 0 && <span className="muted">({rows.length})</span>}
          </h2>
          <DayProcess date={date} rows={rows} />
        </div>
        {rows.length > 0 && (
          <div className="row">
            <strong className={pnlClass(total)}>{formatAmount(total, unit)}</strong>
            <Link to={`/trades?${filterToParams(dayFilter(date)).toString()}`} className="small">
              Open in Trades list →
            </Link>
          </div>
        )}
      </div>
      {rows.length > 0 ? (
        <TradesTable rows={rows} data={data} timeZone={timeZone} unit={unit} sort={sort} onSort={setSort} hide={['date']} />
      ) : (
        <p className="muted small">{emptyText}</p>
      )}
    </section>
  );
}

interface LimitsProps {
  date: string;
  day: Day | null;
  /** The day's net P&L in dollars (closed trades). */
  net: number;
  traded: boolean;
}

/** The day's loss limit and profit target, and how the day's P&L compares with them. */
function DayLimits({ date, day, net, traded }: LimitsProps) {
  const lossLimit = day?.lossLimit ?? null;
  const profitTarget = day?.profitTarget ?? null;
  const status = dayLimitStatus(net, lossLimit, profitTarget);
  return (
    <div className={`day-limits limit-${status.state}`}>
      <div className="limit-pnl">
        <span className="stat-label">Day P&L ($, net)</span>
        <span className={`stat-value ${pnlClass(net)}`}>{traded ? formatMoney(net) : '—'}</span>
        <LimitMessage status={status} />
      </div>
      <div className="limit-fields">
        <label className="limit-field">
          <span className="stat-label">Loss limit ($)</span>
          <NumberField value={lossLimit} min={0} placeholder="e.g. 500" className="narrow-num" onSave={(v) => updateDay(db, date, { lossLimit: v })} />
          {lossLimit !== null && <Meter used={Math.max(0, -net)} of={lossLimit} tone="loss" text={`${formatMoney(Math.max(0, -net))} of ${formatMoney(lossLimit)} lost`} />}
        </label>
        <label className="limit-field">
          <span className="stat-label">Profit target ($)</span>
          <NumberField
            value={profitTarget}
            min={0}
            placeholder="e.g. 300"
            className="narrow-num"
            onSave={(v) => updateDay(db, date, { profitTarget: v })}
          />
          {profitTarget !== null && (
            <Meter used={Math.max(0, net)} of={profitTarget} tone="win" text={`${formatMoney(Math.max(0, net))} of ${formatMoney(profitTarget)} made`} />
          )}
        </label>
      </div>
    </div>
  );
}

function LimitMessage({ status }: { status: LimitStatus }) {
  switch (status.state) {
    case 'lossHit':
      return <span className="limit-message loss">■ Loss limit hit: done for the day.</span>;
    case 'nearLoss':
      return <span className="limit-message loss">▲ Close to your loss limit: {formatMoney(status.lossLeft ?? 0)} left.</span>;
    case 'targetHit':
      return <span className="limit-message win">✓ Profit target reached.</span>;
    case 'ok':
      return (
        <span className="limit-message muted">
          {[
            status.lossLeft !== null ? `${formatMoney(status.lossLeft)} left before the loss limit` : null,
            status.toTarget !== null ? `${formatMoney(status.toTarget)} to the target` : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
      );
    default:
      return <span className="limit-message muted">Set a loss limit and profit target for this day.</span>;
  }
}

/** A thin bar: how much of the limit or target is used. */
function Meter({ used, of, tone, text }: { used: number; of: number; tone: 'win' | 'loss'; text: string }) {
  const share = of > 0 ? Math.min(1, used / of) : 0;
  return (
    <span className="limit-meter" title={text}>
      <span className="limit-track" role="meter" aria-valuemin={0} aria-valuemax={of} aria-valuenow={used} aria-label={text}>
        <span className={`limit-fill ${tone}`} style={{ width: `${share * 100}%` }} />
      </span>
      <span className="muted small">{text}</span>
    </span>
  );
}

/** "Followed the playbook on 3 of 4 rated trades", linking to the trades that didn't. */
function DayProcess({ date, rows }: { date: string; rows: TradeRow[] }) {
  const rated = rows.filter((r) => r.trade.status === 'closed' && r.process !== null);
  if (!rated.length) return null;
  const followed = rated.filter((r) => r.process === 'followed').length;
  const broken = rated.length - followed;
  return (
    <span className="small">
      <span className={`process-mark ${broken ? 'broken' : 'followed'}`}>
        {broken ? '✗' : '✓'} Followed the playbook on {followed} of {rated.length} rated trade{rated.length === 1 ? '' : 's'}
      </span>
      {broken > 0 && (
        <>
          {' · '}
          <Link to={`/trades?${filterToParams({ ...dayFilter(date), process: 'broken' }).toString()}`}>see which</Link>
        </>
      )}
    </span>
  );
}
