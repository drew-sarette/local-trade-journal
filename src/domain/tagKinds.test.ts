import { describe, expect, it } from 'vitest';
import { EMPTY_JOURNAL } from '../db/journal';
import { applyFilter, EMPTY_FILTER } from './filters';
import { dayTagIdFor } from './ids';
import { upgradeFileTables } from '../db/fileUpgrade';
import { sortTagKinds } from './tagKinds';
import { buildTradeRows, withDayTags } from './tradeRows';
import type { Trade, TradeJournal } from './types';

const base = { createdAt: 'c', updatedAt: 'u', deleted: false };
const tag = (id: string, extra: object = {}) => ({ ...base, id, name: id, categoryId: null, color: '#000', ...extra });

describe('sortTagKinds', () => {
  const tags = [tag('onTrades'), tag('onDays'), tag('onBoth'), tag('unused'), tag('kept', { kind: 'day' })];
  const tradeJournals = [{ ...base, id: 't1', tagIds: ['onTrades', 'onBoth'] }];
  const days = [
    { ...base, id: 'd1', tagIds: ['onDays', 'onBoth'] },
    { ...base, id: 'd2', tagIds: [] },
  ];
  const sorted = sortTagKinds({ tags, tradeJournals, days });
  const kindOf = (id: string) => sorted.tags.find((t) => t.id === id)?.kind;

  it('a tag used only on days becomes a day tag; any other a trade tag', () => {
    expect(kindOf('onDays')).toBe('day');
    expect(kindOf('onTrades')).toBe('trade');
    expect(kindOf('unused')).toBe('trade');
    expect(kindOf('kept')).toBe('day'); // already sorted: left alone
  });

  it('a tag used on both stays a trade tag, and its days get a day-tag twin', () => {
    const twin = dayTagIdFor('onBoth');
    expect(kindOf('onBoth')).toBe('trade');
    expect(sorted.tags.find((t) => t.id === twin)).toMatchObject({ name: 'onBoth', kind: 'day', color: '#000' });
    expect(sorted.days[0].tagIds).toEqual(['onDays', twin]);
    expect(sorted.days[1]).toBe(days[1]); // untouched
  });

  it('is the same on every run (same twin ids on every device)', () => expect(sortTagKinds({ tags, tradeJournals, days })).toEqual(sorted));

  it('upgrades the tables of a version 4 file, leaving other tables alone', () => {
    const fills = [{ id: 'f1' }];
    const out = upgradeFileTables({ tags, tradeJournals, days, fills }, 4);
    expect(out.tags).toEqual(sorted.tags);
    expect(out.days).toEqual(sorted.days);
    expect(out.fills).toBe(fills);
  });
});

describe('trades inherit their day tags', () => {
  const trade = (id: string, tradingDate: string) =>
    ({ ...base, id, root: 'NQ', tradingDate, status: 'closed', pnlNet: 10, pnlPoints: 1, avgEntry: 1, totalQty: 1 }) as Trade;
  const journals = [{ ...base, ...EMPTY_JOURNAL, id: 't1', tagIds: ['fomo'] }] as TradeJournal[];
  const rows = withDayTags(buildTradeRows([trade('t1', '2026-12-10'), trade('t2', '2026-12-11')], journals, new Map()), new Map([['2026-12-10', ['tired', 'fomo']]]));

  it('keeps the own and the day tags apart, and both in tagIds once', () => {
    expect(rows[0]).toMatchObject({ ownTagIds: ['fomo'], dayTagIds: ['tired', 'fomo'], tagIds: ['fomo', 'tired'] });
    expect(rows[1]).toMatchObject({ ownTagIds: [], dayTagIds: [], tagIds: [] });
  });

  it('so the Tags filter picks the trades of days with a day tag', () => {
    const ids = (tagIds: string[], tagMode: 'any' | 'all' = 'any') => applyFilter(rows, { ...EMPTY_FILTER, tagIds, tagMode }).map((r) => r.trade.id);
    expect(ids(['tired'])).toEqual(['t1']);
    expect(ids(['tired', 'fomo'], 'all')).toEqual(['t1']);
  });

  it('a day without tags anymore takes them off its trades', () => expect(withDayTags(rows, new Map())[0].tagIds).toEqual(['fomo']));
});
