import { describe, expect, it } from 'vitest';
import { addMonths, dailyPnl, entryHour, equityCurve, maxDrawdown, maxRunup, monthWeeks, riskRatios, streaks } from './performance';
import type { TradeRow } from './tradeRows';

let n = 0;
/** A closed trade with net P&L `pnl`, closed in order of creation, on `date`. */
const row = (pnl: number | null, date = '2026-12-08', entryTime = '2026-12-08T15:00:00.000Z'): TradeRow => {
  n++;
  const exitTime = pnl === null ? null : `2026-12-08T16:${String(n % 60).padStart(2, '0')}:00.000Z`;
  return { trade: { id: `t${n}`, pnlNet: pnl, pnlPoints: pnl, tradingDate: date, entryTime, exitTime }, r: null } as unknown as TradeRow;
};
const curveOf = (pnls: number[]) => {
  n = 0;
  return equityCurve(pnls.map((p) => row(p)), 'dollars');
};

describe('equityCurve', () => {
  it('sums closed trades in exit order and skips open ones', () => {
    n = 0;
    const a = row(10);
    const b = row(-4);
    const open = row(null);
    expect(equityCurve([b, open, a], 'dollars').map((p) => p.equity)).toEqual([10, 6]);
  });
});

describe('drawdown and run-up', () => {
  it('finds the largest drop from a high and the largest rise from a low', () => {
    const curve = curveOf([100, -30, 50, -150, 20, 40]); // 100, 70, 120, -30, -10, 30
    expect(maxDrawdown(curve)).toEqual({ amount: 150, fromIndex: 2, toIndex: 3 });
    expect(maxRunup(curve)).toEqual({ amount: 120, fromIndex: -1, toIndex: 2 }); // 0 → 120
  });

  it('counts a drawdown from the starting 0', () => {
    expect(maxDrawdown(curveOf([-10, -20, 5]))).toEqual({ amount: 30, fromIndex: -1, toIndex: 1 });
  });

  it('is 0 for a curve that only goes up, null when empty', () => {
    expect(maxDrawdown(curveOf([1, 2]))?.amount).toBe(0);
    expect(maxDrawdown([])).toBeNull();
  });
});

describe('streaks', () => {
  it('counts the longest runs; breakeven ends a streak', () => {
    expect(streaks(curveOf([1, 1, 1, -1, -1, 0, -1, 1, 1]))).toEqual({ longestWin: 3, longestLoss: 2, current: 2 });
    expect(streaks(curveOf([-1, -1]))).toEqual({ longestWin: 0, longestLoss: 2, current: -2 });
  });
});

describe('dailyPnl and riskRatios', () => {
  it('sums per trading day', () => {
    expect(dailyPnl([row(10, '2026-12-09'), row(-3, '2026-12-08'), row(5, '2026-12-09'), row(null, '2026-12-10')], 'dollars')).toEqual([
      { date: '2026-12-08', pnl: -3 },
      { date: '2026-12-09', pnl: 15 },
    ]);
  });

  it('computes annualized ratios from daily P&L', () => {
    // mean 10; sample sd = √((20² + 20² + 0 + 0) / 3) = 16.33; downside = √((−10)² / 4) = 5
    const r = riskRatios([30, -10, 10, 10], 40);
    expect(r.sharpe).toBeCloseTo((10 / Math.sqrt(800 / 3)) * Math.sqrt(252), 2);
    expect(r.sortino).toBeCloseTo((10 / Math.sqrt(100 / 4)) * Math.sqrt(252), 2);
    expect(r.calmar).toBe(63); // 10 × 252 / 40
  });

  it('returns null without enough data', () => {
    expect(riskRatios([5], 1)).toMatchObject({ sharpe: null, sortino: null, calmar: null });
    expect(riskRatios([5, 5], 0)).toMatchObject({ sharpe: null, sortino: null, calmar: null }); // no spread, no losses, no drawdown
  });
});

describe('entryHour', () => {
  it('uses the display timezone', () => {
    expect(entryHour(row(1, '2026-12-08', '2026-12-08T15:44:07.518Z'), 'America/Chicago')).toBe(9);
  });
});

describe('month calendar', () => {
  it('builds Sunday-first weeks covering the month', () => {
    const weeks = monthWeeks('2026-12'); // Dec 1 2026 is a Tuesday
    expect(weeks[0][0]).toEqual({ date: '2026-11-29', inMonth: false });
    expect(weeks[0][2]).toEqual({ date: '2026-12-01', inMonth: true });
    expect(weeks.at(-1)!.at(-1)).toEqual({ date: '2027-01-02', inMonth: false });
    expect(weeks).toHaveLength(5);
  });

  it('adds months across years', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
  });
});
