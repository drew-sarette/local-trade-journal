/**
 * User-managed lists: level names, playbooks, expense categories and grades (named lists: see
 * domain/namedLists.ts for their rules; tags are in tags.ts).
 *
 * Trades and expenses refer to these by id, so renaming something updates every one of them.
 * Deleting a named item keeps its record: what points to it still shows it until changed.
 */
import { newBase, nowIso } from '../domain/ids';
import { UNGROUPED_LEVEL_COLOR } from '../domain/levelGroups';
import { dedupeNamedLists, NAMED_LIST_TABLES, NAMED_LISTS, refersTo, sameListName, type ListTable, type NamedListTable } from '../domain/namedLists';
import type { ChecklistItem } from '../domain/types';
import type { JournalDB } from './schema';

export type { ListTable, NamedListTable };

function cleanName(raw: string): string {
  const name = raw.trim().replace(/\s+/g, ' ');
  if (!name) throw new Error('Name cannot be empty.');
  return name;
}

/**
 * Add a level name, playbook or expense category, and return its id. A name already on the list
 * (ignoring case) returns that item. A deleted item of that name comes back (with its name typed
 * as now), so what still points to it is on the list again. Levels: see createLevel, for groups.
 */
export async function createNamed(db: JournalDB, table: NamedListTable, rawName: string): Promise<string> {
  const name = cleanName(rawName);
  return db.transaction('rw', db[table], async () => {
    const all = (await db[table].toArray()).filter((x) => sameListName(x.name, name));
    const existing = all.find((x) => !x.deleted);
    if (existing) return existing.id;
    const deleted = all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
    if (deleted) {
      await db[table].update(deleted.id, { name, deleted: false, updatedAt: nowIso() });
      return deleted.id;
    }
    const base = { ...newBase(), name };
    if (table === 'playbooks') await db.playbooks.add({ ...base, description: '', checklist: [] });
    else if (table === 'levelNames') await db.levelNames.add({ ...base, groupId: null, color: UNGROUPED_LEVEL_COLOR });
    else await db.expenseCategories.add(base);
    return base.id;
  });
}

/** Rename an item. Refused if another item on the list has that name (ignoring case). */
export async function renameNamed(db: JournalDB, table: NamedListTable, id: string, rawName: string): Promise<void> {
  const name = cleanName(rawName);
  const clash = (await db[table].toArray()).find((x) => !x.deleted && x.id !== id && sameListName(x.name, name));
  if (clash) throw new Error(`"${clash.name}" already exists.`);
  await db[table].update(id, { name, updatedAt: nowIso() });
}

/** How many records point to this item: trades, plus days for a tag, or expenses for a category. */
export async function namedUsage(db: JournalDB, table: ListTable, id: string): Promise<number> {
  let count = 0;
  for (const { table: refTable, field } of NAMED_LISTS.find((l) => l.table === table)!.refs) {
    const refs = (await db.table(refTable).toArray()) as Record<string, unknown>[];
    count += refs.filter((r) => !r.deleted && refersTo(r, field, id)).length;
  }
  return count;
}

/**
 * Delete an item from its list. What points to it keeps it (shown as deleted) until changed
 * there; adding the same name again brings it back.
 */
export async function deleteNamed(db: JournalDB, table: ListTable, id: string): Promise<void> {
  await db.table(table).update(id, { deleted: true, updatedAt: nowIso() });
}

/**
 * Merge duplicate names in every named list (e.g. two devices each created "POC", then synced):
 * see dedupeNamedLists. Returns how many items were merged into another.
 */
export async function removeDuplicateNames(db: JournalDB): Promise<number> {
  const names = NAMED_LIST_TABLES;
  return db.transaction('rw', names, async () => {
    const tables = Object.fromEntries(await Promise.all(names.map(async (n) => [n, await db.table(n).toArray()] as const)));
    const changes = dedupeNamedLists(tables, nowIso());
    for (const [n, rows] of Object.entries(changes)) await db.table(n).bulkPut(rows);
    return NAMED_LISTS.reduce((sum, l) => sum + (changes[l.table]?.length ?? 0), 0);
  });
}

// ---------- playbooks ----------

/** Save a playbook's description. */
export async function setPlaybookDescription(db: JournalDB, id: string, description: string): Promise<void> {
  await db.playbooks.update(id, { description, updatedAt: nowIso() });
}

/** Change a playbook's checklist, applying `change` to the latest saved list so quick edits can't undo each other. */
export async function changePlaybookChecklist(db: JournalDB, id: string, change: (list: ChecklistItem[]) => ChecklistItem[]): Promise<void> {
  await db.transaction('rw', db.playbooks, async () => {
    const playbook = await db.playbooks.get(id);
    if (!playbook) return;
    await db.playbooks.put({ ...playbook, checklist: change(playbook.checklist), updatedAt: nowIso() });
  });
}

// ---------- grades ----------

/**
 * Add a grade at the bottom of the scale. A label already on the scale (ignoring case) is refused;
 * a deleted grade with that label comes back instead (at the bottom), so the trades that still
 * have it are on the scale again.
 */
export async function addGrade(db: JournalDB, rawLabel: string): Promise<string> {
  const label = rawLabel.trim();
  if (!label) throw new Error('Grade cannot be empty.');
  return db.transaction('rw', db.grades, async () => {
    const all = await db.grades.toArray();
    const grades = all.filter((g) => !g.deleted);
    if (grades.some((g) => sameListName(g.label, label))) throw new Error(`Grade "${label}" already exists.`);
    const sortOrder = Math.max(-1, ...grades.map((g) => g.sortOrder)) + 1;
    const deleted = all.filter((g) => g.deleted && sameListName(g.label, label)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
    if (deleted) {
      await db.grades.update(deleted.id, { label, sortOrder, deleted: false, updatedAt: nowIso() });
      return deleted.id;
    }
    const record = { ...newBase(), label, sortOrder };
    await db.grades.add(record);
    return record.id;
  });
}

export async function renameGrade(db: JournalDB, id: string, rawLabel: string): Promise<void> {
  const label = rawLabel.trim();
  if (!label) throw new Error('Grade cannot be empty.');
  const clash = (await db.grades.toArray()).find((g) => !g.deleted && g.id !== id && sameListName(g.label, label));
  if (clash) throw new Error(`Grade "${clash.label}" already exists.`);
  await db.grades.update(id, { label, updatedAt: nowIso() });
}

/** Move a grade one place up (-1, better) or down (+1, worse) in the scale. */
export async function moveGrade(db: JournalDB, id: string, direction: -1 | 1): Promise<void> {
  await db.transaction('rw', db.grades, async () => {
    const grades = (await db.grades.orderBy('sortOrder').toArray()).filter((g) => !g.deleted);
    const i = grades.findIndex((g) => g.id === id);
    const j = i + direction;
    if (i < 0 || j < 0 || j >= grades.length) return;
    [grades[i], grades[j]] = [grades[j], grades[i]];
    // Renumber 0..n-1 so the order is always clean.
    const now = nowIso();
    await db.grades.bulkPut(grades.map((g, index) => (g.sortOrder === index ? g : { ...g, sortOrder: index, updatedAt: now })));
  });
}
