import { useMemo, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { instrumentOf } from '../../domain/contracts';
import { applyFilter, filterToParams, type TradeFilter } from '../../domain/filters';
import { dailyPnl, entryHour, equityCurve, maxDrawdown, maxRunup, riskRatios, streaks } from '../../domain/performance';
import { breakdown, breakevenWinRate, computeStats, NONE_KEY, payoffRatio, type Breakdown, type Stats } from '../../domain/stats';
import { DURATION_BUCKETS, durationBucket, pnlHistogram, WEEKDAYS, weekdayOf } from '../../domain/reports';
import type { TradeRow } from '../../domain/tradeRows';
import { EquityChart, HistogramChart, HourChart } from '../components/charts';
import FilterBar from '../components/FilterBar';
import InfoTip from '../components/InfoTip';
import StatsDisplaySettings from '../components/StatsDisplaySettings';
import { DirectionBreakdown, OutcomeBreakdown } from '../components/FixedPies';
import TagBreakdowns from '../components/TagBreakdown';
import ScatterPlots from '../components/ScatterPlots';
import type { Unit } from '../../domain/tradeRows';
import { formatAmount, formatMoney, pnlClass } from '../format';
import { useJournalData, useSettings, useTradeFilter, useUnit, type JournalData } from '../hooks';
import { helpFor, STATS } from '../statsCatalog';
import { amount, hourLabel, pct, pf, ratio } from '../statFormat';
import Highlights from '../components/Highlights';
import ProcessStats from '../components/ProcessStats';
import StatsLayout from '../components/StatsLayout';
import Breadcrumbs from '../components/Breadcrumbs';
import MenuLink from '../components/MenuLink';
import StatTile from '../components/StatTile';
import Scorecard from '../components/Scorecard';
import CoachPanel from '../components/CoachPanel';
import { usePageQuickAction } from '../components/QuickActions';

const capitalize = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
/** "1 win", "7 wins", "1 loss", "4 losses". */
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Stats for the trades matching the current filter (same URL filter as the trades list). */
export default function StatsPage() {
  const data = useJournalData();
  const [filter, setFilter] = useTradeFilter();
  const { search } = useLocation();
  const navigate = useNavigate();
  const [unit] = useUnit();
  const settings = useSettings();
  const tz = settings.displayTimeZone;
  const hidden = new Set(settings.statsHidden);
  const shown = (id: string) => !hidden.has(id);

  // Cached on the data, filter and unit: changing which stats are shown, or a tab, doesn't redo them.
  const calc = useMemo(() => {
    if (!data) return null;
    const rows = applyFilter(data.rows, filter, unit, tz);
    // Over time: equity curve, drawdown/run-up, streaks, risk ratios.
    const curve = equityCurve(rows, unit);
    const drawdown = maxDrawdown(curve);
    return {
      rows,
      s: computeStats(rows, unit),
      curve,
      drawdown,
      runup: maxRunup(curve),
      risk: riskRatios(
        dailyPnl(rows, unit).map((d) => d.pnl),
        drawdown?.amount ?? null,
      ),
      streak: streaks(curve),
    };
  }, [data, filter, unit, tz]);

  // The AI coach, in the quick actions button: it gets the trades on this page.
  usePageQuickAction(
    data && calc
      ? {
          icon: '✦',
          label: 'AI coach',
          panel: (close) => <CoachPanel data={data} rows={calc.rows} filter={filter} unit={unit} tz={tz} onClose={close} />,
        }
      : null,
  );

  if (!data || !calc) return <p className="muted">Loading…</p>;
  const { rows, s, curve, drawdown, runup, risk, streak } = calc;

  const headline = headlineTiles(s, unit, drawdown?.amount ?? 0).filter((t) => shown(t.id));
  const riskTiles: Tile[] = [
    {
      id: 'streaks',
      label: 'Longest streaks',
      value: (
        <>
          <span className="win">{plural(streak.longestWin, 'win')}</span> · <span className="loss">{plural(streak.longestLoss, 'loss', 'losses')}</span>
        </>
      ),
      sub: `in a row · ${
        streak.current === 0
          ? 'last trade was breakeven'
          : `now ${streak.current > 0 ? plural(streak.current, 'win') : plural(-streak.current, 'loss', 'losses')} in a row`
      }`,
    },
    { id: 'maxRunup', label: 'Max run-up', value: amount(runup?.amount ?? 0, unit), className: runup?.amount ? 'win' : '', sub: 'largest rise from a low' },
    { id: 'avgR', label: 'Average R', value: s.avgR === null ? '—' : `${s.avgR.toFixed(2)}R`, sub: `${s.rCount} trade${s.rCount === 1 ? '' : 's'} with a stop` },
    { id: 'sharpe', label: 'Sharpe ratio', value: ratio(risk.sharpe), sub: `annualized, ${risk.days} trading day${risk.days === 1 ? '' : 's'}` },
    { id: 'sortino', label: 'Sortino ratio', value: ratio(risk.sortino), sub: risk.days >= 2 && risk.sortino === null ? 'no losing days' : 'annualized, losing days only' },
    { id: 'calmar', label: 'Calmar ratio', value: ratio(risk.calmar), sub: 'yearly P&L ÷ max drawdown' },
  ].filter((t) => shown(t.id));
  const nothingShown = STATS.every((st) => hidden.has(st.id));
  // Open the trades list with this added to the filter.
  const drill = (extra: Partial<TradeFilter>) => navigate(`/trades?${filterToParams({ ...filter, ...extra }).toString()}`);

  const pies = ['byTag', 'directionPie', 'outcomePie'].some(shown);
  const tabs = STATS.some((st) => st.group === 'breakdowns' && shown(st.id));

  return (
    <StatsLayout
      title="Trade stats"
      unit={unit}
      above={<Breadcrumbs />}
      links={
        <>
          {/* Day stats keeps only the day tags of the filter. */}
          <MenuLink to={`/days/stats${search}`} sameFilters />
          <MenuLink to={`/trades${search}`} sameFilters />
        </>
      }
      sidebar={
        <>
          <FilterBar data={data} filter={filter} onChange={setFilter} />
          <details className="stats-choose">
            <summary>Choose stats</summary>
            <StatsDisplaySettings />
          </details>
        </>
      }
      footnote="Only closed trades are counted. Hover or tap ⓘ for what a stat means and how it is calculated."
    >
      {s.trades === 0 ? (
        <p className="muted">No closed trades match these filters.</p>
      ) : nothingShown ? (
        <p className="muted">All stats are hidden. Use “Choose stats” to pick some.</p>
      ) : (
        <>
          {/* How am I doing? */}
          {headline.length > 0 && <TileGrid tiles={headline} />}
          {(shown('scorecard') || shown('afterStreak')) && <Scorecard rows={rows} measures={shown('scorecard')} streaks={shown('afterStreak')} />}
          {shown('highlights') && <Highlights data={data} rows={rows} unit={unit} tz={tz} />}
          {shown('equity') && (
            <section className="stack-tight">
              <h2 className="with-tip">
                Equity curve <InfoTip help="equity" />
              </h2>
              <div className="card">
                <EquityChart curve={curve} drawdown={drawdown} unit={unit} timeZone={tz} />
              </div>
            </section>
          )}

          {/* Did you follow your playbook? */}
          <ProcessStats data={data} rows={rows} unit={unit} shown={shown} drill={drill} />

          {/* Where does it come from? */}
          {(pies || tabs) && (
            <section className="stack">
              <h2 className="section-title">Where your P&L comes from</h2>
              {pies && (
                <div className="pie-grid">
                  {shown('byTag') && <TagBreakdowns data={data} rows={rows} unit={unit} configs={settings.tagBreakdowns} openTrades={drill} />}
                  {shown('directionPie') && <DirectionBreakdown data={data} rows={rows} unit={unit} openTrades={drill} />}
                  {shown('outcomePie') && <OutcomeBreakdown data={data} rows={rows} unit={unit} openTrades={drill} />}
                </div>
              )}
              <Breakdowns data={data} rows={rows} unit={unit} tz={tz} shown={shown} drill={drill} />
            </section>
          )}

          {/* How do two things go together? */}
          {shown('scatter') && (
            <section className="stack">
              <h2 className="section-title">Scatter plots</h2>
              <div className="pie-grid">
                <ScatterPlots rows={rows} unit={unit} timeZone={tz} configs={settings.scatterPlots} />
              </div>
            </section>
          )}

          {/* How bumpy is it? */}
          {(shown('histogram') || riskTiles.length > 0) && (
            <section className="stack">
              <h2 className="section-title">Consistency and risk</h2>
              {riskTiles.length > 0 && <TileGrid tiles={riskTiles} />}
              {shown('histogram') && <PnlDistribution rows={rows} unit={unit} />}
            </section>
          )}
        </>
      )}
    </StatsLayout>
  );
}

const BREAKDOWN_TAB_KEY = 'tj.stats.breakdown';

interface BreakdownsProps {
  data: JournalData;
  rows: TradeRow[];
  unit: Unit;
  tz: string;
  shown: (id: string) => boolean;
  /** Open the trades list with this added to the filter. */
  drill: (extra: Partial<TradeFilter>) => void;
}

interface BreakdownTab {
  id: string;
  groups: Breakdown[];
  label: (key: string) => ReactNode;
  onOpen?: (key: string) => void;
  /** Shown above the table. */
  extra?: ReactNode;
}

/** One card with a tab per breakdown (by playbook, by tag, by hour…). */
function Breakdowns({ data, rows, unit, tz, shown, drill }: BreakdownsProps) {
  const [stored, setStored] = useState(() => localStorage.getItem(BREAKDOWN_TAB_KEY));
  const closed = rows.filter((r) => r.trade.status === 'closed');
  // These are shown in their natural order (Sunday first, shortest first…), not by P&L.
  const byKeyNumber = (a: Breakdown, b: Breakdown) => Number(a.key) - Number(b.key);
  // Grades are shown in scale order (A+ first), not by P&L.
  const gradeOrder = (key: string) => data.gradeById.get(key)?.sortOrder ?? Number.MAX_SAFE_INTEGER;

  // Each tab is only computed when it is the one being shown.
  const tabs: Record<string, () => BreakdownTab> = {
    byPlaybook: () => ({
      id: 'byPlaybook',
      groups: breakdown(rows, (r) => (r.playbookId ? [r.playbookId] : []), unit),
      label: (key) => (key === NONE_KEY ? 'No playbook' : (data.playbookById.get(key)?.name ?? '?')),
      onOpen: (key) => drill({ playbookIds: [key] }),
    }),
    byGrade: () => ({
      id: 'byGrade',
      groups: breakdown(rows, (r) => (r.gradeId ? [r.gradeId] : []), unit).sort((a, b) => gradeOrder(a.key) - gradeOrder(b.key)),
      label: (key) => (key === NONE_KEY ? 'No grade' : (data.gradeById.get(key)?.label ?? '?')),
      onOpen: (key) => drill({ gradeIds: [key] }),
    }),
    byHour: () => {
      const groups = breakdown(closed, (r) => [String(entryHour(r, tz))], unit).sort(byKeyNumber);
      return {
        id: 'byHour',
        groups,
        label: (key) => hourLabel(Number(key)),
        extra: (
          <>
            <p className="muted small">By the hour the trade was entered ({tz}).</p>
            <HourChart buckets={groups.map((g) => ({ hour: Number(g.key), stats: g.stats }))} unit={unit} />
          </>
        ),
      };
    },
    byWeekday: () => ({
      id: 'byWeekday',
      groups: breakdown(closed, (r) => [String(weekdayOf(r))], unit).sort(byKeyNumber),
      label: (key) => WEEKDAYS[Number(key)],
    }),
    byDuration: () => ({
      id: 'byDuration',
      groups: breakdown(closed, (r) => [durationBucket(r)!], unit).sort(byKeyNumber),
      label: (key) => DURATION_BUCKETS[Number(key)].label,
    }),
    byContract: () => ({
      id: 'byContract',
      groups: breakdown(rows, (r) => [instrumentOf(r.trade.root)], unit),
      label: (key) => key,
      onOpen: (key) => drill({ instruments: [key] }),
    }),
    bySize: () => ({
      id: 'bySize',
      groups: breakdown(closed, (r) => [String(r.trade.maxPosition)], unit).sort(byKeyNumber),
      label: (key) => `${key} contract${key === '1' ? '' : 's'}`,
    }),
  };

  const ids = STATS.filter((st) => st.group === 'breakdowns' && shown(st.id)).map((st) => st.id);
  if (!ids.length) return null;
  const current = stored && ids.includes(stored) ? stored : ids[0];
  const tab = tabs[current]();
  const pick = (id: string) => {
    setStored(id);
    localStorage.setItem(BREAKDOWN_TAB_KEY, id);
  };

  return (
    <section className="stack-tight">
      <div className="tabs" role="tablist">
        {ids.map((id) => (
          <button key={id} type="button" role="tab" aria-selected={id === current} className={id === current ? 'selected' : ''} onClick={() => pick(id)}>
            {capitalize(helpFor(id).title.replace(/^By /, ''))}
          </button>
        ))}
      </div>
      <div className="card stack-tight" role="tabpanel">
        <p className="muted small with-tip">
          {helpFor(current).text} <InfoTip help={current} />
        </p>
        {tab.extra}
        <BreakdownTable groups={tab.groups} unit={unit} label={tab.label} onOpen={tab.onOpen} />
      </div>
    </section>
  );
}

/** Past this many ranges, the most extreme trades are grouped at the ends (see pnlHistogram). */
const MAX_BUCKETS = 150;
/** Even after grouping the extremes, more ranges than this would make bars too thin to read. */
const MAX_DRAWN = 400;

/** Histogram of trades by P&L, with an adjustable range size. */
function PnlDistribution({ rows, unit }: { rows: TradeRow[]; unit: Unit }) {
  // One size per unit: $10 for dollars, 1 point for points.
  const [sizes, setSizes] = useState<Record<Unit, number>>({ dollars: 10, points: 1 });
  const size = sizes[unit];
  const buckets = pnlHistogram(rows, unit, size, MAX_BUCKETS);
  const tooMany = buckets.length > MAX_DRAWN;
  const grouped = buckets.some((b) => b.overflow);
  const sizeText = unit === 'dollars' ? `$${size}` : `${size}-point`;

  return (
    <section className="stack-tight">
      <div className="row spread">
        <h2 className="with-tip">
          Trades by P&L <InfoTip help="histogram" />
        </h2>
        <label className="row small">
          Range size {unit === 'dollars' ? '($)' : '(points)'}
          <input
            type="number"
            className="narrow"
            min={unit === 'dollars' ? 1 : 0.25}
            step={unit === 'dollars' ? 5 : 0.25}
            value={size}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (v > 0) setSizes({ ...sizes, [unit]: v });
            }}
          />
        </label>
      </div>
      <p className="muted small">
        Closed trades per {sizeText} range.
        {grouped && ' A few unusually large wins or losses are grouped into one bar at each end, so they don’t squeeze the rest of the chart.'}
      </p>
      <div className="card">
        {tooMany ? (
          <p className="muted small">That makes {buckets.length} ranges, too many to draw. Use a larger range size.</p>
        ) : (
          <HistogramChart buckets={buckets} unit={unit} />
        )}
      </div>
    </section>
  );
}

interface Tile {
  /** Stat id in statsCatalog.ts (for the ⓘ help and the show/hide setting). */
  id: string;
  label: string;
  value: ReactNode;
  className?: string;
  sub?: string;
}

/** The tiles at the top: how am I doing? */
function headlineTiles(s: Stats, unit: Unit, drawdown: number): Tile[] {
  const payoff = payoffRatio(s);
  const need = breakevenWinRate(payoff);
  const counts = `${s.wins} won · ${s.losses} lost${s.breakeven ? ` · ${s.breakeven} even` : ''}${s.openTrades ? ` · ${s.openTrades} open` : ''}`;
  return [
    { id: 'net', label: 'Net P&L', value: amount(s.net, unit), className: pnlClass(s.net), sub: `${s.trades} trade${s.trades === 1 ? '' : 's'}${unit === 'dollars' ? ` · fees ${formatMoney(s.fees)}` : ''}` },
    { id: 'winRate', label: 'Win rate', value: pct(s.winRate), sub: counts },
    {
      id: 'payoff',
      label: 'Payoff',
      value: payoff === null ? '—' : payoff === Infinity ? 'no losses' : `${payoff.toFixed(2)}×`,
      sub:
        `${amount(s.avgWin, unit)} / ${amount(s.avgLoss, unit)}` +
        (need !== null && payoff !== Infinity ? ` · need ${pct(need)} to break even` : ''),
      // Red when the win rate is below what this payoff needs.
      className: need !== null && s.winRate !== null && payoff !== Infinity ? (s.winRate >= need ? 'win' : 'loss') : '',
    },
    { id: 'expectancy', label: 'Expectancy', value: amount(s.expectancy, unit), className: pnlClass(s.expectancy), sub: `per trade · profit factor ${pf(s.profitFactor)}` },
    {
      id: 'maxDrawdown',
      label: 'Max drawdown',
      value: drawdown ? formatAmount(-drawdown, unit) : amount(0, unit),
      className: drawdown ? 'loss' : '',
      sub: 'largest drop from a high',
    },
  ];
}

function TileGrid({ tiles }: { tiles: Tile[] }) {
  return (
    <div className="tiles">
      {tiles.map((t) => (
        <StatTile key={t.id} help={t.id} label={t.label} value={t.value} valueClass={t.className} sub={t.sub} />
      ))}
    </div>
  );
}

interface BreakdownProps {
  groups: Breakdown[];
  unit: Unit;
  label: (key: string) => ReactNode;
  /** Clicking a row (optional). */
  onOpen?: (key: string) => void;
}

/** Column headers of a breakdown table, with the stat whose help explains them. */
const COLUMNS: { id: string; title: (unit: Unit) => string }[] = [
  { id: 'trades', title: () => 'Trades' },
  { id: 'winRate', title: () => 'Win rate' },
  { id: 'net', title: (unit) => (unit === 'points' ? 'P&L (pts)' : 'Net P&L') },
  { id: 'expectancy', title: () => 'Expectancy' },
];

function BreakdownTable({ groups, unit, label, onOpen }: BreakdownProps) {
  // Groups with only open trades have nothing to show.
  const shown = groups.filter((g) => g.stats.trades > 0);
  if (!shown.length) return <p className="muted small">No closed trades to group.</p>;
  // Net P&L bars are scaled to the biggest win or loss of a group.
  const biggest = Math.max(...shown.map((g) => Math.abs(g.stats.net)), 1e-9);
  return (
    <div className="table-scroll">
      <table className="table breakdown-table">
        <thead>
          <tr>
            <th></th>
            {COLUMNS.map((c) => (
              <th key={c.id} className="num">
                <span className="with-tip">
                  {c.title(unit)} <InfoTip help={c.id} />
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.map(({ key, stats: s }) => {
            const clickable = key !== NONE_KEY && !!onOpen;
            // The rest of the stats, on hover.
            const more = [
              `Avg win ${amount(s.avgWin, unit)}`,
              `Avg loss ${amount(s.avgLoss, unit)}`,
              `Profit factor ${pf(s.profitFactor)}`,
              s.avgR !== null ? `Avg R ${s.avgR.toFixed(2)}R` : null,
            ]
              .filter(Boolean)
              .join(' · ');
            return (
              <tr key={key} className={clickable ? 'clickable' : ''} onClick={clickable ? () => onOpen(key) : undefined} title={more}>
                <td className={clickable ? '' : 'muted'}>{label(key)}</td>
                <td className="num">{s.trades}</td>
                <td className="num">{pct(s.winRate)}</td>
                <td className="num">
                  <span className="net-cell">
                    <span className="net-bar-track" aria-hidden="true">
                      <span className={`net-bar ${s.net < 0 ? 'neg' : 'pos'}`} style={{ width: `${(Math.abs(s.net) / biggest) * 100}%` }} />
                    </span>
                    <strong className={pnlClass(s.net)}>{formatAmount(s.net, unit)}</strong>
                  </span>
                </td>
                <td className="num">
                  <span className={pnlClass(s.expectancy)}>{amount(s.expectancy, unit)}</span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
