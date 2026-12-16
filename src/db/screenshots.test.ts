import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { datesWithDayContent } from './days';
import { JournalDB } from './schema';
import { addScreenshot, deleteScreenshot, screenshotsFor, updateScreenshotCaption } from './screenshots';

let db: JournalDB;
beforeEach(async () => {
  db = new JournalDB(`test-${Math.random()}`);
  await db.open();
});
afterEach(() => db.delete());

describe('screenshots', () => {
  it('adds links to a trade or a day, cleaned up', async () => {
    const t = await addScreenshot(db, { tradeId: 'trade-1' }, ' https://www.tradingview.com/x/AbCd1234 ', ' entry ');
    expect(t).toMatchObject({ tradeId: 'trade-1', date: null, url: 'https://www.tradingview.com/x/AbCd1234/', caption: 'entry', deleted: false });
    await addScreenshot(db, { date: '2026-12-16' }, 'https://drive.google.com/open?id=abc');
    expect(await screenshotsFor(db, { tradeId: 'trade-1' })).toHaveLength(1);
    expect((await screenshotsFor(db, { date: '2026-12-16' }))[0]).toMatchObject({
      tradeId: null,
      url: 'https://drive.google.com/file/d/abc/view',
    });
  });

  it('rejects non-web links', async () => {
    await expect(addScreenshot(db, { tradeId: 't' }, 'C:\\shots\\a.png')).rejects.toThrow();
    expect(await db.screenshots.count()).toBe(0);
  });

  it('edits captions and soft-deletes', async () => {
    const s = await addScreenshot(db, { tradeId: 't' }, 'https://example.com/a.png');
    await updateScreenshotCaption(db, s.id, 'exit');
    expect((await db.screenshots.get(s.id))?.caption).toBe('exit');
    await deleteScreenshot(db, s.id);
    expect(await screenshotsFor(db, { tradeId: 't' })).toEqual([]);
    expect((await db.screenshots.get(s.id))?.deleted).toBe(true);
  });

  it('a day with a screenshot counts as a day with content', async () => {
    await addScreenshot(db, { date: '2026-12-05' }, 'https://example.com/a.png');
    expect([...(await datesWithDayContent(db))]).toEqual(['2026-12-05']);
  });
});
