/**
 * Tags and tag categories.
 *
 * Every tag is a trade tag or a day tag (Tag.kind). Names are unique within a kind and
 * category, so "tired" can be both a trade tag and a day tag. Categories are shared.
 *
 * Trades (tradeJournals.tagIds) and days (days.tagIds) store tag *ids*, so renaming or
 * recoloring a tag shows up everywhere without touching them. Merging rewrites those lists,
 * inside one transaction. Deleting doesn't: tags are a named list (domain/namedLists.ts), so a
 * deleted tag stays on its trades and days until changed there, and typing it again brings it back.
 */
import { newBase, nowIso } from '../domain/ids';
import { colorForName, parseTagInput, sameName } from '../domain/tags';
import type { Tag, TagCategory, TagKind } from '../domain/types';
import type { JournalDB } from './schema';

const aliveTags = async (db: JournalDB) => (await db.tags.toArray()).filter((t) => !t.deleted);
const aliveCategories = async (db: JournalDB) => (await db.tagCategories.toArray()).filter((c) => !c.deleted);

/** Find a category by name (any case) or create it. */
async function findOrCreateCategory(db: JournalDB, name: string): Promise<TagCategory> {
  const existing = (await aliveCategories(db)).find((c) => sameName(c.name, name));
  if (existing) return existing;
  const category: TagCategory = { ...newBase(), name, color: colorForName(name) };
  await db.tagCategories.add(category);
  return category;
}

/**
 * Turn typed text ("mistake: chased" or "fomo") into the id of a tag of that kind, creating
 * the tag (and its category) if needed. A deleted tag of that kind, category and name comes back
 * instead of a new one, so the trades and days that still have it are on the list again.
 */
export async function findOrCreateTag(db: JournalDB, text: string, kind: TagKind): Promise<string> {
  const parsed = parseTagInput(text);
  if (!parsed) throw new Error('Tag cannot be empty.');
  return db.transaction('rw', db.tags, db.tagCategories, async () => {
    const category = parsed.category ? await findOrCreateCategory(db, parsed.category) : null;
    const categoryId = category?.id ?? null;
    const same = (await db.tags.toArray()).filter((t) => t.kind === kind && t.categoryId === categoryId && sameName(t.name, parsed.name));
    const existing = same.find((t) => !t.deleted);
    if (existing) return existing.id;
    const deleted = same.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
    if (deleted) {
      await db.tags.update(deleted.id, { name: parsed.name, deleted: false, updatedAt: nowIso() });
      return deleted.id;
    }
    const tag: Tag = { ...newBase(), name: parsed.name, kind, categoryId, color: category?.color ?? colorForName(parsed.name) };
    await db.tags.add(tag);
    return tag.id;
  });
}

/** Rename a tag. "category: name" also moves it to that category. */
export async function renameTag(db: JournalDB, id: string, text: string): Promise<void> {
  const parsed = parseTagInput(text);
  if (!parsed) throw new Error('Tag cannot be empty.');
  await db.transaction('rw', db.tags, db.tagCategories, async () => {
    const categoryId = parsed.category ? (await findOrCreateCategory(db, parsed.category)).id : null;
    const all = await aliveTags(db);
    const kind = all.find((t) => t.id === id)?.kind;
    const clash = all.find((t) => t.id !== id && t.kind === kind && t.categoryId === categoryId && sameName(t.name, parsed.name));
    if (clash) throw new Error(`A tag named "${text.trim()}" already exists. Use Merge to combine them.`);
    await db.tags.update(id, { name: parsed.name, categoryId, updatedAt: nowIso() });
  });
}

export async function recolorTag(db: JournalDB, id: string, color: string): Promise<void> {
  await db.tags.update(id, { color, updatedAt: nowIso() });
}

/** Replace `fromId` with `toId` (or just remove it, if toId is null) in every trade and day. */
async function rewriteTagRefs(db: JournalDB, fromId: string, toId: string | null): Promise<void> {
  const now = nowIso();
  const swap = (ids: string[]) => [...new Set(ids.map((id) => (id === fromId ? toId : id)).filter((id): id is string => id !== null))];
  const journals = await db.tradeJournals.where('tagIds').equals(fromId).toArray();
  await db.tradeJournals.bulkPut(journals.map((j) => ({ ...j, tagIds: swap(j.tagIds), updatedAt: now })));
  const days = await db.days.where('tagIds').equals(fromId).toArray();
  await db.days.bulkPut(days.map((d) => ({ ...d, tagIds: swap(d.tagIds), updatedAt: now })));
}

/** Merge `sourceId` into `targetId`, of the same kind: everything tagged with the source gets the target instead. */
export async function mergeTags(db: JournalDB, sourceId: string, targetId: string): Promise<void> {
  if (sourceId === targetId) return;
  await db.transaction('rw', db.tags, db.tradeJournals, db.days, async () => {
    const [source, target] = await Promise.all([db.tags.get(sourceId), db.tags.get(targetId)]);
    if (source?.kind !== target?.kind) throw new Error('A trade tag and a day tag can’t be merged.');
    await rewriteTagRefs(db, sourceId, targetId);
    await db.tags.update(sourceId, { deleted: true, updatedAt: nowIso() });
  });
}

/** Delete a tag. Trades and days tagged with it keep it until changed there (see the top of this file). */
export async function deleteTag(db: JournalDB, id: string): Promise<void> {
  await db.tags.update(id, { deleted: true, updatedAt: nowIso() });
}

/** How many trades and days use each tag. */
export async function tagUsage(db: JournalDB): Promise<Map<string, { trades: number; days: number }>> {
  const usage = new Map<string, { trades: number; days: number }>();
  const bump = (id: string, key: 'trades' | 'days') => {
    const u = usage.get(id) ?? { trades: 0, days: 0 };
    u[key]++;
    usage.set(id, u);
  };
  // Only count journals of trades that still exist.
  const liveTradeIds = new Set((await db.trades.toArray()).filter((t) => !t.deleted).map((t) => t.id));
  for (const j of await db.tradeJournals.toArray()) {
    if (!j.deleted && liveTradeIds.has(j.id)) j.tagIds.forEach((id) => bump(id, 'trades'));
  }
  for (const d of await db.days.toArray()) if (!d.deleted) d.tagIds.forEach((id) => bump(id, 'days'));
  return usage;
}

// ---------- categories ----------

export async function renameCategory(db: JournalDB, id: string, rawName: string): Promise<void> {
  const name = rawName.trim().replace(/\s+/g, ' ');
  if (!name || name.includes(':')) throw new Error('Category names cannot be empty or contain ":".');
  const clash = (await aliveCategories(db)).find((c) => c.id !== id && sameName(c.name, name));
  if (clash) throw new Error(`Category "${clash.name}" already exists.`);
  await db.tagCategories.update(id, { name, updatedAt: nowIso() });
}

/** Recolor a category and all of its tags. */
export async function recolorCategory(db: JournalDB, id: string, color: string): Promise<void> {
  await db.transaction('rw', db.tags, db.tagCategories, async () => {
    const now = nowIso();
    await db.tagCategories.update(id, { color, updatedAt: now });
    const tags = (await db.tags.where('categoryId').equals(id).toArray()).filter((t) => !t.deleted);
    await db.tags.bulkPut(tags.map((t) => ({ ...t, color, updatedAt: now })));
  });
}

/**
 * Delete a category. Its tags become uncategorized; if that would clash with an existing
 * uncategorized tag of the same name, the two are merged.
 */
export async function deleteCategory(db: JournalDB, id: string): Promise<void> {
  await db.transaction('rw', [db.tags, db.tagCategories, db.tradeJournals, db.days], async () => {
    const now = nowIso();
    const all = await aliveTags(db);
    // Deleted tags of the category too, so the trades and days that still have them show them without it.
    for (const tag of (await db.tags.where('categoryId').equals(id).toArray())) {
      const twin = !tag.deleted && all.find((t) => t.kind === tag.kind && t.categoryId === null && sameName(t.name, tag.name));
      if (twin) {
        await rewriteTagRefs(db, tag.id, twin.id);
        await db.tags.update(tag.id, { deleted: true, updatedAt: now });
      } else {
        await db.tags.update(tag.id, { categoryId: null, updatedAt: now });
      }
    }
    await db.tagCategories.update(id, { deleted: true, updatedAt: now });
  });
}
