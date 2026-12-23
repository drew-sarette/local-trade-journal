import { describe, expect, it } from 'vitest';
import { applyFilter, parseLast, EMPTY_FILTER, filterToParams, inTimeWindow, isFilterEmpty, paramsToFilter, sortRows, type TradeFilter } from './filters';
import { buildTradeRows, rMultiple } from './tradeRows';
import { EMPTY_JOURNAL } from '../db/journal';
import type { Trade, TradeJournal } from './types';

// ---------- fixtures ----------

const base = { createdAt: '', updatedAt: '', deleted: false };

function trade(id: string, over: Partial<Trade> = {}): Trade {
  return {
    ...base,
    id,
    key: id,
    account: 'A',
    symbol: 'NQZ6',
    root: 'NQ',
    direction: 'long',
    status: 'closed',
    entryTime: '2026-12-08T15:00:00.000Z',
    exitTime: '2026-12-08T15:05:00.000Z',
    tradingDate: '2026-12-08',
    avgEntry: 100,
    avgExit: 110,
    totalQty: 1,
    maxPosition: 1,
    fillCount: 2,
    durationSec: 300,
    pnlPoints: 10,
    pnlGross: 200,
    fees: 2.58,
    pnlNet: 197.42,
    feesEstimated: false,
    allocations: [],
    ...over,
  };
}

function journal(id: string, over: Partial<TradeJournal> = {}): TradeJournal {
  return { ...base, id, ...EMPTY_JOURNAL, ...over };
}

const rows = buildTradeRows(
  [
    trade('t1'),
    trade('t2', { root: 'MNQ', symbol: 'MNQZ6', direction: 'short', tradingDate: '2026-12-09', pnlNet: -20, entryTime: '2026-12-09T15:00:00.000Z' }),
    trade('t3', { tradingDate: '2026-12-10', status: 'open', pnlNet: null, entryTime: '2026-12-10T15:00:00.000Z' }),
    trade('t4', { tradingDate: '2026-12-10', pnlNet: 0, entryTime: '2026-12-10T16:00:00.000Z' }),
    trade('gone', { deleted: true }),
  ],
  [
    journal('t1', { playbookId: 'S1', gradeId: 'A', tagIds: ['fomo', 'trend'], levelNameIds: ['PDH'], stopPrice: 95, maePoints: 2, mfePoints: 12 }),
    journal('t2', { playbookId: 'S2', tagIds: ['fomo'], levelNameIds: ['VWAP'] }),
  ],
  new Map([['NQ', 20], ['MNQ', 2]]),
);

const ids = (f: Partial<TradeFilter>) => applyFilter(rows, { ...EMPTY_FILTER, ...f }).map((r) => r.trade.id);

// ---------- tests ----------

describe('buildTradeRows', () => {
  it('skips deleted trades and joins journal data', () => {
    expect(rows.map((r) => r.trade.id)).toEqual(['t1', 't2', 't3', 't4']);
    expect(rows[0]).toMatchObject({ playbookId: 'S1', gradeId: 'A', levelNameIds: ['PDH'], pointValue: 20 });
    expect(rows[2]).toMatchObject({ journal: null, playbookId: null, tagIds: [], r: null });
  });

  it('computes R and MAE/MFE dollars', () => {
    // risk = |100 − 95| × $20 × 1 = $100; net 197.42 → 1.97R
    expect(rows[0].r).toBe(1.97);
    expect(rows[0].maeDollars).toBe(40);
    expect(rows[0].mfeDollars).toBe(240);
  });

  it('R is null without a usable stop', () => {
    expect(rMultiple(trade('x'), null, 20)).toBeNull();
    expect(rMultiple(trade('x'), 100, 20)).toBeNull(); // stop at entry: zero risk
    expect(rMultiple(trade('x', { pnlNet: null }), 95, 20)).toBeNull();
  });
});

describe('applyFilter', () => {
  it('empty filter keeps everything', () => expect(ids({})).toEqual(['t1', 't2', 't3', 't4']));
  it('date range is inclusive', () => expect(ids({ from: '2026-12-09', to: '2026-12-10' })).toEqual(['t2', 't3', 't4']));
  it('instrument covers mini, micro and nano', () => {
    expect(ids({ instruments: ['NQ'] })).toEqual(['t1', 't2', 't3', 't4']);
    expect(ids({ instruments: ['ES'] })).toEqual([]);
  });
  it('direction', () => expect(ids({ direction: 'short' })).toEqual(['t2']));
  it('playbook', () => expect(ids({ playbookIds: ['S1', 'S2'] })).toEqual(['t1', 't2']));
  it('grade', () => expect(ids({ gradeIds: ['A'] })).toEqual(['t1']));
  it('level name', () => expect(ids({ levelNameIds: ['VWAP'] })).toEqual(['t2']));
  it('tags: match any', () => expect(ids({ tagIds: ['fomo', 'trend'] })).toEqual(['t1', 't2']));
  it('tags: match all', () => expect(ids({ tagIds: ['fomo', 'trend'], tagMode: 'all' })).toEqual(['t1']));
  it('winners exclude open and breakeven', () => expect(ids({ outcome: 'win' })).toEqual(['t1']));
  it('losers', () => expect(ids({ outcome: 'loss' })).toEqual(['t2']));
  it('combines filters with AND', () => expect(ids({ direction: 'long', tagIds: ['fomo', 'trend'] })).toEqual(['t1']));
});

describe('filter ⇄ URL', () => {
  it('round-trips', () => {
    const f: TradeFilter = {
      from: '2026-12-01',
      to: '2026-12-31',
      entryFrom: '17:00',
      entryTo: '08:30',
      last: 50,
      instruments: ['NQ', 'ES'],
      direction: 'long',
      playbookIds: ['s'],
      gradeIds: ['g1', 'g2'],
      levelNameIds: ['l'],
      tagIds: ['a', 'b'],
      tagMode: 'all',
      outcome: 'loss',
      review: 'unreviewed',
      process: 'broken',
    };
    expect(paramsToFilter(filterToParams(f))).toEqual(f);
  });

  it('empty filter → empty query string', () => {
    expect(filterToParams(EMPTY_FILTER).toString()).toBe('');
    expect(isFilterEmpty(EMPTY_FILTER)).toBe(true);
  });

  it('ignores junk values', () => {
    expect(paramsToFilter(new URLSearchParams('from=yesterday&dir=sideways&outcome=maybe'))).toEqual(EMPTY_FILTER);
  });

  it('keeps unrelated params (e.g. sort)', () => {
    const p = filterToParams({ ...EMPTY_FILTER, instruments: ['NQ'] }, new URLSearchParams('sort=pnl'));
    expect(p.get('sort')).toBe('pnl');
  });
});

describe('sortRows', () => {
  const order = (value: Parameters<typeof sortRows>[1], dir: 'asc' | 'desc') =>
    sortRows(rows, value, dir).map((r) => r.trade.id);

  it('sorts numbers both ways with nulls last', () => {
    expect(order((r) => r.trade.pnlNet, 'desc')).toEqual(['t1', 't4', 't2', 't3']);
    expect(order((r) => r.trade.pnlNet, 'asc')).toEqual(['t2', 't4', 't1', 't3']);
  });

  it('sorts strings, ties newest first', () => {
    expect(order((r) => r.trade.root, 'asc')).toEqual(['t2', 't4', 't3', 't1']);
  });
});

describe('entry time filter', () => {
  // Entries at 8:15, 9:30, 9:59, 10:00 and 18:00 Chicago time (UTC−6 in December).
  const at = (id: string, utc: string) => trade(id, { entryTime: `2026-12-08T${utc}:00.000Z` });
  const rows = buildTradeRows([at('a', '14:15'), at('b', '15:30'), at('c', '15:59'), at('d', '16:00'), at('e', '00:00')], [], new Map([['NQ', 20]]));
  const ids = (entryFrom: string | null, entryTo: string | null) =>
    applyFilter(rows, { ...EMPTY_FILTER, entryFrom, entryTo }, 'dollars', 'America/Chicago')
      .map((r) => r.trade.id)
      .sort();

  it('keeps trades entered from From up to (not including) To, in the display timezone', () => {
    expect(ids('09:30', '10:00')).toEqual(['b', 'c']);
    expect(ids('09:30', null)).toEqual(['b', 'c', 'd', 'e']);
    expect(ids(null, '09:30')).toEqual(['a']);
  });

  it('a From later than To runs past midnight (the overnight session)', () => {
    expect(ids('17:00', '08:30')).toEqual(['a', 'e']);
    expect(inTimeWindow(23 * 60, 17 * 60, 8 * 60)).toBe(true);
    expect(inTimeWindow(12 * 60, 17 * 60, 8 * 60)).toBe(false);
  });

  it('needs the timezone, and ignores a malformed time in the address', () => {
    expect(() => applyFilter(rows, { ...EMPTY_FILTER, entryFrom: '09:30' })).toThrow('timezone');
    expect(paramsToFilter(new URLSearchParams('entryFrom=25:00&entryTo=9:30'))).toMatchObject({ entryFrom: null, entryTo: '9:30' });
  });
});

describe('last N trades', () => {
  const at = (id: string, day: string, root = 'NQ') => trade(id, { entryTime: `2026-12-${day}T15:00:00.000Z`, tradingDate: `2026-12-${day}`, root });
  const rows = buildTradeRows([at('a', '01'), at('b', '03', 'ES'), at('c', '02'), at('d', '04'), at('e', '05', 'ES')], [], new Map([['NQ', 20], ['ES', 50]]));
  const ids = (f: Partial<TradeFilter>) => applyFilter(rows, { ...EMPTY_FILTER, ...f }).map((r) => r.trade.id);

  it('keeps the most recent N, in the original order', () => {
    expect(ids({ last: 2 })).toEqual(['d', 'e']);
    expect(ids({ last: 10 })).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('counts among the trades matching the other filters', () => {
    expect(ids({ last: 2, instruments: ['NQ'] })).toEqual(['c', 'd']);
    expect(ids({ last: 2, to: '2026-12-03' })).toEqual(['b', 'c']);
  });

  it('reads only whole numbers from 1', () => {
    expect([parseLast('20'), parseLast('0'), parseLast('2.5'), parseLast('-3'), parseLast('')]).toEqual([20, null, null, null, null]);
  });
});
