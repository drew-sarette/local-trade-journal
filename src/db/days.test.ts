import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { dayIdFor } from '../domain/ids';
import { datesWithDayContent, setChecklistItem, updateDay } from './days';
import { JournalDB } from './schema';

let db: JournalDB;
beforeEach(async () => {
  db = new JournalDB(`test-${Math.random()}`);
  await db.open();
});
afterEach(() => db.delete());

describe('updateDay', () => {
  it('creates one record per date and patches it', async () => {
    await updateDay(db, '2026-12-08', { notes: 'choppy open' });
    await updateDay(db, '2026-12-08', { tagIds: ['t1'] });
    expect(await db.days.count()).toBe(1);
    expect(await db.days.get(dayIdFor('2026-12-08'))).toMatchObject({ date: '2026-12-08', notes: 'choppy open', tagIds: ['t1'] });
  });
});

describe('day limits', () => {
  it('saves a loss limit and profit target, and clears them when a deleted day starts over', async () => {
    await updateDay(db, '2026-12-08', { lossLimit: 500, profitTarget: 300 });
    expect(await db.days.get(dayIdFor('2026-12-08'))).toMatchObject({ lossLimit: 500, profitTarget: 300 });
    expect(await datesWithDayContent(db)).toEqual(new Set(['2026-12-08']));
    await db.days.update(dayIdFor('2026-12-08'), { deleted: true });
    await updateDay(db, '2026-12-08', { notes: 'again' });
    expect(await db.days.get(dayIdFor('2026-12-08'))).toMatchObject({ lossLimit: null, profitTarget: null, notes: 'again' });
  });
});

describe('day checklist', () => {
  it('ticks and unticks items, keeping the wording they had when ticked', async () => {
    const plan = { id: 'plan', label: 'Followed my plan' };
    const levels = { id: 'levels', label: 'Marked key levels' };
    await Promise.all([setChecklistItem(db, '2026-12-08', plan, true), setChecklistItem(db, '2026-12-08', levels, true)]);
    expect((await db.days.get(dayIdFor('2026-12-08')))?.checklist).toEqual(expect.arrayContaining([plan, levels]));
    expect(await datesWithDayContent(db)).toEqual(new Set(['2026-12-08']));
    await setChecklistItem(db, '2026-12-08', { ...levels, label: 'renamed' }, false);
    expect((await db.days.get(dayIdFor('2026-12-08')))?.checklist).toEqual([plan]);
  });
});

describe('datesWithDayContent', () => {
  it('includes days with notes or tags, not empty ones (older day levels no longer count)', async () => {
    await updateDay(db, '2026-12-01', { notes: 'x' });
    await updateDay(db, '2026-12-02', { tagIds: ['t'] });
    await updateDay(db, '2026-12-03', { notes: '  ' });
    await db.dayLevels.add({ id: 'old', createdAt: '', updatedAt: '', deleted: false, date: '2026-12-04', levelNameId: 'n' });
    expect([...(await datesWithDayContent(db))].sort()).toEqual(['2026-12-01', '2026-12-02']);
  });
});
