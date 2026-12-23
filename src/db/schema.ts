/**
 * The IndexedDB database, via Dexie.
 *
 * In `stores()`, each string lists the primary key first, then the indexed fields
 * (fields you can query/sort by quickly). Non-indexed fields are still stored; they
 * just can't be searched by index. Prefixes: `&` = unique, `*` = one index entry per
 * array element, `[a+b]` = compound index.
 *
 * SCHEMA CHANGES: never edit an existing version. Add the next one, e.g.
 * `this.version(5).stores({...}).upgrade(...)`, below this one and bump SCHEMA_VERSION;
 * Dexie upgrades existing databases in place. Only list tables that change.
 */
import Dexie, { type Table, type Transaction } from 'dexie';
import { DEFAULT_CONTRACT_SPECS } from '../domain/contracts';
import { newBase, seedIdFor } from '../domain/ids';
import { addLevelGroups, defaultLevelGroups, defaultLevelNames } from '../domain/levelGroups';
import { dedupeNamedLists, NAMED_LIST_TABLES, retireArchived, withChanges, type NamedListTable } from '../domain/namedLists';
import { sortTagKinds } from '../domain/tagKinds';
import { DEFAULT_TAG_CATEGORIES } from '../domain/tags';
import type {
  ContractSpec,
  Day,
  Expense,
  ExpenseCategory,
  Fill,
  Grade,
  ImportBatch,
  LevelGroup,
  LevelName,
  Screenshot,
  Setting,
  Playbook,
  Tag,
  TagCategory,
  Trade,
  TradeJournal,
} from '../domain/types';

export const SCHEMA_VERSION = 10;
export const DEFAULT_GRADES = ['A+', 'A', 'B+', 'B', 'C+', 'C', 'F'];
/** createdAt/updatedAt of records seeded on first run (older than any real edit). */
export const SEED_TIME = '2000-01-01T00:00:00.000Z';
export const DEFAULT_EXPENSE_CATEGORIES = ['Subscriptions', 'Market data', 'Platform & software', 'Broker fees', 'Prop firm fees', 'Education', 'Hardware', 'Other'];

/** The seeded expense categories (fixed ids and timestamp, like the other defaults). */
export const defaultExpenseCategories = (): ExpenseCategory[] =>
  DEFAULT_EXPENSE_CATEGORIES.map((name) => ({ ...newBase(seedIdFor('expenseCategories', name), SEED_TIME), name }));

/** The layout of version 4, the first one kept (null = a table it removed). */
const V4_STORES: Record<string, string | null> = {
  fills: 'id, &externalId, [account+symbol], time, importBatchId',
  trades: 'id, &key, entryTime, tradingDate, root, symbol, status',
  tradeJournals: 'id, playbookId, gradeId, *tagIds',
  days: 'id, &date, *tagIds',
  levelNames: 'id, name',
  playbooks: 'id, name',
  grades: 'id, sortOrder',
  tagCategories: 'id, name',
  tags: 'id, name, categoryId',
  contractSpecs: 'id, &root',
  screenshots: 'id, tradeId, date',
  importBatches: 'id, importedAt',
  settings: 'id, &key',
  setups: null,
  dayLevels: null,
  priceBars: null,
};

export class JournalDB extends Dexie {
  fills!: Table<Fill, string>;
  trades!: Table<Trade, string>;
  tradeJournals!: Table<TradeJournal, string>;
  days!: Table<Day, string>;
  levelNames!: Table<LevelName, string>;
  levelGroups!: Table<LevelGroup, string>;
  playbooks!: Table<Playbook, string>;
  grades!: Table<Grade, string>;
  tagCategories!: Table<TagCategory, string>;
  tags!: Table<Tag, string>;
  contractSpecs!: Table<ContractSpec, string>;
  screenshots!: Table<Screenshot, string>;
  importBatches!: Table<ImportBatch, string>;
  settings!: Table<Setting, string>;
  expenses!: Table<Expense, string>;
  expenseCategories!: Table<ExpenseCategory, string>;

  constructor(name = 'trade-journal') {
    super(name);

    // Version 4 is the first and only layout: databases from before it (which only ever held
    // sample data) are emptied and reseeded once on upgrade.
    this.version(4)
      .stores(V4_STORES)
      .upgrade(async (tx) => {
        // Only the tables of version 4: later versions' tables are created (and seeded) by their own steps.
        const v4Tables = new Set(Object.keys(V4_STORES).filter((name) => V4_STORES[name] !== null));
        for (const name of v4Tables) await tx.table(name).clear();
        await seedDefaults(tx.table.bind(tx), (name) => v4Tables.has(name));
      });

    // Version 5: every tag is a trade tag or a day tag (see domain/tagKinds.ts).
    this.version(5)
      .stores({})
      .upgrade(async (tx) => {
        const [tags, tradeJournals, days] = await Promise.all(['tags', 'tradeJournals', 'days'].map((t) => tx.table(t).toArray()));
        const sorted = sortTagKinds({ tags, tradeJournals, days });
        await tx.table('tags').bulkPut(sorted.tags);
        await tx.table('days').bulkPut(sorted.days);
        await tx.table('settings').where('key').equals('schemaVersion').modify({ value: 5 });
      });

    // Version 6: expenses, and their categories (seeded with the defaults).
    this.version(6)
      .stores({ expenses: 'id, date, categoryId', expenseCategories: 'id, name' })
      .upgrade(async (tx) => {
        await tx.table('expenseCategories').bulkPut(defaultExpenseCategories());
        await tx.table('settings').where('key').equals('schemaVersion').modify({ value: 6 });
      });

    // Version 7: level groups, each with a color for its levels (see domain/levelGroups.ts).
    this.version(7)
      .stores({ levelGroups: 'id, name', levelNames: 'id, name, groupId' })
      .upgrade(async (tx) => {
        const sorted = addLevelGroups(await tx.table('levelNames').toArray(), SEED_TIME);
        await tx.table('levelNames').bulkPut(sorted.levelNames);
        await tx.table('levelGroups').bulkPut(sorted.levelGroups);
        await tx.table('settings').where('key').equals('schemaVersion').modify({ value: 7 });
      });

    // Version 8: levels are deleted, not archived, and their names are unique (see domain/namedLists.ts).
    this.version(8)
      .stores({})
      .upgrade((tx) => retireAndDedupe(tx, ['levelNames'], 8));

    // Version 9: the same for playbooks and expense categories.
    this.version(9)
      .stores({})
      .upgrade((tx) => retireAndDedupe(tx, ['playbooks', 'expenseCategories'], 9));

    // Version 10: tags and grades too: names unique, and deleting one keeps it on its trades and days.
    this.version(10)
      .stores({})
      .upgrade((tx) => retireAndDedupe(tx, [], 10));

    // Runs once, when the database is first created: fill in sensible defaults.
    // Seeded records get deterministic IDs and a fixed old timestamp, so every device
    // seeds identical records, and when syncing any real edit (newer) beats a fresh default.
    this.on('populate', (tx) => {
      void seedDefaults(tx.table.bind(tx));
    });
  }
}

/** The default records of a brand-new database. `table` gives a table by name; only tables passing `has` are seeded. */
export function seedDefaults(table: (name: string) => Table, has: (name: string) => boolean = () => true): Promise<unknown> {
  return Promise.all([
    has('expenseCategories') && table('expenseCategories').bulkPut(defaultExpenseCategories()),
    table('contractSpecs').bulkAdd(
      DEFAULT_CONTRACT_SPECS.map((s) => ({ ...newBase(seedIdFor('contractSpecs', s.root), SEED_TIME), ...s })),
    ),
    table('grades').bulkAdd(
      DEFAULT_GRADES.map((label, i) => ({ ...newBase(seedIdFor('grades', label), SEED_TIME), label, sortOrder: i })),
    ),
    // A database upgraded from before version 4 gets them from the version 7 step.
    has('levelGroups') && table('levelNames').bulkAdd(defaultLevelNames(SEED_TIME)),
    has('levelGroups') && table('levelGroups').bulkAdd(defaultLevelGroups(SEED_TIME)),
    table('tagCategories').bulkAdd(
      DEFAULT_TAG_CATEGORIES.map((c) => ({ ...newBase(seedIdFor('tagCategories', c.name), SEED_TIME), name: c.name, color: c.color })),
    ),
    table('tags').bulkAdd(
      DEFAULT_TAG_CATEGORIES.flatMap((c) =>
        c.tags.map((name) => ({
          ...newBase(seedIdFor('tags', `${c.kind}|${c.name}|${name}`), SEED_TIME),
          name,
          kind: c.kind,
          categoryId: seedIdFor('tagCategories', c.name),
          color: c.color,
        })),
      ),
    ),
    table('settings').add({ ...newBase(seedIdFor('settings', 'schemaVersion')), key: 'schemaVersion', value: SCHEMA_VERSION }),
  ]);
}

/**
 * Empty every table and put the defaults back, in one transaction, while the app keeps
 * running (unlike deleting the database). `fromSync` marks the writes as made by sync.
 */
export async function clearAllData(db: JournalDB, fromSync = false): Promise<void> {
  await db.transaction('rw', db.tables, async (tx) => {
    if (fromSync) (tx as unknown as { fromSync?: boolean }).fromSync = true;
    for (const t of db.tables) await t.clear();
    await seedDefaults((name) => db.table(name));
  });
}

/** The app's single database instance. */
export const db = new JournalDB();

/** Upgrade step: archived items of these lists become deleted, then every list's names are made unique. */
async function retireAndDedupe(tx: Transaction, retire: NamedListTable[], version: number): Promise<void> {
  const names = NAMED_LIST_TABLES;
  const tables = Object.fromEntries(await Promise.all(names.map(async (n) => [n, await tx.table(n).toArray()] as const)));
  for (const n of retire) tables[n] = retireArchived(tables[n], SEED_TIME);
  const changes = dedupeNamedLists(tables, SEED_TIME);
  for (const n of names) {
    if (retire.includes(n as NamedListTable)) await tx.table(n).bulkPut(withChanges(tables[n], changes[n]));
    else if (changes[n]) await tx.table(n).bulkPut(changes[n]);
  }
  await tx.table('settings').where('key').equals('schemaVersion').modify({ value: version });
}
