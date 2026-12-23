/**
 * Named lists that other records point to by id: level names, playbooks and grades (from
 * trades), tags (from trades and days) and expense categories (from expenses). They all
 * follow one model:
 *
 * - A name is used once, ignoring case, among the items not deleted. A tag's name is used once
 *   per kind (trade or day tag) and category; a grade's label once.
 * - Deleting an item keeps its record (deleted: true), so what points to it still shows its
 *   name, until the user changes it there. Nothing is archived.
 * - Adding a name that was deleted brings that item back (db/lists.ts createNamed and addGrade,
 *   db/tags.ts findOrCreateTag), so what still points to it is on the list again.
 *
 * Pure functions, used by the database and file upgrades and after a sync.
 */

type Row = Record<string, unknown>;
export type Tables = Record<string, Row[]>;

/** The lists named by a `name` (created and renamed with db/lists.ts createNamed and renameNamed). */
export type NamedListTable = 'levelNames' | 'playbooks' | 'expenseCategories';
/** Every list that follows this model. */
export type ListTable = NamedListTable | 'tags' | 'grades';

interface NamedList {
  table: ListTable;
  /** Items with the same key are duplicates. */
  key: (row: Row) => string;
  /** The records that point to the list's items, and the field holding the id (or a list of ids). */
  refs: { table: string; field: string }[];
}

const norm = (v: unknown) => String(v ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
const byName = (row: Row) => norm(row.name);

export const NAMED_LISTS: NamedList[] = [
  { table: 'levelNames', key: byName, refs: [{ table: 'tradeJournals', field: 'levelNameIds' }] },
  { table: 'playbooks', key: byName, refs: [{ table: 'tradeJournals', field: 'playbookId' }] },
  { table: 'expenseCategories', key: byName, refs: [{ table: 'expenses', field: 'categoryId' }] },
  {
    table: 'tags',
    key: (t) => `${String(t.kind)}|${String(t.categoryId ?? '')}|${norm(t.name)}`,
    refs: [
      { table: 'tradeJournals', field: 'tagIds' },
      { table: 'days', field: 'tagIds' },
    ],
  },
  { table: 'grades', key: (g) => norm(g.label), refs: [{ table: 'tradeJournals', field: 'gradeId' }] },
];

/** Every table these lists and their references live in. */
export const NAMED_LIST_TABLES = [...new Set(NAMED_LISTS.flatMap((l) => [l.table, ...l.refs.map((r) => r.table)]))];

export const sameListName = (a: string, b: string) => norm(a) === norm(b);

/** Whether `ref` (a record of the list's refTable) points to the item `id`. */
export function refersTo(ref: Row, field: string, id: string): boolean {
  const value = ref[field];
  return Array.isArray(value) ? value.includes(id) : value === id;
}

/**
 * Before version 9 (8 for levels), level names, playbooks and expense categories could be archived: hidden from pickers but kept on the
 * list. Archived items become deleted (what points to them keeps them), and the flag is dropped.
 */
export function retireArchived<R extends Row>(rows: R[], time: string): R[] {
  return rows.map((r) => {
    if (!('archived' in r)) return r;
    const { archived, ...rest } = r;
    return (archived && !r.deleted ? { ...rest, deleted: true, updatedAt: time } : rest) as unknown as R;
  });
}

/**
 * Make names unique in every named list. Of the items not deleted that share a name, the first
 * created is kept and the others are deleted; what pointed to a deleted one points to the kept one.
 * Every device keeps the same one, so two devices that each created "POC" agree after syncing.
 * Returns only the rows that changed, by table (tables without changes are left out).
 */
export function dedupeNamedLists(tables: Tables, time: string): Tables {
  const changed: Record<string, Map<unknown, Row>> = {};
  const current = (table: string) => (tables[table] ?? []).map((r) => changed[table]?.get(r.id) ?? r);
  const save = (table: string, row: Row) => (changed[table] ??= new Map()).set(row.id, row);

  for (const { table, key, refs } of NAMED_LISTS) {
    const replaced = new Map<string, string>();
    const kept = new Map<string, Row>();
    const alive = current(table)
      .filter((r) => !r.deleted)
      .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)) || String(a.id).localeCompare(String(b.id)));
    for (const item of alive) {
      const keeper = kept.get(key(item));
      if (!keeper) kept.set(key(item), item);
      else {
        replaced.set(String(item.id), String(keeper.id));
        save(table, { ...item, deleted: true, updatedAt: time });
      }
    }
    if (!replaced.size) continue;
    for (const { table: refTable, field } of refs) {
      for (const ref of current(refTable)) {
        const value = ref[field];
        if (Array.isArray(value) && value.some((id) => replaced.has(id))) {
          save(refTable, { ...ref, [field]: [...new Set(value.map((id) => replaced.get(id) ?? id))], updatedAt: time });
        } else if (typeof value === 'string' && replaced.has(value)) {
          save(refTable, { ...ref, [field]: replaced.get(value), updatedAt: time });
        }
      }
    }
  }
  return Object.fromEntries(Object.entries(changed).map(([table, rows]) => [table, [...rows.values()]]));
}

/** `rows`, with the changed ones (same id) in place of the originals. */
export function withChanges<R extends Row>(rows: R[], changes: Row[] | undefined): R[] {
  if (!changes?.length) return rows;
  const byId = new Map(changes.map((r) => [r.id, r]));
  return rows.map((r) => (byId.get(r.id) as R | undefined) ?? r);
}
