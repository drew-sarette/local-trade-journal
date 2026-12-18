/**
 * Day records (tags, notes, checklist, loss limit and profit target of a calendar day). Created on the first edit, with a
 * deterministic id from the date, so the same day never gets two records.
 */
import { dayIdFor, newBase, nowIso } from '../domain/ids';
import type { ChecklistItem, Day, DayLevel, Screenshot } from '../domain/types';
import type { JournalDB } from './schema';

export async function updateDay(db: JournalDB, date: string, patch: Partial<Pick<Day, 'tagIds' | 'notes' | 'reviewedAt' | 'lossLimit' | 'profitTarget' | 'checklist'>>): Promise<void> {
  const id = dayIdFor(date);
  await db.transaction('rw', db.days, async () => {
    const existing = await db.days.get(id);
    // A deleted day starts over empty.
    const base = existing?.deleted ? { ...existing, tagIds: [], notes: '', reviewedAt: null, lossLimit: null, profitTarget: null, checklist: [] } : existing;
    if (base) await db.days.put({ ...base, ...patch, deleted: false, updatedAt: nowIso() });
    else await db.days.add({ ...newBase(id), date, tagIds: [], notes: '', ...patch });
  });
}

/**
 * Tick or untick one checklist item on a day. Reads the day's latest list in the same
 * transaction, so two quick clicks can't undo each other.
 */
export async function setChecklistItem(db: JournalDB, date: string, item: ChecklistItem, checked: boolean): Promise<void> {
  await db.transaction('rw', db.days, async () => {
    const existing = await db.days.get(dayIdFor(date));
    const current = existing && !existing.deleted ? (existing.checklist ?? []) : [];
    const rest = current.filter((c) => c.id !== item.id);
    await updateDay(db, date, { checklist: checked ? [...rest, { id: item.id, label: item.label }] : rest });
  });
}

/** Everything the pages need from the day records, built from one read of each table. */
export interface DayIndex {
  /** Live day records by date. */
  dayByDate: Map<string, Day>;
  /** Dates with day notes/tags/limits, key levels or screenshots (so days without trades are listed too). */
  datesWithContent: Set<string>;
  /** Dates whose day is ticked Reviewed. */
  reviewed: Set<string>;
  /** Day-journal tags by date. */
  tagsByDate: Map<string, string[]>;
}

export function buildDayIndex(days: Day[], levels: DayLevel[], shots: Screenshot[]): DayIndex {
  const dayByDate = new Map<string, Day>();
  const datesWithContent = new Set<string>();
  const reviewed = new Set<string>();
  const tagsByDate = new Map<string, string[]>();
  for (const d of days) {
    if (d.deleted) continue;
    dayByDate.set(d.date, d);
    tagsByDate.set(d.date, d.tagIds);
    if (d.reviewedAt) reviewed.add(d.date);
    if (d.notes.trim() || d.tagIds.length || d.lossLimit != null || d.profitTarget != null || d.checklist?.length) datesWithContent.add(d.date);
  }
  for (const l of levels) if (!l.deleted) datesWithContent.add(l.date);
  for (const s of shots) if (!s.deleted && s.date) datesWithContent.add(s.date);
  return { dayByDate, datesWithContent, reviewed, tagsByDate };
}

export async function loadDayIndex(db: JournalDB): Promise<DayIndex> {
  const [days, levels, shots] = await Promise.all([db.days.toArray(), db.dayLevels.toArray(), db.screenshots.toArray()]);
  return buildDayIndex(days, levels, shots);
}

/** Dates that have day notes/tags/limits, key levels or screenshots (used to list days without trades too). */
export async function datesWithDayContent(db: JournalDB): Promise<Set<string>> {
  return (await loadDayIndex(db)).datesWithContent;
}
