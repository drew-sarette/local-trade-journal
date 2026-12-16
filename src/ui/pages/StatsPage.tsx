import { Link, useLocation, useNavigate } from 'react-router';
import { applyFilter, filterToParams, type TradeFilter } from '../../domain/filters';
import { breakdown, computeStats, NONE_KEY, type Breakdown, type Stats } from '../../domain/stats';
import FilterBar from '../components/FilterBar';
import { tagLabel } from '../components/TagChip';
import { formatMoney, pnlClass } from '../format';
import { useJournalData, useTradeFilter } from '../hooks';

const pct = (x: number | null) => (x === null ? '—' : `${Math.round(x * 100)}%`);
const pf = (x: number | null) => (x === null ? '—' : x === Infinity ? '∞' : x.toFixed(2));
const money = (x: number | null) => (x === null ? '—' : formatMoney(x));

/** Stats for the trades matching the current filter (same URL filter as the trades list). */
export default function StatsPage() {
  const data = useJournalData();
  const [filter, setFilter] = useTradeFilter();
  const { search } = useLocation();
  const navigate = useNavigate();

  if (!data) return <p className="muted">Loading…</p>;

  const rows = applyFilter(data.rows, filter);
  const s = computeStats(rows);

  // Clicking a breakdown row opens the trades list with that group added to the filter.
  const drill = (extra: Partial<TradeFilter>) => navigate(`/trades?${filterToParams({ ...filter, ...extra }).toString()}`);

  const bySetup = breakdown(rows, (r) => (r.setupId ? [r.setupId] : []));
  // Grades are shown in scale order (A+ first), not by P&L.
  const gradeOrder = (key: string) => data.gradeById.get(key)?.sortOrder ?? Number.MAX_SAFE_INTEGER;
  const byGrade = breakdown(rows, (r) => (r.gradeId ? [r.gradeId] : [])).sort((a, b) => gradeOrder(a.key) - gradeOrder(b.key));
  const byTag = breakdown(rows, (r) => r.tagIds);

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
          <Tiles s={s} />
          <BreakdownTable
            title="By setup"
            groups={bySetup}
            label={(key) => (key === NONE_KEY ? 'No setup' : (data.setupById.get(key)?.name ?? '?'))}
            onOpen={(key) => drill({ setupIds: [key] })}
          />
          <BreakdownTable
            title="By grade"
            groups={byGrade}
            label={(key) => (key === NONE_KEY ? 'No grade' : (data.gradeById.get(key)?.label ?? '?'))}
            onOpen={(key) => drill({ gradeIds: [key] })}
          />
          <BreakdownTable
            title="By tag"
            note="A trade with several tags counts once under each of them, so these rows can add up to more than the total."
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
        All amounts are net of fees. Only closed trades are counted. Win rate = wins ÷ closed trades (breakeven trades count
        as not winning). Profit factor = total won ÷ total lost. Expectancy = average net P&L per trade.
      </p>
    </div>
  );
}

function Tiles({ s }: { s: Stats }) {
  const tiles: { label: string; value: string; className?: string; sub?: string }[] = [
    { label: 'Net P&L', value: money(s.net), className: pnlClass(s.net), sub: `fees ${formatMoney(s.fees)}` },
    {
      label: 'Trades',
      value: String(s.trades),
      sub: `${s.wins} won · ${s.losses} lost${s.breakeven ? ` · ${s.breakeven} even` : ''}${s.openTrades ? ` · ${s.openTrades} open` : ''}`,
    },
    { label: 'Win rate', value: pct(s.winRate) },
    { label: 'Profit factor', value: pf(s.profitFactor) },
    { label: 'Expectancy', value: money(s.expectancy), className: pnlClass(s.expectancy), sub: 'per trade' },
    { label: 'Average win', value: money(s.avgWin), sub: s.largestWin !== null ? `largest ${formatMoney(s.largestWin)}` : undefined },
    { label: 'Average loss', value: money(s.avgLoss), sub: s.largestLoss !== null ? `largest ${formatMoney(s.largestLoss)}` : undefined },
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
  label: (key: string) => string;
  onOpen: (key: string) => void;
}

function BreakdownTable({ title, note, groups, label, onOpen }: BreakdownProps) {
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
              <th className="num">Net P&L</th>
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
                    <strong className={pnlClass(s.net)}>{formatMoney(s.net)}</strong>
                  </td>
                  <td className="num">{money(s.avgWin)}</td>
                  <td className="num">{money(s.avgLoss)}</td>
                  <td className="num">{pf(s.profitFactor)}</td>
                  <td className="num">
                    <span className={pnlClass(s.expectancy)}>{money(s.expectancy)}</span>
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
