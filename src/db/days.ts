/**
 * Day records (tags, notes, loss limit and profit target of a calendar day). Created on the first edit, with a
 * deterministic id from the date, so the same day never gets two records.
 */
import { dayIdFor, newBase, nowIso } from '../domain/ids';
import type { Day } from '../domain/types';
import type { JournalDB } from './schema';

export async function updateDay(db: JournalDB, date: string, patch: Partial<Pick<Day, 'tagIds' | 'notes' | 'reviewedAt' | 'lossLimit' | 'profitTarget'>>): Promise<void> {
  const id = dayIdFor(date);
  await db.transaction('rw', db.days, async () => {
    const existing = await db.days.get(id);
    // A deleted day starts over empty.
    const base = existing?.deleted ? { ...existing, tagIds: [], notes: '', reviewedAt: null, lossLimit: null, profitTarget: null } : existing;
    if (base) await db.days.put({ ...base, ...patch, deleted: false, updatedAt: nowIso() });
    else await db.days.add({ ...newBase(id), date, tagIds: [], notes: '', ...patch });
  });
}

/** Dates that have day notes/tags/limits, key levels or screenshots (used to list days without trades too). */
export async function datesWithDayContent(db: JournalDB): Promise<Set<string>> {
  const [days, levels, shots] = await Promise.all([db.days.toArray(), db.dayLevels.toArray(), db.screenshots.toArray()]);
  const dates = new Set<string>();
  for (const d of days) if (!d.deleted && (d.notes.trim() || d.tagIds.length || d.lossLimit != null || d.profitTarget != null)) dates.add(d.date);
  for (const l of levels) if (!l.deleted) dates.add(l.date);
  for (const s of shots) if (!s.deleted && s.date) dates.add(s.date);
  return dates;
}
