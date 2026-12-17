import { describe, expect, it } from 'vitest';
import { tagShares, topTags, UNCATEGORIZED_ID } from './tagShares';
import type { TradeRow } from './tradeRows';
import type { Tag, TagCategory } from './types';

const tag = (id: string, categoryId: string | null) => ({ id, name: id, categoryId, color: `#${id}` }) as unknown as Tag;
const cat = (id: string) => ({ id, name: id, color: '#ccc' }) as unknown as TagCategory;
const row = (...tagIds: string[]) => ({ tagIds }) as unknown as TradeRow;

describe('tagShares', () => {
  const tags = [tag('fomo', 'mistake'), tag('chased', 'mistake'), tag('trend', null), tag('rare1', 'mistake'), tag('rare2', 'mistake')];
  const cats = [cat('mistake')];

  it('counts tag uses per group, largest first', () => {
    const r = tagShares([row('fomo', 'trend'), row('fomo'), row('chased'), row()], tags, cats);
    expect(r.total).toBe(4);
    expect(r.untagged).toBe(1);
    expect(r.groups.map((g) => [g.id, g.count])).toEqual([
      ['mistake', 3],
      [UNCATEGORIZED_ID, 1],
    ]);
    expect(r.groups[0].tags.map((t) => [t.id, t.count])).toEqual([
      ['fomo', 2],
      ['chased', 1],
    ]);
  });

  it('folds small tags of a group into one slice', () => {
    const rows = [...Array.from({ length: 50 }, () => row('fomo')), row('rare1'), row('rare2')];
    const g = tagShares(rows, tags, cats).groups[0];
    expect(g.tags.map((t) => [t.name, t.count])).toEqual([
      ['fomo', 50],
      ['2 other tags', 2],
    ]);
    expect(g.tags[1].folded).toEqual(['rare1', 'rare2']);
  });

  it('ignores deleted (unknown) tags', () => {
    expect(tagShares([row('gone')], tags, cats)).toEqual({ groups: [], total: 0, untagged: 1 });
  });

  it('can be limited to one group', () => {
    const r = tagShares([row('fomo', 'trend'), row('trend'), row('chased')], tags, cats, { group: 'mistake' });
    expect(r.total).toBe(2);
    expect(r.untagged).toBe(1); // the trade with only "trend"
    expect(r.groups.map((g) => g.id)).toEqual(['mistake']);
    expect(r.groups[0].tagIds.sort()).toEqual(['chased', 'fomo']);
    const none = tagShares([row('fomo', 'trend')], tags, cats, { group: UNCATEGORIZED_ID });
    expect(none.groups[0].tags.map((t) => t.tagIds)).toEqual([['trend']]);
  });

  it('keeps the tag ids of a folded slice', () => {
    const rows = [...Array.from({ length: 50 }, () => row('fomo')), row('rare1'), row('rare2')];
    expect(tagShares(rows, tags, cats).groups[0].tags[1].tagIds).toEqual(['rare1', 'rare2']);
  });

  it('lists the most used tags', () => {
    const rows = [row('fomo', 'trend'), row('fomo'), row('chased', 'gone'), row('trend'), row('fomo')];
    expect(topTags(rows, new Set(['fomo', 'trend', 'chased']), 2)).toEqual([
      { id: 'fomo', count: 3 },
      { id: 'trend', count: 2 },
    ]);
  });
});
