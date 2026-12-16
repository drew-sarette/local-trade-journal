import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { dayIdFor } from '../domain/ids';
import { datesWithDayContent, updateDay } from './days';
import { addDayLevel } from './lists';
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

describe('datesWithDayContent', () => {
  it('includes days with notes, tags or levels, not empty ones', async () => {
    await updateDay(db, '2026-12-01', { notes: 'x' });
    await updateDay(db, '2026-12-02', { tagIds: ['t'] });
    await updateDay(db, '2026-12-03', { notes: '  ' });
    await addDayLevel(db, '2026-12-04', 'some-level-name');
    expect([...(await datesWithDayContent(db))].sort()).toEqual(['2026-12-01', '2026-12-02', '2026-12-04']);
  });
});
