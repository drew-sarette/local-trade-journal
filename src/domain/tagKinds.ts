/**
 * Version 5 gave every tag a kind (trade or day). This sorts the tags of older data, in a
 * database being upgraded or in an older backup or sync file. Pure and deterministic, so
 * every device sorts the same data the same way.
 *
 * - Used on days only → a day tag.
 * - Used on trades, or not used → a trade tag.
 * - Used on both → stays a trade tag, and its days get a day-tag twin of it (same name,
 *   category and color; a fixed id from the tag's id), so nothing is lost.
 */
import { dayTagIdFor } from './ids';

type Row = Record<string, unknown>;
export interface TagTables {
  tags: Row[];
  tradeJournals: Row[];
  days: Row[];
}

const alive = (r: Row) => !r.deleted;
const tagIdsOf = (r: Row) => (Array.isArray(r.tagIds) ? (r.tagIds as string[]) : []);

export function sortTagKinds({ tags, tradeJournals, days }: TagTables): { tags: Row[]; days: Row[] } {
  const onTrades = new Set(tradeJournals.filter(alive).flatMap(tagIdsOf));
  const onDays = new Set(days.filter(alive).flatMap(tagIdsOf));
  const twins = new Map<string, string>(); // tag id → its day twin's id
  const out: Row[] = [];
  for (const tag of tags) {
    if (tag.kind === 'trade' || tag.kind === 'day') {
      out.push(tag);
      continue;
    }
    const id = tag.id as string;
    const kind = onDays.has(id) && !onTrades.has(id) ? 'day' : 'trade';
    out.push({ ...tag, kind });
    if (kind === 'trade' && onDays.has(id) && !tag.deleted) {
      const twinId = dayTagIdFor(id);
      twins.set(id, twinId);
      out.push({ ...tag, id: twinId, kind: 'day' });
    }
  }
  const outDays = days.map((d) => {
    const ids = tagIdsOf(d);
    return ids.some((id) => twins.has(id)) ? { ...d, tagIds: ids.map((id) => twins.get(id) ?? id) } : d;
  });
  return { tags: out, days: outDays };
}

/** The tables of an older (version 4) backup or sync file, with its tags sorted. */
export function upgradeV4Tables<T extends Record<string, Row[]>>(tables: T): T {
  const sorted = sortTagKinds({ tags: tables.tags ?? [], tradeJournals: tables.tradeJournals ?? [], days: tables.days ?? [] });
  return { ...tables, ...(tables.tags ? { tags: sorted.tags } : {}), ...(tables.days ? { days: sorted.days } : {}) } as T;
}
