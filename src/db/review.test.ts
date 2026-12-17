import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { updateDay } from './days';
import { importTradovateFiles } from './importService';
import { updateJournal } from './journal';
import { reviewedDates, setDayReviewed, setTradeReviewed } from './review';
import { JournalDB } from './schema';
import { setSetting } from './settings';

const fillsCsv = readFileSync(new URL('../../samples/Fills.csv', import.meta.url), 'utf8');

let db: JournalDB;
beforeEach(async () => {
  db = new JournalDB(`test-${Math.random()}`);
  await db.open();
  await setSetting(db, 'displayTimeZone', 'America/Chicago');
  await importTradovateFiles(db, [{ name: 'Fills.csv', text: fillsCsv }], { accountOverride: null });
});
afterEach(async () => {
  await db.delete();
});

describe('review', () => {
  it('ticks and unticks a trade without touching its journal', async () => {
    const id = (await db.trades.toArray())[0].id;
    await updateJournal(db, id, { notes: 'keep me' });
    await setTradeReviewed(db, id, true);
    expect(await db.tradeJournals.get(id)).toMatchObject({ notes: 'keep me', reviewedAt: expect.any(String) });
    await setTradeReviewed(db, id, false);
    expect((await db.tradeJournals.get(id))?.reviewedAt).toBeNull();
  });

  it('ticks a day, keeping its notes', async () => {
    await updateDay(db, '2026-12-08', { notes: 'plan' });
    await setDayReviewed(db, '2026-12-08', true);
    expect(await reviewedDates(db)).toEqual(new Set(['2026-12-08']));
    expect((await db.days.where('date').equals('2026-12-08').first())?.notes).toBe('plan');
  });
});
