/** The fills of one trade, in order, with the running position after each. Pure. */
import type { Fill, Trade } from './types';

export interface TradeFillRow {
  fill: Fill;
  /** Contracts of this fill that belong to this trade (less than fill.qty if split by a reversal). */
  qty: number;
  role: 'entry' | 'exit';
  /** Signed position after this fill (+ long, − short). */
  positionAfter: number;
}

export function tradeFillRows(trade: Trade, fillsById: Map<string, Fill>): TradeFillRow[] {
  const sign = trade.direction === 'long' ? 1 : -1;
  let position = 0;
  const rows: TradeFillRow[] = [];
  // Allocations are stored in the order the fills happened.
  for (const a of trade.allocations) {
    const fill = fillsById.get(a.fillId);
    if (!fill) continue;
    position += (a.role === 'entry' ? 1 : -1) * sign * a.qty;
    rows.push({ fill, qty: a.qty, role: a.role, positionAfter: position });
  }
  return rows;
}
