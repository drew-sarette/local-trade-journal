import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { deleteDay } from '../../db/deletion';
import { datesWithDayContent } from '../../db/days';
import { db } from '../../db/schema';
import { adjacentDates, summarizeDays } from '../../domain/days';
import { dayIdFor } from '../../domain/ids';
import { formatAmount, formatDate, formatMoney, pnlClass } from '../format';
import { useJournalData, useSettings, useUnit } from '../hooks';
import Breadcrumbs, { lastListUrl } from '../components/Breadcrumbs';
import DayEntry, { DayTrades, tradesOn } from '../components/DayEntry';

/** One trading day: its journal entry (limits, tags, notes, screenshots), then its trades. */
export default function DayPage() {
  const { date = '' } = useParams();
  const data = useJournalData();
  const settings = useSettings();
  const [unit] = useUnit();
  const extra = useLiveQuery(async () => {
    const [day, dates] = await Promise.all([db.days.get(dayIdFor(date)), datesWithDayContent(db)]);
    return { day: day && !day.deleted ? day : null, dates };
  }, [date]);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return <p>Invalid date.</p>;
  if (!data || !extra) return <p className="muted">Loading…</p>;

  // Trades of this day, in the order they happened.
  const rows = tradesOn(data.rows, date, unit);
  const [summary] = summarizeDays(rows, [date], unit);
  const decided = summary.wins + summary.losses;

  // Previous/next day = nearest day with trades or day content.
  const allDates = [...new Set([...data.rows.map((r) => r.trade.tradingDate), ...extra.dates])];
  const { prev, next } = adjacentDates(allDates, date);

  const month = date.slice(0, 7);
  const monthName = new Date(`${month}-01T12:00:00`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  return (
    <div className="stack">
      <Breadcrumbs
        items={[
          { label: 'Days', to: lastListUrl('/days') },
          { label: monthName, to: `/days?month=${month}` },
          { label: formatDate(date) },
        ]}
      />
      <div className="row spread">
        <div className="row">
          {prev ? <Link to={`/days/${prev}`}>← {formatDate(prev)}</Link> : <span className="muted">←</span>}
          <h1 className="day-title">{formatDate(date)}</h1>
          {next ? <Link to={`/days/${next}`}>{formatDate(next)} →</Link> : <span className="muted">→</span>}
        </div>
        <div className="row">
          <span className="muted">
            {summary.trades} trade{summary.trades === 1 ? '' : 's'}
            {decided > 0 && ` · ${summary.wins} won / ${summary.losses} lost (${Math.round((summary.wins / decided) * 100)}%)`}
            {summary.trades > 0 && ` · fees ${formatMoney(summary.fees)}`}
          </span>
          <span className={`headline-pnl ${pnlClass(summary.net)}`}>{formatAmount(summary.net, unit)}</span>
        </div>
      </div>

      <DayEntry date={date} day={extra.day} rows={rows} title="Day journal" reviewable />
      <DayTrades date={date} rows={rows} data={data} unit={unit} timeZone={settings.displayTimeZone} />

      {/* key={date}: close the confirmation when moving to another day. */}
      <DeleteDay key={date} date={date} tradeCount={rows.length} />
    </div>
  );
}

/** "Delete day…", then a confirmation with the option to delete the day's trades too. */
function DeleteDay({ date, tradeCount }: { date: string; tradeCount: number }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [withTrades, setWithTrades] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function doDelete() {
    setBusy(true);
    try {
      await deleteDay(db, date, withTrades);
      setOpen(false);
      setWithTrades(false);
      if (withTrades || tradeCount === 0) navigate('/days', { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <div>
        <button type="button" className="danger" onClick={() => setOpen(true)}>
          Delete day…
        </button>
      </div>
    );
  }
  return (
    <section className="card danger-zone stack-tight">
      <p className="small">Delete this day's notes, day tags, key levels and screenshot links?</p>
      {tradeCount > 0 && (
        <label className="row small">
          <input type="checkbox" checked={withTrades} onChange={(e) => setWithTrades(e.target.checked)} />
          Also delete its {tradeCount} trade{tradeCount === 1 ? '' : 's'} (fills, journal notes, tags and screenshot links). Otherwise the trades are kept.
        </label>
      )}
      <div className="row">
        <button type="button" className="danger" disabled={busy} onClick={() => void doDelete()}>
          {busy ? 'Deleting…' : withTrades ? 'Delete day and trades' : 'Delete day journal'}
        </button>
        <button type="button" className="link" disabled={busy} onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
      {error && <p className="small loss">{error}</p>}
    </section>
  );
}
