/**
 * Month view of trading days: one cell per day with its P&L and number of trades, plus
 * a total per week and for the month. Click a day to open it.
 */
import { Link } from 'react-router';
import type { DaySummary } from '../../domain/days';
import { addMonths, monthWeeks } from '../../domain/performance';
import type { Unit } from '../../domain/tradeRows';
import { formatAmount, pnlClass } from '../format';
import { ReviewedMark } from './TradesTable';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

interface Props {
  month: string; // "YYYY-MM"
  onMonthChange: (month: string) => void;
  days: DaySummary[];
  /** Dates marked reviewed (on the day page). */
  reviewed: Set<string>;
  unit: Unit;
  /** Today's date in the display timezone, "YYYY-MM-DD". */
  today: string;
}

export default function MonthCalendar({ month, onMonthChange, days, reviewed, unit, today }: Props) {
  const byDate = new Map(days.map((d) => [d.date, d]));
  const weeks = monthWeeks(month);

  const sum = (list: (DaySummary | undefined)[]) => {
    const traded = list.filter((d): d is DaySummary => !!d && d.trades > 0);
    return {
      net: Math.round(traded.reduce((a, d) => a + d.net, 0) * 100) / 100,
      trades: traded.reduce((a, d) => a + d.trades, 0),
      days: traded.length,
      green: traded.filter((d) => d.net > 0).length,
    };
  };
  const monthTotal = sum(weeks.flat().filter((c) => c.inMonth).map((c) => byDate.get(c.date)));
  // Tint strength is relative to the biggest day of the month.
  const biggest = Math.max(1, ...weeks.flat().map((c) => Math.abs(byDate.get(c.date)?.net ?? 0)));

  const [y, m] = month.split('-').map(Number);
  const title = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });

  return (
    <div className="month-view">
      <div className="row spread">
        <div className="row">
          <button type="button" onClick={() => onMonthChange(addMonths(month, -1))} aria-label="Previous month">
            ←
          </button>
          <h2 className="month-title">{title}</h2>
          <button type="button" onClick={() => onMonthChange(addMonths(month, 1))} aria-label="Next month">
            →
          </button>
          <button type="button" className="link" onClick={() => onMonthChange(today.slice(0, 7))}>
            This month
          </button>
        </div>
        <div className="row">
          <span className="muted">
            {monthTotal.trades} trade{monthTotal.trades === 1 ? '' : 's'} · {monthTotal.green} of {monthTotal.days} days green
          </span>
          <strong className={`headline-pnl ${pnlClass(monthTotal.net)}`}>{monthTotal.trades ? formatAmount(monthTotal.net, unit) : ''}</strong>
        </div>
      </div>

      <div className="table-scroll">
        <table className="calendar">
          <thead>
            <tr>
              {WEEKDAYS.map((d) => (
                <th key={d}>{d}</th>
              ))}
              <th>Week</th>
            </tr>
          </thead>
          <tbody>
            {weeks.map((week) => {
              const total = sum(week.map((c) => byDate.get(c.date)));
              return (
                <tr key={week[0].date}>
                  {week.map(({ date, inMonth }) => {
                    const d = byDate.get(date);
                    const traded = d && d.trades > 0;
                    const strength = traded ? Math.round(8 + (Math.abs(d.net) / biggest) * 22) : 0; // 8–30% tint
                    const tint = traded && d.net !== 0 ? `color-mix(in srgb, var(${d.net > 0 ? '--win' : '--loss'}) ${strength}%, var(--surface))` : undefined;
                    return (
                      <td key={date} className={`${inMonth ? '' : 'outside'} ${date === today ? 'today' : ''}`} style={{ background: tint }}>
                        {d ? (
                          <Link to={`/days/${date}`} className="calendar-cell">
                            <span className="calendar-date">
                              {Number(date.slice(8))}
                              {reviewed.has(date) && <ReviewedMark />}
                            </span>
                            {traded && <strong className="calendar-pnl">{formatAmount(d.net, unit)}</strong>}
                            <span className="calendar-sub">
                              {traded ? `${d.trades} trade${d.trades === 1 ? '' : 's'}` : 'notes'}
                              {d.openTrades > 0 && ` (${d.openTrades} open)`}
                            </span>
                          </Link>
                        ) : (
                          <div className="calendar-cell">
                            <span className="calendar-date">{Number(date.slice(8))}</span>
                          </div>
                        )}
                      </td>
                    );
                  })}
                  <td className="calendar-week">
                    {total.trades > 0 && (
                      <div className="calendar-cell">
                        <strong className={pnlClass(total.net)}>{formatAmount(total.net, unit)}</strong>
                        <span className="calendar-sub">
                          {total.days} day{total.days === 1 ? '' : 's'}
                        </span>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
