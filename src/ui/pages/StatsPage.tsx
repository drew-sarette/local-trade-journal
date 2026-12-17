import { Link, useLocation, useNavigate } from 'react-router';
import { applyFilter, filterToParams, type TradeFilter } from '../../domain/filters';
import { dailyPnl, entryHour, equityCurve, maxDrawdown, maxRunup, riskRatios, streaks, TRADING_DAYS_PER_YEAR } from '../../domain/performance';
import { breakdown, computeStats, NONE_KEY, type Breakdown, type Stats } from '../../domain/stats';
import { EquityChart, HourChart } from '../components/charts';
import FilterBar from '../components/FilterBar';
import { tagLabel } from '../components/TagChip';
import type { Unit } from '../../domain/tradeRows';
import { formatAmount, formatMoney, pnlClass } from '../format';
import { useJournalData, useSettings, useTradeFilter, useUnit } from '../hooks';

const pct = (x: number | null) => (x === null ? '—' : `${Math.round(x * 100)}%`);
const pf = (x: number | null) => (x === null ? '—' : x === Infinity ? '∞' : x.toFixed(2));
const amount = (x: number | null, unit: Unit) => (x === null ? '—' : formatAmount(x, unit));
const ratio = (x: number | null) => (x === null ? '—' : x.toFixed(2));
const hourLabel = (h: number) => `${String(h).padStart(2, '0')}:00–${String((h + 1) % 24).padStart(2, '0')}:00`;

/** Stats for the trades matching the current filter (same URL filter as the trades list). */
export default function StatsPage() {
  const data = useJournalData();
  const [filter, setFilter] = useTradeFilter();
  const { search } = useLocation();
  const navigate = useNavigate();
  const [unit] = useUnit();
  const tz = useSettings().displayTimeZone;

  if (!data) return <p className="muted">Loading…</p>;

  const rows = applyFilter(data.rows, filter, unit);
  const s = computeStats(rows, unit);

  // Over time: equity curve, drawdown/run-up, streaks, risk ratios.
  const curve = equityCurve(rows, unit);
  const drawdown = maxDrawdown(curve);
  const runup = maxRunup(curve);
  const daily = dailyPnl(rows, unit);
  const risk = riskRatios(
    daily.map((d) => d.pnl),
    drawdown?.amount ?? null,
  );
  const streak = streaks(curve);
  const closed = rows.filter((r) => r.trade.status === 'closed');
  const byHour = breakdown(closed, (r) => [String(entryHour(r, tz))], unit)
    .map((g) => ({ hour: Number(g.key), stats: g.stats }))
    .sort((a, b) => a.hour - b.hour);

  // Clicking a breakdown row opens the trades list with that group added to the filter.
  const drill = (extra: Partial<TradeFilter>) => navigate(`/trades?${filterToParams({ ...filter, ...extra }).toString()}`);

  const bySetup = breakdown(rows, (r) => (r.setupId ? [r.setupId] : []), unit);
  // Grades are shown in scale order (A+ first), not by P&L.
  const gradeOrder = (key: string) => data.gradeById.get(key)?.sortOrder ?? Number.MAX_SAFE_INTEGER;
  const byGrade = breakdown(rows, (r) => (r.gradeId ? [r.gradeId] : []), unit).sort((a, b) => gradeOrder(a.key) - gradeOrder(b.key));
  const byTag = breakdown(rows, (r) => r.tagIds, unit);

  return (
    <div className="stack">
      <div className="row spread">
        <h1>Stats</h1>
        <Link to={`/trades${search}`}>View these trades →</Link>
      </div>
      <FilterBar data={data} filter={filter} onChange={setFilter} />

      {s.trades === 0 ? (
        <p className="muted">No closed trades match these filters.</p>
      ) : (
        <>
          <Tiles s={s} unit={unit} />

          <section className="stack-tight">
            <h2>Risk and consistency</h2>
            <TileGrid
              tiles={[
                {
                  label: 'Max drawdown',
                  value: drawdown?.amount ? formatAmount(-drawdown.amount, unit) : amount(0, unit),
                  className: drawdown?.amount ? 'loss' : '',
                  sub: 'largest drop from a high',
                },
                { label: 'Max run-up', value: amount(runup?.amount ?? 0, unit), className: runup?.amount ? 'win' : '', sub: 'largest rise from a low' },
                { label: 'Sharpe ratio', value: ratio(risk.sharpe), sub: `annualized, ${risk.days} trading day${risk.days === 1 ? '' : 's'}` },
                { label: 'Sortino ratio', value: ratio(risk.sortino), sub: risk.days >= 2 && risk.sortino === null ? 'no losing days' : 'annualized, losing days only' },
                { label: 'Calmar ratio', value: ratio(risk.calmar), sub: 'yearly P&L ÷ max drawdown' },
                { label: 'Longest winning streak', value: String(streak.longestWin), sub: 'trades in a row' },
                { label: 'Longest losing streak', value: String(streak.longestLoss), sub: 'trades in a row' },
                {
                  label: 'Current streak',
                  value: streak.current === 0 ? '—' : `${Math.abs(streak.current)} ${streak.current > 0 ? 'won' : 'lost'}`,
                  sub: streak.current === 0 ? 'last trade was breakeven' : 'in a row',
                },
              ]}
            />
          </section>

          <section className="stack-tight">
            <h2>Equity curve</h2>
            <p className="muted small">
              Running total of {unit === 'points' ? 'P&L in points' : 'net P&L'}, one step per closed trade. The shaded area is the max drawdown.
              Click a point to open that trade.
            </p>
            <div className="card">
              <EquityChart curve={curve} drawdown={drawdown} unit={unit} timeZone={tz} />
            </div>
          </section>

          <section className="stack-tight">
            <h2>By time of day</h2>
            <p className="muted small">Grouped by the hour the trade was entered ({tz}).</p>
            <div className="card">
              <HourChart buckets={byHour} unit={unit} />
            </div>
            <BreakdownTable
              title=""
              unit={unit}
              groups={byHour.map((b) => ({ key: String(b.hour), stats: b.stats }))}
              label={(key) => hourLabel(Number(key))}
            />
          </section>
          <BreakdownTable
            title="By setup"
            unit={unit}
            groups={bySetup}
            label={(key) => (key === NONE_KEY ? 'No setup' : (data.setupById.get(key)?.name ?? '?'))}
            onOpen={(key) => drill({ setupIds: [key] })}
          />
          <BreakdownTable
            title="By grade"
            unit={unit}
            groups={byGrade}
            label={(key) => (key === NONE_KEY ? 'No grade' : (data.gradeById.get(key)?.label ?? '?'))}
            onOpen={(key) => drill({ gradeIds: [key] })}
          />
          <BreakdownTable
            title="By tag"
            note="A trade with several tags counts once under each of them, so these rows can add up to more than the total."
            unit={unit}
            groups={byTag}
            label={(key) => {
              const tag = data.tagById.get(key);
              return key === NONE_KEY ? 'No tags' : tag ? tagLabel(tag, data.categoryById) : '?';
            }}
            onOpen={(key) => drill({ tagIds: [key], tagMode: 'any' })}
          />
        </>
      )}
      <p className="muted small">
        {unit === 'points'
          ? 'Amounts are points per contract, before fees; wins and losses are judged in points. '
          : 'Amounts are dollars, net of fees. '}
        Only closed trades are counted. Win rate = wins ÷ closed trades (breakeven trades count as not winning). Profit
        factor = total won ÷ total lost. Expectancy = average P&L per trade. Streaks follow the order trades were closed; a breakeven
        trade ends a streak.
      </p>
      <p className="muted small">
        Sharpe, Sortino and Calmar use daily P&L (days with closed trades only) and a risk-free rate of 0, annualized with {TRADING_DAYS_PER_YEAR}{' '}
        trading days. Sharpe = average day ÷ standard deviation of days × √{TRADING_DAYS_PER_YEAR}. Sortino is the same but only counts
        losing days as risk. Calmar = average day × {TRADING_DAYS_PER_YEAR} ÷ max drawdown. The app doesn't know your account size, so these
        use P&L amounts rather than percentage returns: compare them between your own periods and setups, not with a fund's figures. They
        need at least 2 trading days.
      </p>
    </div>
  );
}

interface Tile {
  label: string;
  value: string;
  className?: string;
  sub?: string;
}

function Tiles({ s, unit }: { s: Stats; unit: Unit }) {
  const tiles: Tile[] = [
    {
      label: unit === 'points' ? 'P&L (pts)' : 'Net P&L',
      value: amount(s.net, unit),
      className: pnlClass(s.net),
      sub: unit === 'points' ? 'per contract, before fees' : `fees ${formatMoney(s.fees)}`,
    },
    {
      label: 'Trades',
      value: String(s.trades),
      sub: `${s.wins} won · ${s.losses} lost${s.breakeven ? ` · ${s.breakeven} even` : ''}${s.openTrades ? ` · ${s.openTrades} open` : ''}`,
    },
    { label: 'Win rate', value: pct(s.winRate) },
    { label: 'Profit factor', value: pf(s.profitFactor) },
    { label: 'Expectancy', value: amount(s.expectancy, unit), className: pnlClass(s.expectancy), sub: 'per trade' },
    { label: 'Average win', value: amount(s.avgWin, unit), sub: s.largestWin !== null ? `largest ${formatAmount(s.largestWin, unit)}` : undefined },
    { label: 'Average loss', value: amount(s.avgLoss, unit), sub: s.largestLoss !== null ? `largest ${formatAmount(s.largestLoss, unit)}` : undefined },
    { label: 'Average R', value: s.avgR === null ? '—' : `${s.avgR.toFixed(2)}R`, sub: `${s.rCount} trade${s.rCount === 1 ? '' : 's'} with a stop` },
  ];
  return <TileGrid tiles={tiles} />;
}

function TileGrid({ tiles }: { tiles: Tile[] }) {
  return (
    <div className="tiles">
      {tiles.map((t) => (
        <div key={t.label} className="card tile">
          <div className="stat-label">{t.label}</div>
          <div className={`stat-value ${t.className ?? ''}`}>{t.value}</div>
          {t.sub && <div className="stat-label">{t.sub}</div>}
        </div>
      ))}
    </div>
  );
}

interface BreakdownProps {
  title: string;
  note?: string;
  groups: Breakdown[];
  unit: Unit;
  label: (key: string) => string;
  /** Clicking a row (optional). */
  onOpen?: (key: string) => void;
}

function BreakdownTable({ title, note, groups, unit, label, onOpen }: BreakdownProps) {
  // Groups with only open trades have nothing to show.
  const shown = groups.filter((g) => g.stats.trades > 0);
  return (
    <section className="stack-tight">
      {title && <h2>{title}</h2>}
      {note && <p className="muted small">{note}</p>}
      <div className="table-scroll">
        <table className="table">
          <thead>
            <tr>
              <th></th>
              <th className="num">Trades</th>
              <th className="num">Win rate</th>
              <th className="num">{unit === 'points' ? 'P&L (pts)' : 'Net P&L'}</th>
              <th className="num">Avg win</th>
              <th className="num">Avg loss</th>
              <th className="num">Profit factor</th>
              <th className="num">Expectancy</th>
              <th className="num">Avg R</th>
            </tr>
          </thead>
          <tbody>
            {shown.map(({ key, stats: s }) => {
              const clickable = key !== NONE_KEY && !!onOpen;
              return (
                <tr key={key} className={clickable ? 'clickable' : ''} onClick={clickable ? () => onOpen(key) : undefined}>
                  <td className={clickable ? '' : 'muted'}>{label(key)}</td>
                  <td className="num">{s.trades}</td>
                  <td className="num">{pct(s.winRate)}</td>
                  <td className="num">
                    <strong className={pnlClass(s.net)}>{formatAmount(s.net, unit)}</strong>
                  </td>
                  <td className="num">{amount(s.avgWin, unit)}</td>
                  <td className="num">{amount(s.avgLoss, unit)}</td>
                  <td className="num">{pf(s.profitFactor)}</td>
                  <td className="num">
                    <span className={pnlClass(s.expectancy)}>{amount(s.expectancy, unit)}</span>
                  </td>
                  <td className="num">{s.avgR === null ? '—' : `${s.avgR.toFixed(2)}R`}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
