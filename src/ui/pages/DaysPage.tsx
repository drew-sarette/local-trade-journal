import { useLiveQuery } from 'dexie-react-hooks';
import { useNavigate } from 'react-router';
import { datesWithDayContent } from '../../db/days';
import { db } from '../../db/schema';
import { summarizeDays } from '../../domain/days';
import TagChip from '../components/TagChip';
import { formatAmount, formatDate, formatMoney, pnlClass } from '../format';
import { useJournalData, useUnit } from '../hooks';

/** All trading days, newest first, with their P&L. */
export default function DaysPage() {
  const data = useJournalData();
  const navigate = useNavigate();
  const [unit] = useUnit();
  const extra = useLiveQuery(async () => {
    const [dates, days] = await Promise.all([datesWithDayContent(db), db.days.toArray()]);
    return { dates, tagsByDate: new Map(days.filter((d) => !d.deleted).map((d) => [d.date, d.tagIds])) };
  }, []);

  if (!data || !extra) return <p className="muted">Loading…</p>;
  const days = summarizeDays(data.rows, extra.dates, unit);

  return (
    <div className="stack">
      <h1>Days</h1>
      {days.length === 0 && <p className="muted">No trading days yet.</p>}
      {days.length > 0 && (
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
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
