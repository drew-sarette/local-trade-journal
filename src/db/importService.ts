/**
 * Importing fills and keeping trades up to date.
 *
 * importFiles: parse (Tradovate Fills or IBKR Flex Trades, detected per file) → skip duplicates
 *   → store new fills → regroupAllTrades.
 * regroupAllTrades: rebuilds every trade from all stored fills and writes only what changed.
 *   Also call it after changing contract specs, the default fee or the display timezone.
 */
import { groupFills, type ComputedTrade } from '../domain/grouping';
import { dedupeFills, reconcileTrades } from '../domain/merge';
import { fillIdFor, newBase, nowIso, randomId, seedIdFor, tradeIdFor } from '../domain/ids';
import { dateInZone } from '../domain/time';
import type { ContractSpec, Fill, ImportSummary, Trade } from '../domain/types';
import { isIbkrTradesCsv, parseIbkrTrades } from '../import/parseIbkr';
import { isTradingViewTradesCsv, parseTradingViewTrades } from '../import/parseTradingViewTrades';
import { parseTradovateFills, type ParsedFill } from '../import/parseTradovate';
import type { JournalDB } from './schema';
import { getAllSettings, setSetting } from './settings';

export interface ImportFile {
  name: string;
  text: string;
}

export interface ImportOptions {
  /** null = use the Account column from the file. A string (possibly empty) overrides it. */
  accountOverride: string | null;
}

export interface RegroupResult {
  created: number;
  updated: number;
  removed: number;
  /** Removed trades that had journal data attached (notes, tags, ...). */
  removedWithJournal: string[];
}

export async function importFiles(
  db: JournalDB,
  files: ImportFile[],
  options: ImportOptions,
): Promise<ImportSummary> {
  const settings = await getAllSettings(db);
  const summary: ImportSummary = {
    fillsRead: 0,
    newFills: 0,
    duplicatesSkipped: 0,
    tradesCreated: 0,
    tradesUpdated: 0,
    tradesRemoved: 0,
    detectedOffset: null,
    warnings: [],
  };

  // 1. Parse every file (no database work yet).
  const parsedFills: ParsedFill[] = [];
  const tickSizes: Record<string, number> = {};
  const pointValues: Record<string, number> = {};
  const offsets = new Set<string>();
  for (const file of files) {
    const ibkr = isIbkrTradesCsv(file.text) ? parseIbkrTrades(file.text) : null;
    const tv = !ibkr && isTradingViewTradesCsv(file.text) ? parseTradingViewTrades(file.text, settings.displayTimeZone) : null;
    const r = ibkr ?? tv ?? parseTradovateFills(file.text, settings.displayTimeZone);
    if (r.error) {
      summary.warnings.push(`${file.name}: ${r.error}`);
      continue;
    }
    r.warnings.forEach((w) => summary.warnings.push(`${file.name}: ${w}`));
    if (ibkr) {
      Object.assign(pointValues, ibkr.pointValues);
      const skipped = Object.entries(ibkr.skippedAssetClasses);
      if (skipped.length) {
        const names: Record<string, string> = { STK: 'stock', OPT: 'option', FOP: 'futures option', CASH: 'forex', CRYPTO: 'crypto', BOND: 'bond' };
        const parts = skipped.map(([cls, n]) => `${n} ${names[cls] ?? cls} row${n === 1 ? '' : 's'}`);
        summary.warnings.push(`${file.name}: skipped ${parts.join(', ')}: only futures are imported.`);
      }
    }
    if (tv) {
      Object.assign(pointValues, tv.pointValues);
      const skipped = Object.entries(tv.skipped);
      if (skipped.length) {
        const parts = skipped.map(([kind, n]) => `${n} ${kind} row${n === 1 ? '' : 's'}`);
        summary.warnings.push(`${file.name}: skipped ${parts.join(', ')}: only futures are imported.`);
      }
    }
    r.detectedOffsets.forEach((o) => offsets.add(o));
    Object.assign(tickSizes, r.tickSizes);
    for (const f of r.fills) {
      parsedFills.push(options.accountOverride === null ? f : { ...f, account: options.accountOverride });
    }
  }
  summary.fillsRead = parsedFills.length;
  summary.detectedOffset = offsets.size ? [...offsets].join(', ') : null;
  if (parsedFills.length === 0) return summary;

  // 2–4 run in one transaction: if anything fails, nothing is saved.
  await db.transaction('rw', [db.fills, db.trades, db.tradeJournals, db.contractSpecs, db.importBatches, db.settings], async () => {
    // 2. Skip fills we already have. Fills that were deleted (their trade was deleted)
    //    count as new: importing them again brings the trade back.
    const stored = await db.fills.toArray();
    const deletedByExternalId = new Map(stored.filter((f) => f.deleted).map((f) => [f.externalId, f]));
    const existingIds = new Set(stored.filter((f) => !f.deleted).map((f) => f.externalId));
    const { newFills, duplicates } = dedupeFills(existingIds, parsedFills);
    summary.newFills = newFills.length;
    summary.duplicatesSkipped = duplicates;

    const batchId = randomId();
    const now = nowIso();
    await db.fills.bulkPut(
      newFills.map((f): Fill => {
        const old = deletedByExternalId.get(f.externalId);
        const base = old ? { ...newBase(old.id, now), createdAt: old.createdAt } : newBase(fillIdFor(f.source, f.externalId), now);
        return { ...base, ...f, importBatchId: batchId };
      }),
    );

    // 3. Make sure every product has a contract spec.
    summary.warnings.push(...(await ensureContractSpecs(db, newFills, tickSizes, pointValues)));

    // 4. Rebuild trades.
    const regroup = await regroupAllTrades(db);
    summary.tradesCreated = regroup.created;
    summary.tradesUpdated = regroup.updated;
    summary.tradesRemoved = regroup.removed;
    if (regroup.removedWithJournal.length) {
      summary.warnings.push(
        `${regroup.removedWithJournal.length} trade(s) with journal notes changed shape after regrouping ` +
          `(earlier fills were added). Their journal entries are kept but no longer linked: ${regroup.removedWithJournal.join('; ')}`,
      );
    }

    await db.importBatches.add({
      ...newBase(batchId, now),
      fileName: files.map((f) => f.name).join(', '),
      importedAt: now,
      summary,
    });
    if (options.accountOverride !== null) await setSetting(db, 'lastImportAccount', options.accountOverride);
  });

  return summary;
}

/**
 * Add a spec for any product root we haven't seen, using the file's tick size and point value
 * when it has them (IBKR's Multiplier is the point value; Tradovate's export has none).
 */
async function ensureContractSpecs(
  db: JournalDB,
  fills: ParsedFill[],
  tickSizes: Record<string, number>,
  pointValues: Record<string, number> = {},
): Promise<string[]> {
  const warnings: string[] = [];
  const known = new Set((await db.contractSpecs.toArray()).filter((s) => !s.deleted).map((s) => s.root));
  const roots = new Set(fills.map((f) => f.root));
  for (const root of roots) {
    if (known.has(root)) continue;
    const spec: ContractSpec = {
      ...newBase(seedIdFor('contractSpecs', root)),
      root,
      pointValue: pointValues[root] ?? 1,
      tickSize: tickSizes[root] ?? 0.01,
    };
    await db.contractSpecs.put(spec);
    warnings.push(
      pointValues[root]
        ? `New product "${root}": added with the file's point value ${pointValues[root]} and tick size ${spec.tickSize}. Check the tick size in Settings → Contracts.`
        : `Unknown product "${root}": added with point value 1. Set the real point value in Settings → Contracts.`,
    );
  }
  return warnings;
}

/**
 * Rebuild all trades from all fills and write the differences.
 * Trades are matched by `key`, so journal entries (stored under the same id) stay attached.
 */
export async function regroupAllTrades(db: JournalDB): Promise<RegroupResult> {
  return db.transaction('rw', [db.fills, db.trades, db.tradeJournals, db.contractSpecs, db.settings], async () => {
    const settings = await getAllSettings(db);
    const specs = (await db.contractSpecs.toArray()).filter((s) => !s.deleted);
    const pointValues = new Map(specs.map((s) => [s.root, s.pointValue]));
    const fills = (await db.fills.toArray()).filter((f) => !f.deleted);

    type Computed = ComputedTrade & { tradingDate: string };
    const computed: Computed[] = groupFills(fills, {
      pointValueOf: (root) => pointValues.get(root) ?? 1,
      defaultFeePerContract: settings.defaultFeePerContract,
    }).map((t) => ({ ...t, tradingDate: dateInZone(t.entryTime, settings.displayTimeZone) }));

    const allStored = await db.trades.toArray();
    const r = reconcileTrades<Computed, Trade>(
      allStored.filter((t) => !t.deleted),
      computed,
    );
    const storedById = new Map(allStored.map((t) => [t.id, t]));
    const now = nowIso();

    // New trades. A soft-deleted trade with the same key may exist (it reappeared): revive it.
    const created: Trade[] = r.created.map((next) => {
      const id = tradeIdFor(next.key);
      const old = storedById.get(id);
      return { ...newBase(id, now), createdAt: old?.createdAt ?? now, ...next };
    });
    const updated: Trade[] = r.updated.map(({ stored, next }) => ({ ...stored, ...next, updatedAt: now }));
    const removed: Trade[] = r.removed.map((t) => ({ ...t, deleted: true, updatedAt: now }));
    await db.trades.bulkPut([...created, ...updated, ...removed]);

    // Which removed trades had journal data?
    const journals = await db.tradeJournals.bulkGet(r.removed.map((t) => t.id));
    const removedWithJournal = r.removed
      .filter((_, i) => journals[i] && !journals[i]!.deleted)
      .map((t) => `${t.symbol} ${t.direction} ${t.entryTime}`);

    return { created: created.length, updated: updated.length, removed: removed.length, removedWithJournal };
  });
}
