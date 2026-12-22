import { describe, expect, it } from 'vitest';
import { breakdown, breakevenWinRate, computeStats, NONE_KEY, payoffRatio } from './stats';
import type { TradeRow } from './tradeRows';

const row = (pnlNet: number | null, extra: Partial<TradeRow> = {}, fees = 1, pnlPoints: number | null = pnlNet): TradeRow =>
  ({ trade: { pnlNet, pnlPoints, fees }, r: null, playbookId: null, tagIds: [], ...extra }) as unknown as TradeRow;

describe('computeStats', () => {
  const s = computeStats([
    row(100, { r: 2 }),
    row(50.1),
    row(-40, { r: -1 }),
    row(-20),
    row(0),
    row(null), // open: ignored except for the count
  ]);

  it('counts', () => {
    expect(s).toMatchObject({ trades: 5, openTrades: 1, wins: 2, losses: 2, breakeven: 1 });
    expect(s.winRate).toBeCloseTo(0.4);
  });

  it('money', () => {
    expect(s).toMatchObject({ net: 90.1, grossWon: 150.1, grossLost: -60, fees: 5 });
    expect(s).toMatchObject({ avgWin: 75.05, avgLoss: -30, largestWin: 100, largestLoss: -40 });
  });

  it('profit factor, expectancy and average R', () => {
    expect(s.profitFactor).toBe(2.5); // 150.1 / 60 = 2.50
    expect(s.expectancy).toBe(18.02); // 90.1 / 5
    expect(s).toMatchObject({ avgR: 0.5, rCount: 2 });
  });

  it('edge cases', () => {
    expect(computeStats([])).toMatchObject({ trades: 0, winRate: null, profitFactor: null, expectancy: null, avgWin: null });
    expect(computeStats([row(10)]).profitFactor).toBe(Infinity);
    expect(computeStats([row(-10)]).profitFactor).toBe(0);
  });
});

describe('breakdown', () => {
  it('groups by single key, with a "none" group, best first', () => {
    const groups = breakdown([row(10, { playbookId: 'A' }), row(-5, { playbookId: 'B' }), row(30)], (r) => (r.playbookId ? [r.playbookId] : []));
    expect(groups.map((g) => [g.key, g.stats.net])).toEqual([
      [NONE_KEY, 30],
      ['A', 10],
      ['B', -5],
    ]);
  });

  it('a trade with several tags counts in each tag', () => {
    const groups = breakdown([row(10, { tagIds: ['x', 'y'] }), row(-4, { tagIds: ['y'] })], (r) => r.tagIds);
    expect(Object.fromEntries(groups.map((g) => [g.key, g.stats.trades]))).toEqual({ x: 1, y: 2 });
  });
});

describe('points', () => {
  it('uses per-contract points before fees, judging wins in points', () => {
    // +0.25 pts but -$0.28 after fees: a win in points, a loss in dollars.
    const scalp = row(-0.28, {}, 0.78, 0.25);
    expect(computeStats([scalp], 'points')).toMatchObject({ wins: 1, losses: 0, net: 0.25 });
    expect(computeStats([scalp], 'dollars')).toMatchObject({ wins: 0, losses: 1, net: -0.28 });
  });
});

describe('payoff', () => {
  it('compares the average win with the average loss', () => {
    const s = computeStats([row(30), row(10), row(-10), row(-30)]); // avg win 20, avg loss -20
    expect(payoffRatio(s)).toBe(1);
    expect(breakevenWinRate(payoffRatio(s))).toBe(0.5);
  });
  it('handles no losses and no wins', () => {
    expect(payoffRatio(computeStats([row(5)]))).toBe(Infinity);
    expect(breakevenWinRate(Infinity)).toBe(0);
    expect(payoffRatio(computeStats([row(-5)]))).toBeNull();
  });
});
