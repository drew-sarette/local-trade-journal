import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setManualExcursion, setTradeChecklistItem, updateJournal } from './journal';
import { JournalDB } from './schema';

let db: JournalDB;
beforeEach(async () => {
  db = new JournalDB(`test-${Math.random()}`);
  await db.open();
});
afterEach(() => db.delete());

describe('updateJournal', () => {
  it('creates the entry on first edit, with the trade id', async () => {
    await updateJournal(db, 'trade-1', { notes: 'clean break of PDH' });
    const j = await db.tradeJournals.get('trade-1');
    expect(j).toMatchObject({ id: 'trade-1', notes: 'clean break of PDH', tagIds: [], deleted: false });
  });

  it('updates only the given fields and bumps updatedAt', async () => {
    await updateJournal(db, 'trade-1', { notes: 'a', stopPrice: 100 });
    const before = (await db.tradeJournals.get('trade-1'))!;
    await new Promise((r) => setTimeout(r, 5));
    await updateJournal(db, 'trade-1', { notes: 'b' });
    const after = (await db.tradeJournals.get('trade-1'))!;
    expect(after).toMatchObject({ notes: 'b', stopPrice: 100, createdAt: before.createdAt });
    expect(after.updatedAt > before.updatedAt).toBe(true);
  });
});

describe('setTradeChecklistItem', () => {
  it('ticks and unticks playbook checklist items on a trade', async () => {
    const a = { id: 'a', label: 'Volume on the break' };
    const b = { id: 'b', label: 'Stop under the range' };
    await Promise.all([setTradeChecklistItem(db, 't1', a, true), setTradeChecklistItem(db, 't1', b, true)]);
    expect((await db.tradeJournals.get('t1'))?.checklist).toEqual(expect.arrayContaining([a, b]));
    await setTradeChecklistItem(db, 't1', a, false);
    expect((await db.tradeJournals.get('t1'))?.checklist).toEqual([b]);
  });
});

describe('setManualExcursion', () => {
  it('stores values and marks them manual', async () => {
    await setManualExcursion(db, 't', { maePoints: 4.5 });
    await setManualExcursion(db, 't', { mfePoints: 12 });
    expect(await db.tradeJournals.get('t')).toMatchObject({ maePoints: 4.5, mfePoints: 12, excursionSource: 'manual' });
  });

  it('clears the source when both values are removed', async () => {
    await setManualExcursion(db, 't', { maePoints: 1, mfePoints: 2 });
    await setManualExcursion(db, 't', { maePoints: null, mfePoints: null });
    expect(await db.tradeJournals.get('t')).toMatchObject({ maePoints: null, mfePoints: null, excursionSource: null });
  });

  it('rejects negative values', async () => {
    await expect(setManualExcursion(db, 't', { maePoints: -1 })).rejects.toThrow();
  });
});
