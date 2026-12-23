/**
 * Level groups and level colors. Groups are only for display: level names are unique across
 * all of them. A level takes its group's color when it joins the group, and recoloring a group
 * recolors all its levels; a level can then get a color of its own.
 *
 * Level names are created here (in a group); renamed and deleted with the other named lists
 * (db/lists.ts).
 */
import { newBase, nowIso } from '../domain/ids';
import { colorForName, sameName } from '../domain/tags';
import type { LevelGroup } from '../domain/types';
import { createNamed } from './lists';
import type { JournalDB } from './schema';

const aliveGroups = async (db: JournalDB) => (await db.levelGroups.toArray()).filter((g) => !g.deleted);

function cleanName(raw: string): string {
  const name = raw.trim().replace(/\s+/g, ' ');
  if (!name) throw new Error('Name cannot be empty.');
  return name;
}

export async function createLevelGroup(db: JournalDB, rawName: string): Promise<string> {
  const name = cleanName(rawName);
  const clash = (await aliveGroups(db)).find((g) => sameName(g.name, name));
  if (clash) throw new Error(`Group "${clash.name}" already exists.`);
  const group: LevelGroup = { ...newBase(), name, color: colorForName(name) };
  await db.levelGroups.add(group);
  return group.id;
}

export async function renameLevelGroup(db: JournalDB, id: string, rawName: string): Promise<void> {
  const name = cleanName(rawName);
  const clash = (await aliveGroups(db)).find((g) => g.id !== id && sameName(g.name, name));
  if (clash) throw new Error(`Group "${clash.name}" already exists.`);
  await db.levelGroups.update(id, { name, updatedAt: nowIso() });
}

/** Recolor a group and all of its levels. */
export async function recolorLevelGroup(db: JournalDB, id: string, color: string): Promise<void> {
  await db.transaction('rw', db.levelGroups, db.levelNames, async () => {
    const now = nowIso();
    await db.levelGroups.update(id, { color, updatedAt: now });
    const levels = (await db.levelNames.where('groupId').equals(id).toArray()).filter((l) => !l.deleted);
    await db.levelNames.bulkPut(levels.map((l) => ({ ...l, color, updatedAt: now })));
  });
}

/** Delete a group. Its levels are kept, without a group, in their colors. */
export async function deleteLevelGroup(db: JournalDB, id: string): Promise<void> {
  await db.transaction('rw', db.levelGroups, db.levelNames, async () => {
    const now = nowIso();
    const levels = await db.levelNames.where('groupId').equals(id).toArray();
    await db.levelNames.bulkPut(levels.map((l) => ({ ...l, groupId: null, updatedAt: now })));
    await db.levelGroups.update(id, { deleted: true, updatedAt: now });
  });
}

/** Move a level to a group (taking the group's color) or out of its group (keeping its color). */
export async function setLevelGroup(db: JournalDB, levelId: string, groupId: string | null): Promise<void> {
  await db.transaction('rw', db.levelGroups, db.levelNames, async () => {
    const group = groupId ? await db.levelGroups.get(groupId) : undefined;
    await db.levelNames.update(levelId, { groupId, ...(group ? { color: group.color } : {}), updatedAt: nowIso() });
  });
}

export async function recolorLevel(db: JournalDB, id: string, color: string): Promise<void> {
  await db.levelNames.update(id, { color, updatedAt: nowIso() });
}

/**
 * Create a level name, in a group or without one. Names are unique across all groups (groups only
 * give colors): one that exists in this group is returned, and one that exists elsewhere is
 * refused rather than moved. A deleted level of that name comes back instead of a new one, so the
 * trades still marked with it are on the list again (see createNamed).
 */
export async function createLevel(db: JournalDB, rawName: string, groupId: string | null): Promise<string> {
  const name = cleanName(rawName);
  const existing = (await db.levelNames.toArray()).find((l) => !l.deleted && sameName(l.name, name));
  if (existing) {
    if (existing.groupId === groupId) return existing.id;
    const group = existing.groupId ? (await db.levelGroups.get(existing.groupId))?.name : null;
    throw new Error(`"${existing.name}" already exists ${group ? `in ${group}` : 'without a group'}. Level names are unique: move it with its group menu instead.`);
  }
  const id = await createNamed(db, 'levelNames', name);
  // In a group it takes the group's color; without one, a level that came back keeps its color.
  if (groupId || (await db.levelNames.get(id))?.groupId) await setLevelGroup(db, id, groupId);
  return id;
}
