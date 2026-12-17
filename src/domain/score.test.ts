import { describe, expect, it } from 'vitest';
import { traderScore } from './score';
import type { TradeRow } from './tradeRows';

let n = 0;
/** A closed trade; trades close in the order they are made. */
const trade = (date: string, pnl: number): TradeRow => {
  const t = `${date}T15:${String(n++).padStart(2, '0')}:00.000Z`;
  return { trade: { tradingDate: date, pnlNet: pnl, pnlPoints: pnl, fees: 0, entryTime: t, exitTime: t }, r: null, tagIds: [] } as unknown as TradeRow;
};

const parts = (s: ReturnType<typeof traderScore>) => Object.fromEntries(s.parts.map((p) => [p.id, p.score]));

describe('traderScore', () => {
  it('scores each part and averages them', () => {
    // 6 wins of 100, 4 losses of 50, over 5 days (4 green, 1 red). Equity peaks at 250, dips to 150.
    const rows = [
      trade('2026-12-01', 100),
      trade('2026-12-01', -50),
      trade('2026-12-02', 100),
      trade('2026-12-02', 100),
      trade('2026-12-03', -50),
      trade('2026-12-03', -50),
      trade('2026-12-04', 100),
      trade('2026-12-04', -50),
      trade('2026-12-05', 100),
      trade('2026-12-05', 100),
    ];
    const s = traderScore(rows, 'dollars');
    expect(parts(s)).toEqual({
      winRate: 60, // 60%
      profitFactor: 100, // 600 ÷ 200 = 3, above 2.5
      payoff: 80, // 100 ÷ 50 = 2 → 2 ÷ 2.5
      recovery: 100, // 400 ÷ 100 = 4, above 3
      drawdown: 90, // drawdown 100 = 1 average win → 100 − 10
      consistency: 80, // 4 of 5 days green
    });
    expect(s.overall).toBe(85);
    expect(s.maxDrawdown).toBe(100);
  });

  it('has no overall score below 10 trades', () => {
    const s = traderScore([trade('2026-12-01', 100), trade('2026-12-01', -50)], 'dollars');
    expect(s.overall).toBeNull();
    expect(s.trades).toBe(2);
  });

  it('a losing record scores 0 on recovery, and no losses means full marks on the ratios', () => {
    const losing = traderScore(Array.from({ length: 10 }, (_, i) => trade(`2026-12-0${(i % 5) + 1}`, i < 3 ? 10 : -10)), 'dollars');
    expect(parts(losing).recovery).toBe(0);
    const perfect = traderScore(Array.from({ length: 10 }, () => trade('2026-12-01', 10)), 'dollars');
    expect(parts(perfect)).toEqual({ winRate: 100, profitFactor: 100, payoff: 100, recovery: 100, drawdown: 100, consistency: 100 });
  });
});
