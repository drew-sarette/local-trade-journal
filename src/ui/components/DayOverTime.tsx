/** Day stats, "Over time": net P&L, green and red days per week, month or year, as a chart and a table. */
import { useNavigate } from 'react-router';
import { periodEnd, periodTotals, type DayResult, type Period } from '../../domain/dayStats';
import { EMPTY_FILTER, filterToParams, type TradeFilter } from '../../domain/filters';
import type { Unit } from '../../domain/tradeRows';
import { DAY_HELP } from '../dayStatsHelp';
import { formatAmount, formatDate, pnlClass } from '../format';
import { useUrlParams } from '../hooks';
import { pct } from '../statFormat';
import { PeriodChart, type PeriodBar } from './charts';
import InfoTip from './InfoTip';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const PERIODS: { id: Period; label: string }[] = [
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
  { id: 'year', label: 'Year' },
];

/** P&L, green and red days per week, month or year. */
export default function DayOverTime({ days, unit, filter }: { days: DayResult[]; unit: Unit; filter: TradeFilter }) {
  // The period lives in the URL (?period=week) so Back keeps it; month is the default.
  const [params, setUrl] = useUrlParams();
  const period: Period = params.get('period') === 'week' ? 'week' : params.get('period') === 'year' ? 'year' : 'month';
  const setPeriod = (p: Period) => setUrl({ period: p === 'month' ? null : p });
  const navigate = useNavigate();
  const totals = periodTotals(days, period);

  const title = (start: string) => {
    const [y, m] = start.split('-');
    if (period === 'year') return y;
    if (period === 'month') return `${MONTHS[Number(m) - 1]} ${y}`;
    return `Week of ${formatDate(start)}`;
  };
  const shortLabel = (start: string) => {
    const [y, m, d] = start.split('-');
    if (period === 'year') return y;
    if (period === 'month') return m === '01' || totals.length <= 12 ? `${MONTHS[Number(m) - 1]}${m === '01' ? ` ${y.slice(2)}` : ''}` : MONTHS[Number(m) - 1];
    return `${m}/${d}`;
  };
  // Clicking a period opens its trades (the page's filter, limited to that period).
  const open = (start: string) => {
    const end = periodEnd(start, period);
    const from = filter.from && filter.from > start ? filter.from : start;
    const to = filter.to && filter.to < end ? filter.to : end;
    navigate(`/trades?${filterToParams({ ...EMPTY_FILTER, ...filter, from, to }).toString()}`);
  };

  const bars: PeriodBar[] = totals.map((p) => ({
    key: p.start,
    label: shortLabel(p.start),
    net: p.net,
    title: title(p.start),
    lines: [`${p.days} day${p.days === 1 ? '' : 's'} · ${p.green} green · ${p.red} red`],
  }));

  return (
    <section className="day-section over-time">
      <div className="row spread">
        <h2 className="with-tip">
          Over time <InfoTip help={DAY_HELP.overTime} />
        </h2>
        <div className="segmented">
          {PERIODS.map((p) => (
            <button key={p.id} type="button" className={period === p.id ? 'selected' : ''} onClick={() => setPeriod(p.id)}>
              {p.label}
            </button>
          ))}
        </div>
      </div>
      <div className="card">
        <PeriodChart bars={bars} unit={unit} onOpen={open} />
      </div>
      <details className="more">
        <summary>Show as a table</summary>
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th>{PERIODS.find((p) => p.id === period)!.label}</th>
                <th className="num">Days</th>
                <th className="num">Green</th>
                <th className="num">Red</th>
                <th className="num">Green days</th>
                <th className="num">Net P&L</th>
                <th className="num">Average day</th>
                <th className="num">Best day</th>
                <th className="num">Worst day</th>
              </tr>
            </thead>
            <tbody>
              {[...totals].reverse().map((p) => (
                <tr key={p.start} className="clickable" onClick={() => open(p.start)}>
                  <td>{title(p.start)}</td>
                  <td className="num">{p.days}</td>
                  <td className="num">{p.green}</td>
                  <td className="num">{p.red}</td>
                  <td className="num">{pct(p.green / p.days)}</td>
                  <td className="num">
                    <strong className={pnlClass(p.net)}>{formatAmount(p.net, unit)}</strong>
                  </td>
                  <td className={`num ${pnlClass(p.net)}`}>{formatAmount(Math.round((p.net / p.days) * 100) / 100, unit)}</td>
                  <td className={`num ${pnlClass(p.best)}`}>{formatAmount(p.best, unit)}</td>
                  <td className={`num ${pnlClass(p.worst)}`}>{formatAmount(p.worst, unit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
