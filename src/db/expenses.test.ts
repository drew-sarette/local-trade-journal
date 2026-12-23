import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addExpense, deleteExpense, updateExpense } from './expenses';
import { DEFAULT_EXPENSE_CATEGORIES, JournalDB } from './schema';

let db: JournalDB;
beforeEach(async () => {
  db = new JournalDB(`test-${Math.random()}`);
  await db.open();
});
afterEach(() => db.delete());

describe('expenses', () => {
  it('a new database has the default categories', async () => {
    expect((await db.expenseCategories.toArray()).map((c) => c.name).sort()).toEqual([...DEFAULT_EXPENSE_CATEGORIES].sort());
  });

  it('adds, edits and soft-deletes an expense, tidying the fields', async () => {
    const id = await addExpense(db, { date: '2026-12-01', amount: 39.999, categoryId: null, description: '  data feed ' });
    expect(await db.expenses.get(id)).toMatchObject({ amount: 40, description: 'data feed', deleted: false });
    await updateExpense(db, id, { date: '2026-12-02', amount: 10, categoryId: null, description: 'x' });
    expect(await db.expenses.get(id)).toMatchObject({ date: '2026-12-02', amount: 10 });
    await deleteExpense(db, id);
    expect((await db.expenses.get(id))?.deleted).toBe(true);
  });

  it('refuses a missing date or an amount of $0 or less', async () => {
    await expect(addExpense(db, { date: '', amount: 5, categoryId: null, description: '' })).rejects.toThrow('date');
    await expect(addExpense(db, { date: '2026-12-01', amount: 0, categoryId: null, description: '' })).rejects.toThrow('more than $0');
    await expect(addExpense(db, { date: '2026-12-01', amount: NaN, categoryId: null, description: '' })).rejects.toThrow('more than $0');
  });
});
