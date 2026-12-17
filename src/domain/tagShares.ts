/**
 * How often each tag and tag group (category) appears on a set of trades, for the
 * tag pie chart. Pure. A trade with several tags counts once under each of them, so
 * shares are of all tag uses, not of trades.
 */
import type { TradeRow } from './tradeRows';
import type { Tag, TagCategory } from './types';

export const UNCATEGORIZED_ID = '__uncategorized__';
/** Scope meaning every tag, in every group. */
export const ALL_GROUPS = 'all';
/** Color of the "no group" ring segment (a neutral gray that reads in light and dark mode). */
export const UNCATEGORIZED_COLOR = '#8c97a5';

export interface TagSlice {
  /** Tag id, or `other:<group id>` for small tags folded together. */
  id: string;
  name: string;
  color: string;
  count: number;
  /** The tags in the slice: one, or several for a folded slice. */
  tagIds: string[];
  /** For a folded slice: the names of the tags in it. */
  folded?: string[];
}

export interface GroupSlice {
  id: string; // category id, or UNCATEGORIZED_ID
  name: string;
  color: string;
  count: number;
  tags: TagSlice[];
  /** Every tag of the group that appears (folded ones included). */
  tagIds: string[];
}

export interface TagShares {
  groups: GroupSlice[];
  /** All tag uses (the pie's 100%). */
  total: number;
  /** Trades in the set without any tag in scope (not in the pie). */
  untagged: number;
}

export interface TagShareOptions {
  /** Only tags of this group (a category id, or UNCATEGORIZED_ID for tags without one). Default: all. */
  group?: string;
  /** Tags under this share of all uses are folded together. */
  minShare?: number;
}

/**
 * Tag uses per group and tag, largest first. Tags under `minShare` of all uses are folded
 * into one "other" slice per group (when there are at least two of them), so the outer
 * ring doesn't break into slivers.
 */
export function tagShares(rows: TradeRow[], tags: Tag[], categories: TagCategory[], options: TagShareOptions = {}): TagShares {
  const { group = ALL_GROUPS, minShare = 0.03 } = options;
  const inScope = (t: Tag) => group === ALL_GROUPS || (t.categoryId ?? UNCATEGORIZED_ID) === group;
  const tagById = new Map(tags.filter(inScope).map((t) => [t.id, t]));
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const counts = new Map<string, number>();
  let untagged = 0;
  for (const row of rows) {
    const known = row.tagIds.filter((id) => tagById.has(id));
    if (!known.length) untagged++;
    for (const id of known) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const total = [...counts.values()].reduce((a, b) => a + b, 0);

  const groups = new Map<string, GroupSlice>();
  for (const [id, count] of counts) {
    const tag = tagById.get(id)!;
    const category = tag.categoryId ? categoryById.get(tag.categoryId) : undefined;
    const gid = category?.id ?? UNCATEGORIZED_ID;
    let g = groups.get(gid);
    if (!g) {
      g = { id: gid, name: category?.name ?? 'No group', color: category?.color ?? UNCATEGORIZED_COLOR, count: 0, tags: [], tagIds: [] };
      groups.set(gid, g);
    }
    g.count += count;
    g.tags.push({ id, name: tag.name, color: tag.color, count, tagIds: [id] });
    g.tagIds.push(id);
  }

  const byCount = <T extends { count: number; name: string }>(a: T, b: T) => b.count - a.count || a.name.localeCompare(b.name);
  for (const g of groups.values()) {
    g.tags.sort(byCount);
    const small = g.tags.filter((t) => t.count / total < minShare);
    if (small.length >= 2) {
      g.tags = g.tags.filter((t) => !small.includes(t));
      g.tags.push({
        id: `other:${g.id}`,
        name: `${small.length} other tags`,
        color: g.color,
        count: small.reduce((a, t) => a + t.count, 0),
        tagIds: small.map((t) => t.id),
        folded: small.map((t) => t.name),
      });
    }
  }
  return { groups: [...groups.values()].sort(byCount), total, untagged };
}

/**
 * The tags used most on a set of trades, most first (ties by id for a stable order).
 * Only tags in `known` (the tags that still exist) count.
 */
export function topTags(rows: TradeRow[], known: Set<string>, limit = 5): { id: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const row of rows) for (const id of row.tagIds) if (known.has(id)) counts.set(id, (counts.get(id) ?? 0) + 1);
  return [...counts]
    .map(([id, count]) => ({ id, count }))
    .sort((a, b) => b.count - a.count || a.id.localeCompare(b.id))
    .slice(0, limit);
}
