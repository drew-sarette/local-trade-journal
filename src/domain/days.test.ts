import { describe, expect, it } from 'vitest';
import { adjacentDates, summarizeDays } from './days';
import type { TradeRow } from './tradeRows';

const row = (tradingDate: string, pnlNet: number | null, fees = 1): TradeRow =>
  ({ trade: { tradingDate, pnlNet, fees } }) as unknown as TradeRow;

describe('summarizeDays', () => {
  it('totals per day, newest first, including extra dates', () => {
    const days = summarizeDays(
      [row('2026-12-08', 0.1), row('2026-12-08', 0.2), row('2026-12-08', -5), row('2026-12-09', null), row('2026-12-09', 0)],
      ['2026-12-12', '2026-12-08'],
    );
    expect(days).toEqual([
      { date: '2026-12-12', trades: 0, wins: 0, losses: 0, net: 0, fees: 0, openTrades: 0 },
      { date: '2026-12-09', trades: 2, wins: 0, losses: 0, net: 0, fees: 2, openTrades: 1 },
      { date: '2026-12-08', trades: 3, wins: 2, losses: 1, net: -4.7, fees: 3, openTrades: 0 },
    ]);
  });
});

describe('adjacentDates', () => {
  const dates = ['2026-12-10', '2026-12-08', '2026-12-11'];
  it('finds neighbours', () => expect(adjacentDates(dates, '2026-12-10')).toEqual({ prev: '2026-12-08', next: '2026-12-11' }));
  it('works for a date not in the list', () => expect(adjacentDates(dates, '2026-12-09')).toEqual({ prev: '2026-12-08', next: '2026-12-10' }));
  it('edges', () => {
    expect(adjacentDates(dates, '2026-12-08').prev).toBeNull();
    expect(adjacentDates(dates, '2026-12-11').next).toBeNull();
  });
});
