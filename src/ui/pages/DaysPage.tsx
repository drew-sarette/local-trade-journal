import { useLiveQuery } from 'dexie-react-hooks';
import { useNavigate, useSearchParams } from 'react-router';
import { datesWithDayContent } from '../../db/days';
import { reviewedDates } from '../../db/review';
import { db } from '../../db/schema';
import { summarizeDays } from '../../domain/days';
import { dateInZone } from '../../domain/time';
import MonthCalendar from '../components/MonthCalendar';
import TagChip from '../components/TagChip';
import { ReviewedMark } from '../components/TradesTable';
import { formatAmount, formatDate, formatMoney, pnlClass } from '../format';
import { useJournalData, useSettings, useUnit } from '../hooks';

/** All trading days with their P&L: as a list (newest first) or a month calendar. */
export default function DaysPage() {
  const data = useJournalData();
  const navigate = useNavigate();
  const [unit] = useUnit();
  const tz = useSettings().displayTimeZone;
  // The view and month live in the URL (?view=month&month=2026-12), so Back and bookmarks keep them.
  const [params, setParams] = useSearchParams();
  const view = params.get('view') === 'month' ? 'month' : 'list';
  const setParam = (key: string, value: string | null) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value === null) next.delete(key);
        else next.set(key, value);
        return next;
      },
      { replace: true },
    );
  const extra = useLiveQuery(async () => {
    const [dates, days, reviewed] = await Promise.all([datesWithDayContent(db), db.days.toArray(), reviewedDates(db)]);
    return { dates, reviewed, tagsByDate: new Map(days.filter((d) => !d.deleted).map((d) => [d.date, d.tagIds])) };
  }, []);

  if (!data || !extra) return <p className="muted">Loading…</p>;
  const days = summarizeDays(data.rows, extra.dates, unit);
  const today = dateInZone(new Date().toISOString(), tz);
  const paramMonth = params.get('month');
  // Default month: the latest one with a trading day (days are newest first).
  const month = paramMonth && /^\d{4}-\d{2}$/.test(paramMonth) ? paramMonth : (days[0]?.date ?? today).slice(0, 7);

  return (
    <div className="stack">
      <div className="row spread">
        <h1>Days</h1>
        <div className="segmented">
          <button type="button" className={view === 'list' ? 'selected' : ''} onClick={() => setParam('view', null)}>
            List
          </button>
          <button type="button" className={view === 'month' ? 'selected' : ''} onClick={() => setParam('view', 'month')}>
            Month
          </button>
        </div>
      </div>
      {view === 'month' && <MonthCalendar month={month} onMonthChange={(m) => setParam('month', m)} days={days} reviewed={extra.reviewed} unit={unit} today={today} />}
      {view === 'list' && days.length === 0 && <p className="muted">No trading days yet.</p>}
      {view === 'list' && days.length > 0 && (
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th title="Reviewed">✓</th>
                <th>Date</th>
                <th className="num">Trades</th>
                <th className="num">Won / lost</th>
                <th className="num">Win rate</th>
                <th className="num">Fees</th>
                <th className="num">{unit === 'points' ? 'P&L (pts)' : 'Net P&L'}</th>
                <th>Day tags</th>
              </tr>
            </thead>
            <tbody>
              {days.map((d) => {
                const decided = d.wins + d.losses;
                return (
                  <tr key={d.date} className="clickable" onClick={() => navigate(`/days/${d.date}`)}>
                    <td>{extra.reviewed.has(d.date) && <ReviewedMark />}</td>
                    <td>{formatDate(d.date)}</td>
                    <td className="num">
                      {d.trades}
                      {d.openTrades > 0 && <span className="muted"> ({d.openTrades} open)</span>}
                    </td>
                    <td className="num">{d.trades ? `${d.wins} / ${d.losses}` : ''}</td>
                    <td className="num">{decided ? `${Math.round((d.wins / decided) * 100)}%` : ''}</td>
                    <td className="num">{d.trades ? formatMoney(d.fees) : ''}</td>
                    <td className="num">
                      <strong className={pnlClass(d.net)}>{d.trades ? formatAmount(d.net, unit) : ''}</strong>
                    </td>
                    <td>
                      {(extra.tagsByDate.get(d.date) ?? []).map((id) => {
                        const tag = data.tagById.get(id);
                        return tag ? <TagChip key={id} tag={tag} categoryById={data.categoryById} /> : null;
                      })}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
