/**
 * Deleting trades and days. Like everywhere else, deletes are soft (`deleted: true`)
 * so Google Drive sync passes them on to other devices.
 *
 * A trade is computed from fills, so deleting a trade deletes its fills; the trade itself
 * disappears when trades are rebuilt. Importing a file that contains those fills again
 * brings the trade back (without its old journal entry: see importService).
 * A fill that reversed the position belongs to two trades, so those are deleted together.
 */
import { nowIso } from '../domain/ids';
import type { Trade } from '../domain/types';
import { regroupAllTrades } from './importService';
import type { JournalDB } from './schema';

/**
 * The trades that must be deleted together with these: the trades themselves, plus any
 * trade sharing a fill with them (a reversal), repeated until nothing new is linked.
 * Sorted by entry time.
 */
export async function linkedTrades(db: JournalDB, tradeIds: string[]): Promise<Trade[]> {
  const alive = (await db.trades.toArray()).filter((t) => !t.deleted);
  const tradesByFill = new Map<string, Trade[]>();
  for (const t of alive) {
    for (const a of t.allocations) tradesByFill.set(a.fillId, [...(tradesByFill.get(a.fillId) ?? []), t]);
  }
  const byId = new Map(alive.map((t) => [t.id, t]));
  const found = new Map<string, Trade>();
  const queue = tradeIds.map((id) => byId.get(id)).filter((t): t is Trade => !!t);
  while (queue.length) {
    const t = queue.pop()!;
    if (found.has(t.id)) continue;
    found.set(t.id, t);
    for (const a of t.allocations) queue.push(...(tradesByFill.get(a.fillId) ?? []));
  }
  return [...found.values()].sort((x, y) => x.entryTime.localeCompare(y.entryTime));
}

/**
 * Delete trades (and any trades linked to them, see linkedTrades): their fills, journal
 * entries and screenshots. Returns how many trades were deleted.
 */
export async function deleteTrades(db: JournalDB, tradeIds: string[]): Promise<number> {
  const trades = await linkedTrades(db, tradeIds);
  if (!trades.length) return 0;
  const ids = trades.map((t) => t.id);
  const fillIds = [...new Set(trades.flatMap((t) => t.allocations.map((a) => a.fillId)))];
  const now = nowIso();
  const gone = { deleted: true, updatedAt: now };

  await db.transaction('rw', [db.fills, db.trades, db.tradeJournals, db.screenshots, db.contractSpecs, db.settings], async () => {
    await db.fills.where('id').anyOf(fillIds).modify(gone);
    await db.tradeJournals.where('id').anyOf(ids).modify(gone);
    await db.screenshots.where('tradeId').anyOf(ids).modify(gone);
    await regroupAllTrades(db); // the trades disappear because their fills did
  });
  return trades.length;
}

/** Trades whose trading date is `date`. */
export async function tradesOnDate(db: JournalDB, date: string): Promise<Trade[]> {
  return (await db.trades.where('tradingDate').equals(date).toArray()).filter((t) => !t.deleted);
}

/**
 * Delete a day's journal: notes, tags, screenshots (and day levels from older versions). With `withTrades`,
 * also the trades of that day (and any trades linked to them).
 */
export async function deleteDay(db: JournalDB, date: string, withTrades: boolean): Promise<void> {
  const gone = { deleted: true, updatedAt: nowIso() };
  await db.transaction('rw', [db.days, db.dayLevels, db.screenshots], async () => {
    await db.days.where('date').equals(date).modify(gone);
    await db.dayLevels.where('date').equals(date).modify(gone);
    await db.screenshots.where('date').equals(date).modify(gone);
  });
  if (withTrades) await deleteTrades(db, (await tradesOnDate(db, date)).map((t) => t.id));
}
