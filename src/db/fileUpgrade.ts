/**
 * Backups and Drive sync files from older schema versions (4 and up) are read as the current
 * one, by the same steps as the database upgrades in schema.ts.
 */
import { addLevelGroups } from '../domain/levelGroups';
import { dedupeNamedLists, NAMED_LISTS, retireArchived, withChanges } from '../domain/namedLists';
import { sortTagKinds } from '../domain/tagKinds';
import { defaultExpenseCategories, SEED_TIME } from './schema';

type Tables = Record<string, Record<string, unknown>[]>;

export function upgradeFileTables<T extends Tables>(tables: T, fromVersion: number): T {
  let out: Tables = tables;
  if (fromVersion < 5) {
    // Version 5: every tag is a trade tag or a day tag.
    const sorted = sortTagKinds({ tags: out.tags ?? [], tradeJournals: out.tradeJournals ?? [], days: out.days ?? [] });
    out = { ...out, ...(out.tags ? { tags: sorted.tags } : {}), ...(out.days ? { days: sorted.days } : {}) };
  }
  if (fromVersion < 6) {
    // Version 6: expenses, and the default expense categories.
    out = { ...out, expenses: out.expenses ?? [], expenseCategories: out.expenseCategories ?? (defaultExpenseCategories() as unknown as Tables[string]) };
  }
  if (fromVersion < 7) {
    // Version 7: level groups, and a group and color on every level name.
    const sorted = addLevelGroups(out.levelNames ?? [], SEED_TIME);
    out = { ...out, levelNames: sorted.levelNames, levelGroups: out.levelGroups ?? (sorted.levelGroups as unknown as Tables[string]) };
  }
  if (fromVersion < 10) {
    // Versions 8 to 10: named lists are deleted, not archived, and their names are unique (domain/namedLists.ts).
    const retired: Tables = { ...out };
    for (const { table } of NAMED_LISTS) if (out[table]) retired[table] = retireArchived(out[table], SEED_TIME);
    const changes = dedupeNamedLists(retired, SEED_TIME);
    out = Object.fromEntries(Object.entries(retired).map(([name, rows]) => [name, withChanges(rows, changes[name])]));
  }
  return out as T;
}
