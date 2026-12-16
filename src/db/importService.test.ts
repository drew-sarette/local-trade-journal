// fake-indexeddb provides an in-memory IndexedDB so the database code can run in tests.
import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { JournalDB } from './schema';
import { importTradovateFiles, regroupAllTrades } from './importService';
import { setSetting } from './settings';

const fillsCsv = readFileSync(new URL('../../samples/Fills.csv', import.meta.url), 'utf8');
const lines = fillsCsv.trimEnd().split(/\r?\n/);
const header = lines[0];
const rows = lines.slice(1);
const csvOf = (r: string[]) => [header, ...r].join('\n');

let db: JournalDB;
beforeEach(async () => {
  db = new JournalDB(`test-${Math.random()}`);
  await db.open();
  await setSetting(db, 'displayTimeZone', 'America/Chicago');
});
afterEach(async () => {
  await db.delete();
});

const useFileAccount = { accountOverride: null };

describe('importTradovateFiles', () => {
  it('imports the sample and builds trades', async () => {
    const s = await importTradovateFiles(db, [{ name: 'Fills.csv', text: fillsCsv }], useFileAccount);
    expect(s).toMatchObject({ fillsRead: 279, newFills: 279, duplicatesSkipped: 0, tradesUpdated: 0, tradesRemoved: 0 });
    expect(s.detectedOffset).toBe('UTC-6');
    expect(s.warnings).toEqual([]);
    expect(s.tradesCreated).toBeGreaterThan(0);
    expect(await db.trades.count()).toBe(s.tradesCreated);
    expect(await db.importBatches.count()).toBe(1);
  });

  it('re-importing the same file changes nothing', async () => {
    await importTradovateFiles(db, [{ name: 'Fills.csv', text: fillsCsv }], useFileAccount);
    const before = await db.trades.toArray();

    const s = await importTradovateFiles(db, [{ name: 'Fills.csv', text: fillsCsv }], useFileAccount);
    expect(s).toMatchObject({ fillsRead: 279, newFills: 0, duplicatesSkipped: 279, tradesCreated: 0, tradesUpdated: 0 });
    expect(await db.trades.toArray()).toEqual(before);
  });

  it('two overlapping halves give the same trades as the whole file', async () => {
    const first = csvOf(rows.slice(0, 180));
    const second = csvOf(rows.slice(120));
    await importTradovateFiles(db, [{ name: 'a.csv', text: first }], useFileAccount);
    const s = await importTradovateFiles(db, [{ name: 'b.csv', text: second }], useFileAccount);
    expect(s.duplicatesSkipped).toBe(60);
    const split = (await db.trades.toArray()).filter((t) => !t.deleted);

    const whole = new JournalDB(`test-whole-${Math.random()}`);
    await setSetting(whole, 'displayTimeZone', 'America/Chicago');
    await importTradovateFiles(whole, [{ name: 'Fills.csv', text: fillsCsv }], useFileAccount);
    const expected = await whole.trades.toArray();
    await whole.delete();

    const strip = (ts: typeof split) =>
      ts.map(({ createdAt: _c, updatedAt: _u, ...rest }) => rest).sort((a, b) => a.key.localeCompare(b.key));
    expect(strip(split)).toEqual(strip(expected));
  });

  it('applies an account override (blank allowed)', async () => {
    await importTradovateFiles(db, [{ name: 'Fills.csv', text: csvOf(rows.slice(0, 2)) }], { accountOverride: '' });
    const fills = await db.fills.toArray();
    expect(fills.map((f) => f.account)).toEqual(['', '']);
    const [trade] = await db.trades.toArray();
    expect(trade.key).toBe('|MESZ6|713136051368');
  });

  it('reports a wrong report type instead of importing', async () => {
    const perf = readFileSync(new URL('../../samples/Performance(1).csv', import.meta.url), 'utf8');
    const s = await importTradovateFiles(db, [{ name: 'Performance.csv', text: perf }], useFileAccount);
    expect(s.fillsRead).toBe(0);
    expect(s.warnings[0]).toContain('Performance');
  });

  it('assigns trades to calendar days in the display timezone', async () => {
    await importTradovateFiles(db, [{ name: 'Fills.csv', text: fillsCsv }], useFileAccount);
    // Fill 713136054680 is 20:57 CT on 12/10 (02:57 UTC on 12/11).
    const evening = await db.trades.where('key').equals('DEMO7345243|NQZ6|713136054680').first();
    expect(evening?.tradingDate).toBe('2026-12-10');

    // Changing the timezone and regrouping moves it.
    await setSetting(db, 'displayTimeZone', 'UTC');
    const r = await regroupAllTrades(db);
    expect(r.updated).toBeGreaterThan(0);
    const moved = await db.trades.where('key').equals('DEMO7345243|NQZ6|713136054680').first();
    expect(moved?.tradingDate).toBe('2026-12-11');
  });

  it('uses the default fee when a fill has no commission', async () => {
    await setSetting(db, 'defaultFeePerContract', 0.5);
    const noFees = csvOf(rows.slice(0, 2)).replace(/,0\.39(\r?\n|$)/g, ',$1');
    await importTradovateFiles(db, [{ name: 'x.csv', text: noFees }], useFileAccount);
    const [trade] = await db.trades.toArray();
    expect(trade).toMatchObject({ fees: 1, feesEstimated: true, pnlGross: -21.25, pnlNet: -22.25 });
  });

  it('seeds default specs, grades and level names on first run', async () => {
    expect(await db.contractSpecs.where('root').equals('NNQ').first()).toMatchObject({ pointValue: 0.2, tickSize: 0.5 });
    expect((await db.grades.orderBy('sortOrder').toArray()).map((g) => g.label)).toEqual(['A+', 'A', 'B', 'C', 'D', 'F']);
    expect(await db.levelNames.count()).toBeGreaterThan(0);
  });
});
