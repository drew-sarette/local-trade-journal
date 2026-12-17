/**
 * Pie cards with fixed slices: long vs short, and winners vs losers vs breakeven.
 * Same card as the tag breakdowns (PieBreakdown); only the slices differ.
 */
import type { TradeFilter } from '../../domain/filters';
import { pnlIn, type TradeRow, type Unit } from '../../domain/tradeRows';
import type { JournalData } from '../hooks';
import PieBreakdown, { type BreakdownSlice } from './PieBreakdown';

interface Props {
  data: JournalData;
  /** The trades matching the page's filter. */
  rows: TradeRow[];
  unit: Unit;
  openTrades: (filter: Partial<TradeFilter>) => void;
}

/** Shares are of closed trades; the slices' stats only count closed trades too. */
const closedOnly = (rows: TradeRow[]) => rows.filter((r) => r.trade.status === 'closed');

/** Only slices with trades in them. */
const nonEmpty = (slices: BreakdownSlice[]) => slices.filter((s) => s.count > 0);

export function DirectionBreakdown({ data, rows, unit, openTrades }: Props) {
  const closed = closedOnly(rows);
  const slices = nonEmpty(
    (['long', 'short'] as const).map((d) => {
      const inSlice = closed.filter((r) => r.trade.direction === d);
      return {
        key: d,
        name: d === 'long' ? 'Long' : 'Short',
        color: `var(--${d})`,
        count: inSlice.length,
        ring: 'outer' as const,
        rows: inSlice,
        filter: { direction: d },
      };
    }),
  );
  return (
    <PieBreakdown
      data={data}
      unit={unit}
      title="Long vs short"
      help="directionPie"
      slices={slices}
      total={closed.length}
      countLabel="trades"
      whole={{ name: 'All trades', rows: closed }}
      show={{ tags: true }}
      emptyText="No closed trades."
      openTrades={openTrades}
    />
  );
}

export function OutcomeBreakdown({ data, rows, unit, openTrades }: Props) {
  const closed = closedOnly(rows);
  // Judged in the chosen unit, like the stats (see stats.ts).
  const pnl = (r: TradeRow) => pnlIn(r, unit) ?? 0;
  const make = (key: string, name: string, color: string, test: (x: number) => boolean, filter?: Partial<TradeFilter>): BreakdownSlice => {
    const inSlice = closed.filter((r) => test(pnl(r)));
    return { key, name, color, count: inSlice.length, ring: 'outer', rows: inSlice, filter };
  };
  const slices = nonEmpty([
    make('win', 'Winners', 'var(--win)', (x) => x > 0, { outcome: 'win' }),
    make('loss', 'Losers', 'var(--loss)', (x) => x < 0, { outcome: 'loss' }),
    // There is no breakeven filter on the trades list, so no "View these trades" link.
    make('even', 'Breakeven', 'var(--muted)', (x) => x === 0),
  ]);
  return (
    <PieBreakdown
      data={data}
      unit={unit}
      title="Winners vs losers"
      help="outcomePie"
      slices={slices}
      total={closed.length}
      countLabel="trades"
      whole={{ name: 'All trades', rows: closed }}
      show={{ direction: true, tags: true }}
      brief
      emptyText="No closed trades."
      openTrades={openTrades}
    />
  );
}
