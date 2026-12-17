/**
 * Groupings for the Stats page breakdowns (day of week, duration, size, ...) and the
 * P&L histogram. Pure. Each grouping gives a trade's group key; stats.ts does the math.
 */
import { pnlIn, type TradeRow, type Unit } from './tradeRows';

// ---------- day of week ----------

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** 0 = Sunday … 6 = Saturday, from the trade's trading date (the Days page's date). */
export function weekdayOf(row: TradeRow): number {
  const [y, m, d] = row.trade.tradingDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

// ---------- duration ----------

/** Holding-time groups: up to `maxSec` (exclusive) seconds. */
export const DURATION_BUCKETS = [
  { key: '0', label: 'Under 1 min', maxSec: 60 },
  { key: '1', label: '1–5 min', maxSec: 5 * 60 },
  { key: '2', label: '5–15 min', maxSec: 15 * 60 },
  { key: '3', label: '15–60 min', maxSec: 60 * 60 },
  { key: '4', label: '1–4 hours', maxSec: 4 * 3600 },
  { key: '5', label: '4 hours or more', maxSec: Infinity },
];

/** The duration group of a closed trade; null while open. */
export function durationBucket(row: TradeRow): string | null {
  const sec = row.trade.durationSec;
  if (sec === null) return null;
  return DURATION_BUCKETS.find((b) => sec < b.maxSec)!.key;
}

// ---------- P&L histogram ----------

export interface HistogramBucket {
  /** Lower edge (inclusive) and upper edge (exclusive) of the bucket. */
  from: number;
  to: number;
  count: number;
  /** Sum of the P&L of the trades in the bucket. */
  net: number;
  /**
   * Set on the two catch-all buckets for rare extreme trades: "below" holds everything
   * under `to`, "above" everything from `from` up. Their other edge is the extreme P&L.
   */
  overflow?: 'below' | 'above';
}

/** Share of trades at each end that may go into a catch-all bucket when the range is too wide. */
const TAIL = 0.02;

/**
 * Closed trades counted per P&L range of `size` (e.g. $10: … [-10, 0), [0, 10), [10, 20) …).
 * Every bucket from the lowest to the highest is returned, empty ones too, so gaps show.
 * A breakeven trade (exactly 0) falls in [0, size).
 *
 * If that takes more than `maxBuckets` ranges (one huge trade can stretch it to hundreds),
 * the most extreme 2% of trades at each end go into one "below" and one "above" bucket,
 * so the ranges stay `size` wide for the bulk of the trades.
 */
export function pnlHistogram(rows: TradeRow[], unit: Unit, size: number, maxBuckets = Infinity): HistogramBucket[] {
  if (!(size > 0)) return [];
  const pnls = rows.map((r) => pnlIn(r, unit)).filter((p): p is number => p !== null);
  if (!pnls.length) return [];
  // Tiny epsilon: 20 / 10 must land in bucket 2, not 1.999… → 1.
  const keyOf = (pnl: number) => Math.floor(pnl / size + 1e-9);
  const sorted = [...pnls].sort((a, b) => a - b);
  let lo = keyOf(sorted[0]);
  let hi = keyOf(sorted[sorted.length - 1]);
  let below = false;
  let above = false;
  if (hi - lo + 1 > maxBuckets) {
    const cut = Math.floor(sorted.length * TAIL);
    const tailLo = keyOf(sorted[cut]);
    const tailHi = keyOf(sorted[sorted.length - 1 - cut]);
    below = tailLo > lo;
    above = tailHi < hi;
    lo = tailLo;
    hi = tailHi;
  }

  const round = (x: number) => Math.round(x * 1e6) / 1e6;
  const cents = (x: number) => Math.round(x * 100) / 100;
  const regular = new Map<number, { count: number; net: number }>();
  const under = { count: 0, net: 0 };
  const over = { count: 0, net: 0 };
  for (const pnl of pnls) {
    const k = keyOf(pnl);
    const c = below && k < lo ? under : above && k > hi ? over : (regular.get(k) ?? { count: 0, net: 0 });
    c.count++;
    c.net += pnl;
    if (c !== under && c !== over) regular.set(k, c);
  }

  const out: HistogramBucket[] = [];
  if (below) out.push({ from: round(sorted[0]), to: round(lo * size), count: under.count, net: cents(under.net), overflow: 'below' });
  for (let k = lo; k <= hi; k++) {
    const c = regular.get(k);
    out.push({ from: round(k * size), to: round((k + 1) * size), count: c?.count ?? 0, net: cents(c?.net ?? 0) });
  }
  if (above) out.push({ from: round((hi + 1) * size), to: round(sorted[sorted.length - 1]), count: over.count, net: cents(over.net), overflow: 'above' });
  return out;
}
