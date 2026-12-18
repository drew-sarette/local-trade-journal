import { describe, expect, it } from 'vitest';
import { lossLimitsByDate, onScale, PAYOFF_SCALE, SORTINO_SCALE, traderScore, WIN_RATE_SCALE } from './score';
import type { TradeRow } from './tradeRows';

let n = 0;
/** A closed trade; trades close in the order they are made. */
const trade = (date: string, pnl: number, process: 'followed' | 'broken' | null = null): TradeRow => {
  const t = `${date}T15:${String(n++).padStart(2, '0')}:00.000Z`;
  return {
    trade: { tradingDate: date, pnlNet: pnl, pnlPoints: pnl, fees: 0, entryTime: t, exitTime: t, status: 'closed' },
    r: null,
    tagIds: [],
    process,
    skippedItems: [],
  } as unknown as TradeRow;
};

const parts = (s: ReturnType<typeof traderScore>) => Object.fromEntries(s.parts.map((p) => [p.id, p.score]));

describe('traderScore', () => {
  // 6 wins of 100, 4 losses of 50, over 5 days (+50, +200, −100, +50, +200). Equity peaks at 250, dips to 150.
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

  it('scores each part; parts without enough data are left out and the others share their weight', () => {
    const s = traderScore(rows, 'dollars');
    expect(parts(s)).toEqual({
      winRate: 100, // 60%
      payoff: 80, // 100 ÷ 50 = 2
      process: 0, // no reviewed trades: not counted
      sortino: 100, // mean 80 ÷ downside 44.7 × √252 ≈ 28, above 4
      drawdown: 80, // drawdown 100 = 2 average losses → 100 − 20
      lossLimit: 0, // no loss limits: not counted
    });
    expect(s.parts.filter((p) => p.weight === 0).map((p) => p.id)).toEqual(['process', 'lossLimit']);
    // (0.15×100 + 0.15×80 + 0.2×100 + 0.15×80) ÷ 0.65 = 90.8
    expect(s.overall).toBe(91);
    expect(s.maxDrawdown).toBe(100);
  });

  it('counts Process and Loss limit once there is enough data', () => {
    const rated = rows.map((r, i) => ({ ...r, process: i < 8 ? 'followed' : 'broken' }) as TradeRow);
    // A $60 loss limit every day: kept on 4 of 5 days (12/03 lost $100).
    const limits = lossLimitsByDate(['01', '02', '03', '04', '05'].map((d) => ({ date: `2026-12-${d}`, lossLimit: 60 })));
    const s = traderScore(rated, 'dollars', limits);
    expect(parts(s)).toMatchObject({ process: 80, lossLimit: 80 });
    // 0.15×100 + 0.15×80 + 0.25×80 + 0.2×100 + 0.15×80 + 0.1×80 = 87
    expect(s.overall).toBe(87);
  });

  it('has no overall score below 10 trades', () => {
    const s = traderScore([trade('2026-12-01', 100), trade('2026-12-01', -50)], 'dollars');
    expect(s.overall).toBeNull();
    expect(s.trades).toBe(2);
  });

  it('scores win rate and payoff on their own scales; no losses scores full marks', () => {
    const losing = traderScore(Array.from({ length: 10 }, (_, i) => trade(`2026-12-0${(i % 5) + 1}`, i < 3 ? 10 : -10)), 'dollars');
    expect(parts(losing)).toMatchObject({ winRate: 50, payoff: 40 }); // 30% won; wins and losses the same size
    const perfect = traderScore(Array.from({ length: 10 }, () => trade('2026-12-01', 10)), 'dollars');
    expect(parts(perfect)).toMatchObject({ winRate: 100, payoff: 100, drawdown: 100 });
    expect(perfect.overall).toBe(100);
  });
});

describe('onScale', () => {
  it('draws straight lines between the points, and holds at the ends', () => {
    expect([0, 0.3, 0.6, 0.9].map((x) => onScale(x, WIN_RATE_SCALE))).toEqual([0, 50, 100, 100]);
    expect([0.5, 1, 1.25, 2.5, Infinity].map((x) => onScale(x, PAYOFF_SCALE))).toEqual([20, 40, 50, 90, 100]);
    expect([0.5, 1.5, 3.5, 9].map((x) => onScale(x, SORTINO_SCALE))).toEqual([20, 55, 95, 100]);
    expect(onScale(null, SORTINO_SCALE)).toBe(0);
  });
});
