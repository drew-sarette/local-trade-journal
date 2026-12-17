/**
 * A pie card on the Stats page: a pie of how the filtered trades split up (by tag, by
 * direction, by outcome…), a small legend, and a panel with the stats of the slice you
 * hover or click (or of the whole pie). The panel can also split the slice's trades into
 * long and short, and list its most used tags.
 *
 * The tag, direction and outcome cards all use this; they only decide the slices.
 */
import { useState, type ReactNode } from 'react';
import type { TradeFilter } from '../../domain/filters';
import { computeStats } from '../../domain/stats';
import { topTags } from '../../domain/tagShares';
import type { TradeRow, Unit } from '../../domain/tradeRows';
import { formatAmount, pnlClass } from '../format';
import type { JournalData } from '../hooks';
import { amount, pct, pf } from '../statFormat';
import DonutChart, { type PieSlice } from './DonutChart';
import InfoTip from './InfoTip';
import { tagLabel } from './TagChip';

/** A slice and the trades in it. */
export interface BreakdownSlice extends PieSlice {
  /** The trades the slice stands for (its stats are computed from these). */
  rows: TradeRow[];
  /** Added to the page's filter by "View these trades"; no link when absent. */
  filter?: Partial<TradeFilter>;
  /** Names of the tags combined into this slice. */
  folded?: string[];
}

/** Everything in the pie, shown when no slice is hovered or selected. */
export interface PieWhole {
  name: string;
  rows: TradeRow[];
  filter?: Partial<TradeFilter>;
}

interface Props {
  data: JournalData;
  unit: Unit;
  title: string;
  /** Stat id in statsCatalog.ts for the ⓘ. */
  help: string;
  /** Extra controls in the card's header (e.g. the tag group picker). */
  controls?: ReactNode;
  slices: BreakdownSlice[];
  total: number;
  /** What a slice's count counts: "trades", "tag uses". */
  countLabel: string;
  whole: PieWhole;
  /** Which extra sections the panel shows. */
  show: { direction?: boolean; tags?: boolean };
  /**
   * Only trades, total and average, with the tags and the long/short split first: for
   * slices whose win rate etc. say nothing new (all of "Losers" lost).
   */
  brief?: boolean;
  /** Shown instead of the pie when total is 0. */
  emptyText: string;
  note?: ReactNode;
  /** Open the trades list with this added to the filter. */
  openTrades: (filter: Partial<TradeFilter>) => void;
}

export default function PieBreakdown(props: Props) {
  const { title, help, controls, slices, total, countLabel, emptyText, note } = props;
  const [hover, setHover] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  // A selection that no longer exists (e.g. after changing the filter) is ignored.
  const selectedSlice = slices.find((s) => s.key === selected) ?? null;
  const active = hover ?? selectedSlice?.key ?? null;
  const activeSlice = slices.find((s) => s.key === active) ?? null;
  const toggle = (key: string) => setSelected(selectedSlice?.key === key ? null : key);

  return (
    <section className="card stack-tight pie-card">
      <div className="row spread">
        <h2 className="with-tip">
          {title} <InfoTip help={help} />
        </h2>
        {controls && <div className="row">{controls}</div>}
      </div>

      {total === 0 ? (
        <p className="muted small">{emptyText}</p>
      ) : (
        <>
          <div className="pie-card-body">
            <div className="pie-col">
              <DonutChart
                slices={slices}
                total={total}
                countLabel={countLabel}
                active={active}
                selected={selectedSlice?.key ?? null}
                onHover={setHover}
                onSelect={toggle}
              />
              <Legend slices={slices} total={total} active={active} selected={selectedSlice?.key ?? null} onHover={setHover} onSelect={toggle} />
            </div>
            <SlicePanel {...props} slice={activeSlice} pinned={!!selectedSlice && !hover} onClear={() => setSelected(null)} />
          </div>
          <p className="muted small">
            {note}
            {note ? ' ' : ''}Hover a slice for its stats; click to keep them shown.
          </p>
        </>
      )}
    </section>
  );
}

interface LegendProps {
  slices: BreakdownSlice[];
  total: number;
  active: string | null;
  selected: string | null;
  onHover: (key: string | null) => void;
  onSelect: (key: string) => void;
}

/** Names and shares of the slices; hovering or clicking a row works like the slice. */
function Legend({ slices, total, active, selected, onHover, onSelect }: LegendProps) {
  const grouped = slices.some((s) => s.ring === 'inner');
  return (
    <ul className="pie-legend">
      {slices.map((s) => (
        <li
          key={s.key}
          className={`${s.ring === 'inner' ? 'legend-group' : grouped ? 'legend-indent' : ''} ${s.key === active ? 'active' : ''} ${s.key === selected ? 'selected' : ''}`}
          tabIndex={0}
          role="button"
          aria-pressed={s.key === selected}
          onPointerEnter={() => onHover(s.key)}
          onPointerLeave={() => onHover(null)}
          onClick={() => onSelect(s.key)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onSelect(s.key);
            }
          }}
        >
          <span className="swatch" style={{ background: s.color }} />
          <span className="legend-name" title={s.folded?.join(', ')}>
            {s.name}
          </span>
          <span className="num muted">{pct(s.count / total)}</span>
        </li>
      ))}
    </ul>
  );
}

interface PanelProps extends Props {
  /** The hovered or selected slice; null shows the whole pie. */
  slice: BreakdownSlice | null;
  pinned: boolean;
  onClear: () => void;
}

/** Stats of the trades in one slice (or in the whole pie). */
function SlicePanel({ data, unit, slice, whole, total, countLabel, show, brief, pinned, onClear, openTrades }: PanelProps) {
  const rows = slice?.rows ?? whole.rows;
  const filter = slice ? slice.filter : whole.filter;
  const s = computeStats(rows, unit);
  const briefItems: { label: string; value: ReactNode; className?: string }[] = [
    { label: 'Trades', value: s.trades },
    { label: unit === 'points' ? 'P&L (pts)' : 'Net P&L', value: amount(s.net, unit), className: pnlClass(s.net) },
    { label: 'Average', value: amount(s.expectancy, unit), className: pnlClass(s.expectancy) },
  ];
  const fullItems: { label: string; value: ReactNode; className?: string }[] = [
    {
      label: 'Trades',
      value: (
        <>
          {s.trades}{' '}
          <span className="muted small">
            ({s.wins} won · {s.losses} lost)
          </span>
        </>
      ),
    },
    { label: 'Win rate', value: pct(s.winRate) },
    { label: unit === 'points' ? 'P&L (pts)' : 'Net P&L', value: amount(s.net, unit), className: pnlClass(s.net) },
    { label: 'Expectancy', value: amount(s.expectancy, unit), className: pnlClass(s.expectancy) },
    { label: 'Profit factor', value: pf(s.profitFactor) },
    { label: 'Avg win', value: amount(s.avgWin, unit) },
    { label: 'Avg loss', value: amount(s.avgLoss, unit) },
  ];

  return (
    <div className="slice-panel" aria-live="polite">
      <div className="row tight">
        {slice && <span className="swatch" style={{ background: slice.color }} />}
        <strong>{slice?.name ?? whole.name}</strong>
      </div>
      <div className="muted small">
        {slice ? `${slice.count} of ${total} ${countLabel} · ${pct(slice.count / total)}` : `${total} ${countLabel}`}
      </div>
      {slice?.folded && <div className="muted small">{slice.folded.join(', ')}</div>}

      <dl className={`mini-stats ${brief ? 'brief' : ''}`}>
        {(brief ? briefItems : fullItems).map((item) => (
          <div key={item.label}>
            <dt>{item.label}</dt>
            <dd className={item.className}>{item.value}</dd>
          </div>
        ))}
      </dl>

      {brief && show.tags && <TopTags data={data} rows={rows} />}
      {show.direction && <DirectionSplit rows={rows} unit={unit} />}
      {!brief && show.tags && <TopTags data={data} rows={rows} />}

      <div className="row">
        {filter && (
          <button type="button" className="link" onClick={() => openTrades(filter)}>
            View these trades →
          </button>
        )}
        {pinned && (
          <button type="button" className="link muted" onClick={onClear}>
            Show all
          </button>
        )}
      </div>
    </div>
  );
}

/** Long and short trades of a set, side by side. */
function DirectionSplit({ rows, unit }: { rows: TradeRow[]; unit: Unit }) {
  const sides = (['long', 'short'] as const).map((d) => ({ d, s: computeStats(rows.filter((r) => r.trade.direction === d), unit) }));
  if (sides.every((x) => x.s.trades === 0)) return null;
  return (
    <table className="table compact panel-table">
      <thead>
        <tr>
          <th></th>
          <th className="num">Trades</th>
          <th className="num">Win rate</th>
          <th className="num">{unit === 'points' ? 'P&L (pts)' : 'Net P&L'}</th>
        </tr>
      </thead>
      <tbody>
        {sides.map(({ d, s }) => (
          <tr key={d}>
            <td>
              <span className="row tight">
                <span className="swatch" style={{ background: `var(--${d})` }} />
                {d === 'long' ? 'Long' : 'Short'}
              </span>
            </td>
            <td className="num">{s.trades}</td>
            <td className="num">{pct(s.winRate)}</td>
            <td className="num">
              <span className={pnlClass(s.net)}>{s.trades ? formatAmount(s.net, unit) : '—'}</span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The most used tags in a set of trades, with how many (and what share) of its trades have each. */
function TopTags({ data, rows }: { data: JournalData; rows: TradeRow[] }) {
  const top = topTags(rows, new Set(data.tagById.keys()));
  return (
    <div className="stack-tight top-tags">
      <div className="mini-heading">Most common tags</div>
      {top.length === 0 ? (
        <span className="muted small">No tags on these trades.</span>
      ) : (
        <ul>
          {top.map(({ id, count }) => {
            const tag = data.tagById.get(id)!;
            return (
              <li key={id}>
                <span className="swatch" style={{ background: tag.color }} />
                <span>{tagLabel(tag, data.categoryById)}</span>
                <span className="num muted">
                  {count} · {pct(count / rows.length)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
