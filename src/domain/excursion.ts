/**
 * MAE / MFE from price bars of any size (10 seconds, 1 minute, 1 hour…). Pure.
 *
 * MAE (maximum adverse excursion): the furthest price moved AGAINST the trade, in points
 * per contract from the average entry price. MFE: the furthest it moved in the trade's
 * FAVOR. Both are >= 0.
 *
 * Approximation: a bar's high/low covers the whole bar, including the part before the entry
 * fill and after the exit fill. So values from bars can be a little larger than what the
 * trade really experienced; the smaller the bars, the closer they are.
 *
 * Gaps: TradingView leaves out bars in which nothing traded (common on second charts), so a
 * missing bar inside a trade is fine: price didn't trade there. A gap longer than
 * MAX_QUIET_MS (the daily break, a weekend, the edge of the file) means the bars don't know
 * what happened, and a trade across it is not covered.
 */
import type { Direction } from './types';

export interface BarLike {
  time: string; // bar open time, UTC ISO
  high: number;
  low: number;
}

/** Bars sorted by time, with when each starts and ends (ms). */
export interface BarSeries {
  bars: BarLike[];
  starts: number[];
  /** A bar ends at start + bar size, or earlier if the next bar starts sooner (monthly bars). */
  ends: number[];
}

/** A stretch without bars longer than this is missing data, not a quiet market. */
export const MAX_QUIET_MS = 30 * 60_000;

export function barSeries(bars: BarLike[], barMs: number): BarSeries {
  const sorted = [...bars].sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0));
  const starts = sorted.map((b) => Date.parse(b.time));
  const ends = starts.map((t, k) => (k + 1 < starts.length ? Math.min(t + barMs, starts[k + 1]) : t + barMs));
  return { bars: sorted, starts, ends };
}

/** Index of the last bar starting at or before `ms`, or -1. */
function lastStartAtOrBefore(starts: number[], ms: number): number {
  let lo = 0;
  let hi = starts.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (starts[mid] <= ms) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

/** Index of the bar `ms` falls in, or -1 (before the first bar, after the last, or in a gap). */
export function barIndexAt(series: BarSeries, ms: number): number {
  const k = lastStartAtOrBefore(series.starts, ms);
  return k >= 0 && ms < series.ends[k] ? k : -1;
}

/** "10-second", "1-minute", "4-hour", "1-day", "1-week", "1-month". */
export function barSizeLabel(seconds: number): string {
  const units: [number, string][] = [
    [86_400 * 7, 'week'],
    [86_400, 'day'],
    [3600, 'hour'],
    [60, 'minute'],
    [1, 'second'],
  ];
  if (seconds >= 86_400 * 28) return '1-month';
  for (const [size, name] of units) if (seconds >= size && seconds % size === 0) return `${seconds / size}-${name}`;
  return `${seconds}-second`;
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

/**
 * Compute MAE/MFE from the bars between entry and exit. Null if the bars don't cover the
 * trade: it starts before the first bar or ends after the last, or crosses a long gap.
 */
export function excursionFromBars(trade: ExcursionInput, series: BarSeries): Excursion | null {
  const { starts, ends, bars } = series;
  const entry = Date.parse(trade.entryTime);
  const exit = Date.parse(trade.exitTime);
  const i = lastStartAtOrBefore(starts, entry);
  if (i < 0) return null;
  let j = i;
  while (j < starts.length && ends[j] <= exit) j++;
  if (j === starts.length) return null; // the bars end before the exit
  for (let k = i; k < j; k++) if (starts[k + 1] - ends[k] > MAX_QUIET_MS) return null;
  if (entry - ends[i] > MAX_QUIET_MS) return null; // entered in a long gap after bar i

  let high = -Infinity;
  let low = Infinity;
  let used = 0;
  for (let k = i; k <= j; k++) {
    if (ends[k] <= entry || starts[k] > exit) continue; // a bar that ended before the entry
    high = Math.max(high, bars[k].high);
    low = Math.min(low, bars[k].low);
    used++;
  }
  if (!used) return null;
  const long = trade.direction === 'long';
  const adverse = long ? trade.avgEntry - low : high - trade.avgEntry;
  const favorable = long ? high - trade.avgEntry : trade.avgEntry - low;
  const clean = (x: number) => Math.max(0, Math.round(x * 1e6) / 1e6);
  return { maePoints: clean(adverse), mfePoints: clean(favorable), barsUsed: used };
}

export interface PriceCheck {
  /** True if at least one fill price lies outside the high–low range of its minute's bar. */
  mismatch: boolean;
  /** Bar midpoint − fill price for the worst fill (how far the bars are off), else null. */
  offset: number | null;
}

/**
 * Sanity check: every fill must have traded inside the range of the bar it falls in.
 * If not, the bars are for a different contract (e.g. TradingView's continuous "NQ1!" after
 * it rolled to the next month) or a different product, and MAE/MFE from them would be wrong.
 * `tolerance` (points) allows for tiny differences between related products (NQ vs MNQ).
 * Fills that fall outside every bar (in a gap) are not checked.
 */
export function checkFillPrices(fills: { time: string; price: number }[], series: BarSeries, tolerance: number): PriceCheck {
  let worst: number | null = null;
  for (const fill of fills) {
    const k = barIndexAt(series, Date.parse(fill.time));
    if (k < 0) continue;
    const bar = series.bars[k];
    if (fill.price < bar.low - tolerance || fill.price > bar.high + tolerance) {
      const offset = (bar.low + bar.high) / 2 - fill.price;
      if (worst === null || Math.abs(offset) > Math.abs(worst)) worst = offset;
    }
  }
  return { mismatch: worst !== null, offset: worst === null ? null : Math.round(worst * 100) / 100 };
}
