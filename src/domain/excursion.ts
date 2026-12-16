/**
 * MAE / MFE from 1-minute bars. Pure.
 *
 * MAE (maximum adverse excursion): the furthest price moved AGAINST the trade, in points
 * per contract from the average entry price. MFE: the furthest it moved in the trade's
 * FAVOR. Both are >= 0.
 *
 * Approximation: a 1-minute bar's high/low covers the whole minute, including the part
 * before the entry fill and after the exit fill. So values from bars can be a little
 * larger than what the trade really experienced.
 */
import type { Direction } from './types';

export interface BarLike {
  time: string; // bar open time, UTC ISO
  high: number;
  low: number;
}

export interface ExcursionInput {
  direction: Direction;
  avgEntry: number;
  entryTime: string;
  exitTime: string;
}

export interface Excursion {
  maePoints: number;
  mfePoints: number;
  barsUsed: number;
}

const MINUTE = 60_000;
const minuteStart = (iso: string) => Math.floor(Date.parse(iso) / MINUTE) * MINUTE;

/**
 * Compute MAE/MFE from bars (any order). Returns null if the bars don't cover the trade,
 * i.e. the bar for the entry minute or for the exit minute is missing.
 */
export function excursionFromBars(trade: ExcursionInput, bars: BarLike[]): Excursion | null {
  const from = minuteStart(trade.entryTime);
  const to = minuteStart(trade.exitTime);
  const inside = bars.filter((b) => {
    const t = Date.parse(b.time);
    return t >= from && t <= to;
  });
  const times = new Set(inside.map((b) => Date.parse(b.time)));
  if (!times.has(from) || !times.has(to)) return null;

  const high = Math.max(...inside.map((b) => b.high));
  const low = Math.min(...inside.map((b) => b.low));
  const long = trade.direction === 'long';
  const adverse = long ? trade.avgEntry - low : high - trade.avgEntry;
  const favorable = long ? high - trade.avgEntry : trade.avgEntry - low;
  const clean = (x: number) => Math.max(0, Math.round(x * 1e6) / 1e6);
  return { maePoints: clean(adverse), mfePoints: clean(favorable), barsUsed: inside.length };
}

export interface PriceCheck {
  /** True if at least one fill price lies outside the high–low range of its minute's bar. */
  mismatch: boolean;
  /** Bar midpoint − fill price for the worst fill (how far the bars are off), else null. */
  offset: number | null;
}

/**
 * Sanity check: every fill must have traded inside the range of the bar for its minute.
 * If not, the bars are for a different contract (e.g. TradingView's continuous "NQ1!" after
 * it rolled to the next month) or a different product, and MAE/MFE from them would be wrong.
 * `tolerance` (points) allows for tiny differences between related products (NQ vs MNQ).
 * Fills whose minute has no bar are not checked.
 */
export function checkFillPrices(
  fills: { time: string; price: number }[],
  barsByMinute: Map<number, BarLike>,
  tolerance: number,
): PriceCheck {
  let worst: number | null = null;
  for (const fill of fills) {
    const bar = barsByMinute.get(Math.floor(Date.parse(fill.time) / MINUTE) * MINUTE);
    if (!bar) continue;
    if (fill.price < bar.low - tolerance || fill.price > bar.high + tolerance) {
      const offset = (bar.low + bar.high) / 2 - fill.price;
      if (worst === null || Math.abs(offset) > Math.abs(worst)) worst = offset;
    }
  }
  return { mismatch: worst !== null, offset: worst === null ? null : Math.round(worst * 100) / 100 };
}
