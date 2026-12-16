/**
 * Screenshot links on a trade or a day. Deleting is a soft delete (deleted: true),
 * like every other record, so a future sync can pass the deletion on.
 */
import { newBase, nowIso, randomId } from '../domain/ids';
import { parseScreenshotUrl } from '../domain/screenshots';
import type { Screenshot } from '../domain/types';
import type { JournalDB } from './schema';

/** Who the screenshot belongs to: a trade (by id) or a day (by date). */
export type ScreenshotOwner = { tradeId: string } | { date: string };

/** Add a link. Throws (with a readable message) if the URL isn't a web link. */
export async function addScreenshot(db: JournalDB, owner: ScreenshotOwner, url: string, caption = ''): Promise<Screenshot> {
  const link = parseScreenshotUrl(url);
  const shot: Screenshot = {
    ...newBase(randomId()),
    tradeId: 'tradeId' in owner ? owner.tradeId : null,
    date: 'date' in owner ? owner.date : null,
    url: link.url,
    caption: caption.trim(),
  };
  await db.screenshots.add(shot);
  return shot;
}

export async function updateScreenshotCaption(db: JournalDB, id: string, caption: string): Promise<void> {
  await db.screenshots.update(id, { caption: caption.trim(), updatedAt: nowIso() });
}

export async function deleteScreenshot(db: JournalDB, id: string): Promise<void> {
  await db.screenshots.update(id, { deleted: true, updatedAt: nowIso() });
}

/** Live (not deleted) screenshots of a trade or day, oldest first. */
export async function screenshotsFor(db: JournalDB, owner: ScreenshotOwner): Promise<Screenshot[]> {
  const rows =
    'tradeId' in owner
      ? await db.screenshots.where('tradeId').equals(owner.tradeId).toArray()
      : await db.screenshots.where('date').equals(owner.date).toArray();
  return rows.filter((s) => !s.deleted).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
