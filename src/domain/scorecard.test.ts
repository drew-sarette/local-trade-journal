import { describe, expect, it } from 'vitest';
import { afterStreak, buildScorecard, excursionR } from './scorecard';
import type { TradeRow } from './tradeRows';

let n = 0;
/**
 * A closed long trade entered at 100 with a stop at 98 (2 points of risk), 1 contract, $1 a point:
 * so R = P&L ÷ 2. Without a stop, r is null. Trades are entered in the order they are made.
 */
const trade = (pnl: number, opts: { stop?: boolean; mae?: number; mfe?: number } = {}): TradeRow => {
  const t = new Date(Date.UTC(2026, 11, 1, 15, n++)).toISOString();
  const stop = opts.stop ?? true;
  return {
    trade: { status: 'closed', pnlNet: pnl, avgEntry: 100, totalQty: 1, entryTime: t, exitTime: t, tradingDate: '2026-12-01' },
    journal: { stopPrice: stop ? 98 : null },
    r: stop ? pnl / 2 : null,
    maePoints: opts.mae ?? null,
    mfePoints: opts.mfe ?? null,
  } as unknown as TradeRow;
};

describe('buildScorecard', () => {
  // With a stop: wins of 2R, 2R, 1R and losses of −1R, −1R; one trade without a stop.
  const rows = [
    trade(4, { mfe: 6, mae: 1 }), // 2R, ran to 3R, went 0.5R against
    trade(-2, { mfe: 1 }), // −1R, was 0.5R up first
    trade(4, { mfe: 4, mae: 0 }), // 2R, ran to 2R
    trade(10, { stop: false }), // no stop: not measured
    trade(2), // 1R, no excursions
    trade(-2, { mfe: 0.5 }), // −1R, was 0.25R up
  ];
  const s = buildScorecard(rows);

  it('measures only trades with a stop', () => {
    expect(s).toMatchObject({ closedTrades: 6, trades: 5, wins: 3, losses: 2 });
  });

  it('net expectancy in R, and the break-even win rate of the payoff', () => {
    expect(s.expectancyR).toBe(0.6); // (2 + 2 + 1 − 1 − 1) ÷ 5
    expect(s.winRate).toBe(0.6);
    expect(s.avgWinR).toBe(1.67);
    expect(s.avgLossR).toBe(-1);
    expect(s.payoff).toBe(1.67);
    expect(s.breakevenWinRate).toBeCloseTo(0.375, 2); // 1 ÷ (1 + 5/3)
  });

  it('winners: MFE next to the R kept, and MAE; losers: MFE', () => {
    expect(s.winnersMfeR).toEqual({ value: 2.5, count: 2 }); // (3 + 2) ÷ 2
    expect(s.winnersRealizedR).toEqual({ value: 2, count: 2 }); // the same two winners
    expect(s.capture).toBeCloseTo(0.8);
    expect(s.winnersMaeR).toEqual({ value: 0.25, count: 2 });
    expect(s.losersMfeR).toEqual({ value: 0.38, count: 2 }); // (0.5 + 0.25) ÷ 2
  });

  it('is empty without stops', () => {
    const e = buildScorecard([trade(5, { stop: false })]);
    expect(e).toMatchObject({ closedTrades: 1, trades: 0, expectancyR: null, winRate: null, payoff: null, breakevenWinRate: null, capture: null });
  });

  it('wins and no losses: payoff is infinite, break-even win rate 0', () => {
    expect(buildScorecard([trade(2)])).toMatchObject({ payoff: Infinity, breakevenWinRate: 0 });
  });
});

describe('excursionR', () => {
  it('divides points by the risk per contract', () => {
    expect(excursionR(trade(0, { mae: 3 }), 'mae')).toBe(1.5);
    expect(excursionR(trade(0, { mae: 3, stop: false }), 'mae')).toBeNull();
    expect(excursionR(trade(0), 'mfe')).toBeNull();
  });
});

describe('afterStreak', () => {
  // W W W L L L, then a breakeven, then W. Each R = P&L ÷ 2.
  const rows = [trade(2), trade(4), trade(6), trade(-2), trade(-4), trade(-6), trade(0), trade(8)];
  const byId = Object.fromEntries(afterStreak(rows).map((x) => [x.id, x]));

  it('groups each trade by the trades before it, longer streaks included', () => {
    expect(byId.all).toMatchObject({ trades: 8 });
    // After a win: trades 2, 3, 4 (2R, 3R, −1R).
    expect(byId.win1).toMatchObject({ trades: 3, expectancyR: 1.33 });
    // After two wins: trades 3, 4 (3R, −1R).
    expect(byId.win2).toMatchObject({ trades: 2, expectancyR: 1, winRate: 0.5 });
    // After a loss: trades 5, 6, 7 (−2R, −3R, 0R).
    expect(byId.loss1).toMatchObject({ trades: 3, expectancyR: -1.67 });
    // After two losses: trades 6, 7.
    expect(byId.loss2).toMatchObject({ trades: 2, expectancyR: -1.5 });
  });

  it('counts trades without a stop as previous trades, but does not measure them', () => {
    const mixed = [trade(5, { stop: false }), trade(2)];
    const ids = Object.fromEntries(afterStreak(mixed).map((x) => [x.id, x]));
    expect(ids.all.trades).toBe(1);
    expect(ids.win1).toMatchObject({ trades: 1, expectancyR: 1 });
  });

  it('sorts by entry time, across days', () => {
    const [a, b] = [trade(-2), trade(4)];
    const ids = Object.fromEntries(afterStreak([b, a]).map((x) => [x.id, x]));
    expect(ids.loss1).toMatchObject({ trades: 1, expectancyR: 2 });
  });
});
