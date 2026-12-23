import { describe, expect, it } from 'vitest';
import { correlationWords, linearFit, SCATTER_AXIS_BY_ID, scatterPoints } from './scatter';
import { minuteOfDay } from './time';
import type { TradeRow } from './tradeRows';

const row = (over: Partial<TradeRow['trade']>, r: number | null = null, stopPrice: number | null = null) =>
  ({
    trade: { status: 'closed', entryTime: '2026-12-01T15:30:00.000Z', exitTime: '2026-12-01T15:45:00.000Z', avgEntry: 100, totalQty: 2, pnlPoints: 3, pnlNet: 50, fees: 4, ...over },
    journal: stopPrice === null ? null : { stopPrice },
    pointValue: 20,
    r,
    maePoints: null,
    mfePoints: null,
    maeDollars: null,
    mfeDollars: null,
  }) as unknown as TradeRow;

describe('linearFit', () => {
  it('fits a perfect line', () => {
    const fit = linearFit([1, 2, 3, 4].map((x) => ({ x, y: 2 * x + 1 })))!;
    expect(fit.slope).toBeCloseTo(2);
    expect(fit.intercept).toBeCloseTo(1);
    expect(fit.r).toBeCloseTo(1);
    expect(fit.sd).toBeCloseTo(0);
  });

  it('measures the spread around the line', () => {
    // By hand: x̄ = ȳ = 1.5, Sxx = 5, Syy = 5, Sxy = 3, so slope 0.6, intercept 0.6, r = 0.6,
    // and SSE = Syy − slope·Sxy = 3.2 over n − 2 = 2 degrees of freedom: SD = √1.6.
    const fit = linearFit([
      { x: 0, y: 1 },
      { x: 1, y: 0 },
      { x: 2, y: 3 },
      { x: 3, y: 2 },
    ])!;
    expect(fit.slope).toBeCloseTo(0.6);
    expect(fit.intercept).toBeCloseTo(0.6);
    expect(fit.r).toBeCloseTo(0.6);
    expect(fit.sd).toBeCloseTo(Math.sqrt(1.6));
  });

  it('needs 3 points and more than one x', () => {
    expect(linearFit([{ x: 1, y: 1 }, { x: 2, y: 2 }])).toBeNull();
    expect(linearFit([1, 2, 3].map((y) => ({ x: 5, y })))).toBeNull();
  });

  it('a flat y has no correlation', () => expect(linearFit([1, 2, 3].map((x) => ({ x, y: 4 })))?.r).toBe(0));
});

describe('scatter axes', () => {
  it('reads time in trade, time of day, fees and initial risk', () => {
    const r = row({}, 1.5, 98);
    const v = (id: string, unit: 'points' | 'dollars' = 'points') => SCATTER_AXIS_BY_ID.get(id as never)!.value(r, unit, 'America/Chicago');
    expect(v('duration')).toBe(15);
    expect(v('entryTime')).toBe(9 * 60 + 30);
    expect(v('fees')).toBe(4);
    expect(v('risk')).toBe(2);
    expect(v('risk', 'dollars')).toBe(80); // 2 points × $20 × 2 contracts
    expect(v('r')).toBe(1.5);
  });

  it('plots closed trades with both values, and counts the rest', () => {
    const rows = [row({}, 1), row({}, null), row({ status: 'open' } as never, 2)];
    const { points, skipped } = scatterPoints(rows, SCATTER_AXIS_BY_ID.get('r')!, SCATTER_AXIS_BY_ID.get('pnl')!, 'points', 'UTC');
    expect(points.map((p) => [p.x, p.y])).toEqual([[1, 3]]);
    expect(skipped).toBe(1);
  });

  it('minuteOfDay uses the display timezone', () => expect(minuteOfDay('2026-07-01T13:30:00.000Z', 'America/New_York')).toBe(570));
});

describe('correlationWords', () => {
  it.each([
    [0.05, 'no straight-line relationship'],
    [0.2, 'a weak positive relationship'],
    [-0.4, 'a moderate negative relationship'],
    [0.7, 'a strong positive relationship'],
  ])('%s → %s', (r, words) => expect(correlationWords(r)).toBe(words));
});
