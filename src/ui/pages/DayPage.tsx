import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useParams } from 'react-router';
import { datesWithDayContent, updateDay } from '../../db/days';
import { db } from '../../db/schema';
import { adjacentDates, summarizeDays } from '../../domain/days';
import { dayIdFor } from '../../domain/ids';
import DayLevelsEditor from '../components/DayLevelsEditor';
import { AutoSaveTextarea } from '../components/fields';
import ScreenshotsEditor from '../components/ScreenshotsEditor';
import TagInput from '../components/TagInput';
import TradesTable from '../components/TradesTable';
import { formatAmount, formatDate, formatMoney, pnlClass } from '../format';
import { useJournalData, useSettings, useUnit } from '../hooks';

/** One trading day: its trades, P&L, levels, tags and notes. */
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
  const rows = data.rows
    .filter((r) => r.trade.tradingDate === date)
    .sort((a, b) => (a.trade.entryTime < b.trade.entryTime ? -1 : 1));
  const [summary] = summarizeDays(rows, [date], unit);
  const decided = summary.wins + summary.losses;

  // Previous/next day = nearest day with trades or day content.
  const allDates = [...new Set([...data.rows.map((r) => r.trade.tradingDate), ...extra.dates])];
  const { prev, next } = adjacentDates(allDates, date);

  return (
    <div className="stack">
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

      {rows.length > 0 ? (
        <TradesTable rows={rows} data={data} timeZone={settings.displayTimeZone} unit={unit} hide={['date']} />
      ) : (
        <p className="muted">No trades on this day.</p>
      )}

      <div className="detail-grid">
        <section className="card stack-tight">
          <h2>Key levels</h2>
          <DayLevelsEditor date={date} />
        </section>

        <section className="card stack">
          <h2>Day journal</h2>
          <label className="stack-tight">
            Day tags
            <TagInput value={extra.day?.tagIds ?? []} onChange={(tagIds) => updateDay(db, date, { tagIds })} />
          </label>
          <label className="stack-tight">
            Notes
            {/* key={date}: start a fresh editor when moving to another day. */}
            <AutoSaveTextarea
              key={date}
              value={extra.day?.notes ?? ''}
              onSave={(notes) => updateDay(db, date, { notes })}
              placeholder="Plan, market context, how it went…"
              rows={8}
            />
          </label>
        </section>
      </div>

      <section className="card">
        <h2>Screenshots</h2>
        <ScreenshotsEditor owner={{ date }} fileNameHint={date} />
      </section>
    </div>
  );
}
