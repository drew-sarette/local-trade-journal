import { Link, useLocation, useNavigate } from 'react-router';
import { applyFilter, filterToParams, type TradeFilter } from '../../domain/filters';
import { breakdown, computeStats, NONE_KEY, type Breakdown, type Stats } from '../../domain/stats';
import FilterBar from '../components/FilterBar';
import { tagLabel } from '../components/TagChip';
import type { Unit } from '../../domain/tradeRows';
import { formatAmount, formatMoney, pnlClass } from '../format';
import { useJournalData, useTradeFilter, useUnit } from '../hooks';

const pct = (x: number | null) => (x === null ? '—' : `${Math.round(x * 100)}%`);
const pf = (x: number | null) => (x === null ? '—' : x === Infinity ? '∞' : x.toFixed(2));
const amount = (x: number | null, unit: Unit) => (x === null ? '—' : formatAmount(x, unit));

/** Stats for the trades matching the current filter (same URL filter as the trades list). */
export default function StatsPage() {
  const data = useJournalData();
  const [filter, setFilter] = useTradeFilter();
  const { search } = useLocation();
  const navigate = useNavigate();
  const [unit] = useUnit();

  if (!data) return <p className="muted">Loading…</p>;

  const rows = applyFilter(data.rows, filter, unit);
  const s = computeStats(rows, unit);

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
        factor = total won ÷ total lost. Expectancy = average P&L per trade.
      </p>
    </div>
  );
}

function Tiles({ s, unit }: { s: Stats; unit: Unit }) {
  const tiles: { label: string; value: string; className?: string; sub?: string }[] = [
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
  onOpen: (key: string) => void;
}

function BreakdownTable({ title, note, groups, unit, label, onOpen }: BreakdownProps) {
  // Groups with only open trades have nothing to show.
  const shown = groups.filter((g) => g.stats.trades > 0);
  return (
    <section className="stack-tight">
      <h2>{title}</h2>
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
              const clickable = key !== NONE_KEY;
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
