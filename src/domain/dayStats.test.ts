import { describe, expect, it } from 'vitest';
import { dailyResults, daySummary, filterByDayTags, dayStreaks, periodEnd, periodTotals, tagDayStats, type DayResult } from './dayStats';
import type { TradeRow } from './tradeRows';

const trade = (date: string, pnl: number | null, tagIds: string[] = []): TradeRow =>
  ({ trade: { tradingDate: date, pnlNet: pnl, pnlPoints: pnl }, tagIds }) as unknown as TradeRow;
const day = (date: string, net: number, tags: string[] = []): DayResult => ({ date, net, trades: 1, tagIds: new Set(tags) });

describe('dailyResults', () => {
  it('sums closed trades per day and merges day and trade tags', () => {
    const days = dailyResults(
      [trade('2026-12-02', 10, ['a']), trade('2026-12-01', -5), trade('2026-12-02', -3, ['b']), trade('2026-12-03', null)],
      'dollars',
      new Map([['2026-12-02', ['news', 'a']]]),
    );
    expect(days.map((d) => [d.date, d.net, d.trades, [...d.tagIds].sort()])).toEqual([
      ['2026-12-01', -5, 1, []],
      ['2026-12-02', 7, 2, ['a', 'b', 'news']],
    ]);
  });
});

describe('daySummary', () => {
  it('counts green, red and flat days', () => {
    const s = daySummary([day('d1', 100), day('d2', -50), day('d3', 0), day('d4', 20)]);
    expect(s).toMatchObject({ days: 4, green: 2, red: 1, flat: 1, greenRate: 0.5, net: 70, avgDay: 17.5, avgGreen: 60, avgRed: -50 });
    expect(s.best?.date).toBe('d1');
    expect(s.worst?.date).toBe('d2');
  });
});

describe('dayStreaks', () => {
  it('finds the longest green and red runs, broken by flat days', () => {
    const s = dayStreaks([
      day('01', 1),
      day('02', 1),
      day('03', -1),
      day('04', -1),
      day('05', -1),
      day('06', 0),
      day('07', 2),
      day('08', 2),
      day('09', 2),
      day('10', 2),
      day('11', -1),
    ]);
    expect(s.longestGreen).toEqual({ length: 4, from: '07', to: '10' });
    expect(s.longestRed).toEqual({ length: 3, from: '03', to: '05' });
    expect(s.current).toBe(-1);
  });
  it('is empty without days', () => {
    expect(dayStreaks([])).toEqual({ longestGreen: { length: 0, from: null, to: null }, longestRed: { length: 0, from: null, to: null }, current: 0 });
  });
});

describe('periodTotals', () => {
  it('groups by week (from Sunday), month and year', () => {
    const days = [day('2026-11-30', 10), day('2026-12-01', -4), day('2026-12-07', 5), day('2027-01-04', 1)];
    expect(periodTotals(days, 'month').map((p) => [p.start, p.days, p.green, p.red, p.net])).toEqual([
      ['2026-11-01', 1, 1, 0, 10],
      ['2026-12-01', 2, 1, 1, 1],
      ['2027-01-01', 1, 1, 0, 1],
    ]);
    expect(periodTotals(days, 'week').map((p) => p.start)).toEqual(['2026-11-29', '2026-12-06', '2027-01-03']);
    expect(periodTotals(days, 'year').map((p) => [p.start, p.best, p.worst])).toEqual([
      ['2026-01-01', 10, -4],
      ['2027-01-01', 1, 1],
    ]);
  });
});

describe('tagDayStats', () => {
  it('counts each tag once per day, on green and red days', () => {
    const days = [day('1', 10, ['a', 'b']), day('2', -5, ['a']), day('3', -5, ['a']), day('4', 3)];
    expect(tagDayStats(days, (id) => id !== 'b')).toEqual([{ tagId: 'a', days: 3, green: 1, red: 2, net: 0, onGreen: 0.5, onRed: 1 }]);
  });
});

describe('periodEnd', () => {
  it('gives the last date of a week, month or year', () => {
    expect(periodEnd('2026-12-27', 'week')).toBe('2027-01-02');
    expect(periodEnd('2028-02-01', 'month')).toBe('2028-02-29');
    expect(periodEnd('2026-01-01', 'year')).toBe('2026-12-31');
  });
});

describe('filterByDayTags', () => {
  const days = [day('d1', 10, ['news', 'fomo']), day('d2', -5, ['news']), day('d3', 3, ['fomo'])];
  // Day-journal tags only: d3's "fomo" came from a trade.
  const dayTags = new Map([
    ['d1', ['news', 'fomo']],
    ['d2', ['news']],
  ]);
  const dates = (ds: DayResult[]) => ds.map((d) => d.date);
  it('keeps every day without tags', () => expect(dates(filterByDayTags(days, dayTags, [], 'any'))).toEqual(['d1', 'd2', 'd3']));
  it('matches day tags, not trade tags', () => expect(dates(filterByDayTags(days, dayTags, ['fomo'], 'any'))).toEqual(['d1']));
  it('any or all', () => {
    expect(dates(filterByDayTags(days, dayTags, ['news', 'fomo'], 'any'))).toEqual(['d1', 'd2']);
    expect(dates(filterByDayTags(days, dayTags, ['news', 'fomo'], 'all'))).toEqual(['d1']);
  });
});
