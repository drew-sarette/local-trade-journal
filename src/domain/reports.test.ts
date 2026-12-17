import { describe, expect, it } from 'vitest';
import { durationBucket, pnlHistogram, weekdayOf } from './reports';
import type { TradeRow } from './tradeRows';

const row = (pnl: number | null, extra: Record<string, unknown> = {}): TradeRow =>
  ({ trade: { pnlNet: pnl, pnlPoints: pnl, tradingDate: '2026-12-16', durationSec: pnl === null ? null : 90, ...extra } }) as unknown as TradeRow;

describe('weekdayOf', () => {
  it('uses the trading date', () => {
    expect(weekdayOf(row(1))).toBe(3); // Wed
    expect(weekdayOf(row(1, { tradingDate: '2026-12-13' }))).toBe(0); // Sun
  });
});

describe('durationBucket', () => {
  it('groups by holding time; open trades have none', () => {
    expect(durationBucket(row(1, { durationSec: 59 }))).toBe('0');
    expect(durationBucket(row(1, { durationSec: 60 }))).toBe('1');
    expect(durationBucket(row(1, { durationSec: 3600 }))).toBe('4');
    expect(durationBucket(row(1, { durationSec: 99999 }))).toBe('5');
    expect(durationBucket(row(null))).toBeNull();
  });
});

describe('pnlHistogram', () => {
  it('counts trades per range, with empty ranges in between', () => {
    const h = pnlHistogram([row(-15), row(-10), row(0), row(9.99), row(20), row(null)], 'dollars', 10);
    expect(h).toEqual([
      { from: -20, to: -10, count: 1, net: -15 },
      { from: -10, to: 0, count: 1, net: -10 },
      { from: 0, to: 10, count: 2, net: 9.99 },
      { from: 10, to: 20, count: 0, net: 0 },
      { from: 20, to: 30, count: 1, net: 20 },
    ]);
  });

  it('puts rare extreme trades into catch-all buckets when the range is too wide', () => {
    // 100 trades from $0 to $99, plus one $5,000 winner and one -$3,000 loser.
    const rows = [...Array.from({ length: 100 }, (_, i) => row(i)), row(5000), row(-3000)];
    const h = pnlHistogram(rows, 'dollars', 10, 50);
    expect(h[0]).toEqual({ from: -3000, to: 0, count: 1, net: -3000, overflow: 'below' });
    expect(h.at(-1)).toMatchObject({ from: 100, to: 5000, count: 1, net: 5000, overflow: 'above' });
    expect(h.slice(1, -1).map((b) => b.count)).toEqual(Array(10).fill(10)); // $10 ranges kept for the bulk
    expect(h.reduce((n, b) => n + b.count, 0)).toBe(102);
    // Without a limit, every $10 range is drawn.
    expect(pnlHistogram(rows, 'dollars', 10)).toHaveLength(801); // -$3,000 … $5,000 in $10 steps
  });

  it('handles fractional sizes and nothing to count', () => {
    expect(pnlHistogram([row(0.75)], 'points', 0.25)).toEqual([{ from: 0.75, to: 1, count: 1, net: 0.75 }]);
    expect(pnlHistogram([row(null)], 'dollars', 10)).toEqual([]);
    expect(pnlHistogram([row(5)], 'dollars', 0)).toEqual([]);
  });
});
