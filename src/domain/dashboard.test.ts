import { describe, expect, it } from 'vitest';
import { accountSummaries, lastDaysStart, monthStart, periodTotal, reviewQueue, unreviewedDays, unreviewedTrades, weekStart } from './dashboard';
import type { DaySummary } from './days';
import type { TradeRow } from './tradeRows';

const row = (account: string, date: string, pnl: number | null, reviewed = false): TradeRow =>
  ({
    trade: { id: `${account}-${date}-${pnl}`, account, tradingDate: date, entryTime: `${date}T15:00:00.000Z`, pnlNet: pnl, pnlPoints: pnl, status: pnl === null ? 'open' : 'closed' },
    journal: reviewed ? { reviewedAt: '2026-12-16T00:00:00.000Z' } : null,
  }) as unknown as TradeRow;

describe('periods', () => {
  it('weeks start on Sunday', () => {
    expect(weekStart('2026-12-16')).toBe('2026-12-13'); // Wednesday → Sunday
    expect(weekStart('2026-12-13')).toBe('2026-12-13');
    expect(weekStart('2027-01-01')).toBe('2026-12-27'); // across a year
    expect(monthStart('2026-12-16')).toBe('2026-12-01');
  });

  it('sums closed trades from a date on', () => {
    const rows = [row('A', '2026-12-15', 10), row('A', '2026-12-16', -4), row('A', '2026-12-16', null)];
    expect(periodTotal(rows, 'dollars', '2026-12-16')).toEqual({ net: -4, trades: 1, wins: 0 });
    expect(periodTotal(rows, 'dollars', '')).toEqual({ net: 6, trades: 2, wins: 1 });
  });
});

describe('accountSummaries', () => {
  it('summarizes each account, most recently traded first', () => {
    const rows = [row('A', '2026-11-30', 100), row('A', '2026-12-14', 20), row('B', '2026-12-16', -5), row('B', '2026-12-16', null)];
    const [b, a] = accountSummaries(rows, 'dollars', '2026-12-16');
    expect(b).toMatchObject({ account: 'B', today: { net: -5, trades: 1 }, openTrades: 1, lastTradeDate: '2026-12-16' });
    expect(a).toMatchObject({ account: 'A', today: { trades: 0 }, week: { net: 20 }, month: { net: 20 }, all: { net: 120, trades: 2 } });
  });
});

describe('review lists', () => {
  it('lists unreviewed trades newest first', () => {
    const rows = [row('A', '2026-12-14', 1), row('A', '2026-12-15', 2, true), row('A', '2026-12-16', 3)];
    expect(unreviewedTrades(rows).map((r) => r.trade.tradingDate)).toEqual(['2026-12-16', '2026-12-14']);
  });

  it('lists unreviewed days that have trades', () => {
    const day = (date: string, trades: number) => ({ date, trades }) as DaySummary;
    expect(unreviewedDays([day('2026-12-16', 2), day('2026-12-15', 1), day('2026-12-14', 0)], new Set(['2026-12-15'])).map((d) => d.date)).toEqual([
      '2026-12-16',
    ]);
  });
});

describe('reviewQueue', () => {
  it('groups what needs reviewing by day, newest first', () => {
    const rows = [
      row('A', '2026-12-14', 5), // day reviewed, trade not
      row('A', '2026-12-15', 5, true), // all reviewed
      row('A', '2026-12-16', -5), // neither
      row('A', '2026-12-16', 3, true),
      row('A', '2026-12-13', 1, true), // trade reviewed, day not
    ];
    const q = reviewQueue(rows, new Set(['2026-12-14', '2026-12-15']));
    expect(q.map((i) => [i.date, i.dayUnreviewed, i.trades.length])).toEqual([
      ['2026-12-16', true, 1],
      ['2026-12-14', false, 1],
      ['2026-12-13', true, 0],
    ]);
  });
});

describe('lastDaysStart', () => {
  it('counts back across month and year ends', () => {
    expect(lastDaysStart('2026-12-17', 30)).toBe('2026-11-18');
    expect(lastDaysStart('2026-01-05', 10)).toBe('2025-12-27');
    expect(lastDaysStart('2026-12-17', 1)).toBe('2026-12-17');
  });
});
