import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { colorForName, parseTagInput } from '../domain/tags';
import { dayIdFor, newBase } from '../domain/ids';
import { EMPTY_DAY } from './days';
import { updateJournal } from './journal';
import { JournalDB } from './schema';
import {
  deleteCategory,
  deleteTag,
  findOrCreateTag,
  mergeTags,
  recolorCategory,
  renameCategory,
  renameTag,
  tagUsage,
} from './tags';

describe('parseTagInput', () => {
  it.each([
    ['mistake: chased', { category: 'mistake', name: 'chased' }],
    ['  emotion :FOMO ', { category: 'emotion', name: 'FOMO' }],
    ['trend  day', { category: null, name: 'trend day' }],
    [': orphan', { category: null, name: 'orphan' }],
    ['a: b: c', { category: 'a', name: 'b: c' }],
  ])('%j', (input, expected) => expect(parseTagInput(input)).toEqual(expected));

  it('empty → null', () => {
    expect(parseTagInput('  ')).toBeNull();
    expect(parseTagInput('mistake:')).toBeNull();
  });

  it('colors are stable per name', () => expect(colorForName('FOMO')).toBe(colorForName('fomo')));
});

let db: JournalDB;
beforeEach(async () => {
  db = new JournalDB(`test-${Math.random()}`);
  await db.open();
  // These tests count and name tags: start without the starter tags.
  await Promise.all([db.tags.clear(), db.tagCategories.clear()]);
});
afterEach(() => db.delete());

const tagsOf = async (tradeId: string) => (await db.tradeJournals.get(tradeId))?.tagIds;
const addDay = (date: string, tagIds: string[]) => db.days.put({ ...newBase(dayIdFor(date)), date, ...EMPTY_DAY, tagIds });

describe('findOrCreateTag', () => {
  it('creates category + tag once, matching names in any case', async () => {
    const a = await findOrCreateTag(db, 'mistake: chased', 'trade');
    const b = await findOrCreateTag(db, 'Mistake: CHASED', 'trade');
    expect(b).toBe(a);
    expect(await db.tagCategories.count()).toBe(1);
    const tag = await db.tags.get(a);
    const cat = await db.tagCategories.get(tag!.categoryId!);
    expect(cat?.name).toBe('mistake');
    expect(tag?.color).toBe(cat?.color); // inherits the category color
  });

  it('same name in different categories = different tags', async () => {
    const a = await findOrCreateTag(db, 'chased', 'trade');
    const b = await findOrCreateTag(db, 'mistake: chased', 'trade');
    expect(a).not.toBe(b);
  });
});

describe('rename / merge / delete', () => {
  it('rename can move a tag to another category, and refuses clashes', async () => {
    const id = await findOrCreateTag(db, 'fomo', 'trade');
    await findOrCreateTag(db, 'emotion: greed', 'trade');
    await renameTag(db, id, 'emotion: FOMO');
    const tag = await db.tags.get(id);
    expect(tag?.name).toBe('FOMO');
    expect((await db.tagCategories.get(tag!.categoryId!))?.name).toBe('emotion');
    await expect(renameTag(db, id, 'emotion: greed')).rejects.toThrow('Merge');
  });

  it('merge rewrites trades and days without duplicates', async () => {
    const fomo = await findOrCreateTag(db, 'fomo', 'trade');
    const fomo2 = await findOrCreateTag(db, 'emotion: FOMO', 'trade');
    const other = await findOrCreateTag(db, 'trend day', 'trade');
    await updateJournal(db, 't1', { tagIds: [fomo, other] });
    await updateJournal(db, 't2', { tagIds: [fomo, fomo2] });
    await addDay('2026-12-08', [fomo]);

    await mergeTags(db, fomo, fomo2);

    expect(await tagsOf('t1')).toEqual([fomo2, other]);
    expect(await tagsOf('t2')).toEqual([fomo2]);
    expect((await db.days.get(dayIdFor('2026-12-08')))?.tagIds).toEqual([fomo2]);
    expect((await db.tags.get(fomo))?.deleted).toBe(true);
  });

  it('a deleted tag stays on its trades and days, and typing it again brings it back', async () => {
    const a = await findOrCreateTag(db, 'mistake: chased', 'trade');
    const b = await findOrCreateTag(db, 'b', 'trade');
    await updateJournal(db, 't1', { tagIds: [a, b] });
    await addDay('2026-12-08', [a]);
    await deleteTag(db, a);
    expect((await db.tags.get(a))?.deleted).toBe(true);
    expect(await tagsOf('t1')).toEqual([a, b]);
    expect((await db.days.get(dayIdFor('2026-12-08')))?.tagIds).toEqual([a]);
    // Another kind or category is another tag; the same kind, category and name is this one.
    expect(await findOrCreateTag(db, 'chased', 'trade')).not.toBe(a);
    expect(await findOrCreateTag(db, 'mistake: chased', 'day')).not.toBe(a);
    expect(await findOrCreateTag(db, 'Mistake: CHASED', 'trade')).toBe(a);
    expect(await db.tags.get(a)).toMatchObject({ deleted: false, name: 'CHASED' });
  });

  it('usage counts trades and days', async () => {
    const a = await findOrCreateTag(db, 'a', 'trade');
    await db.trades.put({ id: 't1', deleted: false } as never);
    await updateJournal(db, 't1', { tagIds: [a] });
    await updateJournal(db, 'gone-trade', { tagIds: [a] }); // no live trade: not counted
    await addDay('2026-12-08', [a]);
    expect((await tagUsage(db)).get(a)).toEqual({ trades: 1, days: 1 });
  });
});

describe('categories', () => {
  it('recolor applies to all tags in the category', async () => {
    const a = await findOrCreateTag(db, 'mistake: a', 'trade');
    const b = await findOrCreateTag(db, 'mistake: b', 'trade');
    const catId = (await db.tags.get(a))!.categoryId!;
    await recolorCategory(db, catId, '#000000');
    expect((await db.tags.get(a))?.color).toBe('#000000');
    expect((await db.tags.get(b))?.color).toBe('#000000');
  });

  it('rename refuses ":" and duplicates', async () => {
    const a = await findOrCreateTag(db, 'mistake: a', 'trade');
    await findOrCreateTag(db, 'emotion: b', 'trade');
    const catId = (await db.tags.get(a))!.categoryId!;
    await expect(renameCategory(db, catId, 'x:y')).rejects.toThrow();
    await expect(renameCategory(db, catId, 'EMOTION')).rejects.toThrow('already exists');
    await renameCategory(db, catId, 'errors');
    expect((await db.tagCategories.get(catId))?.name).toBe('errors');
  });

  it('delete makes tags uncategorized, merging with same-named uncategorized tags', async () => {
    const plain = await findOrCreateTag(db, 'chased', 'trade');
    const inCat = await findOrCreateTag(db, 'mistake: chased', 'trade');
    const solo = await findOrCreateTag(db, 'mistake: late', 'trade');
    await updateJournal(db, 't1', { tagIds: [inCat, solo] });
    const catId = (await db.tags.get(inCat))!.categoryId!;

    await deleteCategory(db, catId);

    expect(await tagsOf('t1')).toEqual([plain, solo]);
    expect((await db.tags.get(solo))?.categoryId).toBeNull();
    expect((await db.tags.get(inCat))?.deleted).toBe(true);
  });
});

describe('trade tags and day tags', () => {
  it('the same name is a different tag in each kind', async () => {
    const trade = await findOrCreateTag(db, 'tired', 'trade');
    const day = await findOrCreateTag(db, 'Tired', 'day');
    expect(day).not.toBe(trade);
    expect((await db.tags.get(day))?.kind).toBe('day');
    expect(await findOrCreateTag(db, 'tired', 'day')).toBe(day);
  });

  it('rename only clashes within the kind', async () => {
    await findOrCreateTag(db, 'tired', 'trade');
    const day = await findOrCreateTag(db, 'sleepy', 'day');
    await renameTag(db, day, 'tired');
    expect((await db.tags.get(day))?.name).toBe('tired');
  });

  it('a trade tag and a day tag cannot be merged', async () => {
    const trade = await findOrCreateTag(db, 'a', 'trade');
    const day = await findOrCreateTag(db, 'b', 'day');
    await expect(mergeTags(db, trade, day)).rejects.toThrow('can’t be merged');
  });

  it('deleting a category merges a tag only with an uncategorized tag of its kind', async () => {
    await findOrCreateTag(db, 'tired', 'trade');
    const inCat = await findOrCreateTag(db, 'sleep: tired', 'day');
    await deleteCategory(db, (await db.tags.get(inCat))!.categoryId!);
    expect(await db.tags.get(inCat)).toMatchObject({ deleted: false, categoryId: null, kind: 'day' });
  });
});
