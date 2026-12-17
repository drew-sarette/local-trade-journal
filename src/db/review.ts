/**
 * The "Reviewed" checkbox on trades and days. A trade's flag lives in its journal entry,
 * a day's in its day record (both created on first use, like any other edit).
 * Only the trade page and the day page change it; lists just show a check mark.
 */
import { nowIso } from '../domain/ids';
import { updateDay } from './days';
import { updateJournal } from './journal';
import type { JournalDB } from './schema';

export async function setTradeReviewed(db: JournalDB, tradeId: string, reviewed: boolean): Promise<void> {
  await updateJournal(db, tradeId, { reviewedAt: reviewed ? nowIso() : null });
}

export async function setDayReviewed(db: JournalDB, date: string, reviewed: boolean): Promise<void> {
  await updateDay(db, date, { reviewedAt: reviewed ? nowIso() : null });
}

/** Dates (YYYY-MM-DD) whose day is marked reviewed. */
export async function reviewedDates(db: JournalDB): Promise<Set<string>> {
  return new Set((await db.days.toArray()).filter((d) => !d.deleted && d.reviewedAt).map((d) => d.date));
}
