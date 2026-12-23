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
import Dexie, { type Table } from 'dexie';
import { DEFAULT_CONTRACT_SPECS } from '../domain/contracts';
import { newBase, seedIdFor } from '../domain/ids';
import { sortTagKinds } from '../domain/tagKinds';
import type {
  ContractSpec,
  Day,
  Fill,
  Grade,
  ImportBatch,
  LevelName,
  Screenshot,
  Setting,
  Playbook,
  Tag,
  TagCategory,
  Trade,
  TradeJournal,
} from '../domain/types';

export const SCHEMA_VERSION = 5;
export const DEFAULT_GRADES = ['A+', 'A', 'B', 'C', 'D', 'F'];
/** createdAt/updatedAt of records seeded on first run (older than any real edit). */
export const SEED_TIME = '2000-01-01T00:00:00.000Z';
export const DEFAULT_LEVEL_NAMES = ['PDH', 'PDL', 'PDC', 'ONH', 'ONL', 'VWAP', 'POC', 'VAH', 'VAL'];

export class JournalDB extends Dexie {
  fills!: Table<Fill, string>;
  trades!: Table<Trade, string>;
  tradeJournals!: Table<TradeJournal, string>;
  days!: Table<Day, string>;
  levelNames!: Table<LevelName, string>;
  playbooks!: Table<Playbook, string>;
  grades!: Table<Grade, string>;
  tagCategories!: Table<TagCategory, string>;
  tags!: Table<Tag, string>;
  contractSpecs!: Table<ContractSpec, string>;
  screenshots!: Table<Screenshot, string>;
  importBatches!: Table<ImportBatch, string>;
  settings!: Table<Setting, string>;

  constructor(name = 'trade-journal') {
    super(name);

    // Version 4 is the first and only layout: databases from before it (which only ever held
    // sample data) are emptied and reseeded once on upgrade.
    this.version(4)
      .stores({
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
      })
      .upgrade(async (tx) => {
        for (const t of tx.db.tables) await tx.table(t.name).clear();
        await seedDefaults(tx.table.bind(tx));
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

    // Runs once, when the database is first created: fill in sensible defaults.
    // Seeded records get deterministic IDs and a fixed old timestamp, so every device
    // seeds identical records, and when syncing any real edit (newer) beats a fresh default.
    this.on('populate', (tx) => {
      void seedDefaults(tx.table.bind(tx));
    });
  }
}

/** The default records of a brand-new database. `table` gives a table by name. */
export function seedDefaults(table: (name: string) => Table): Promise<unknown> {
  return Promise.all([
    table('contractSpecs').bulkAdd(
      DEFAULT_CONTRACT_SPECS.map((s) => ({ ...newBase(seedIdFor('contractSpecs', s.root), SEED_TIME), ...s })),
    ),
    table('grades').bulkAdd(
      DEFAULT_GRADES.map((label, i) => ({ ...newBase(seedIdFor('grades', label), SEED_TIME), label, sortOrder: i })),
    ),
    table('levelNames').bulkAdd(
      DEFAULT_LEVEL_NAMES.map((name) => ({ ...newBase(seedIdFor('levelNames', name), SEED_TIME), name, archived: false })),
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
