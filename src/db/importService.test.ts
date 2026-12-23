// fake-indexeddb provides an in-memory IndexedDB so the database code can run in tests.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { itWithSamples, readSample } from '../test/samples';
import { JournalDB } from './schema';
import { importFiles, regroupAllTrades } from './importService';
import { setSetting } from './settings';

const fillsCsv = readSample('Fills.csv');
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

describe('importFiles', () => {
  itWithSamples('imports the sample and builds trades', async () => {
    const s = await importFiles(db, [{ name: 'Fills.csv', text: fillsCsv }], useFileAccount);
    expect(s).toMatchObject({ fillsRead: 279, newFills: 279, duplicatesSkipped: 0, tradesUpdated: 0, tradesRemoved: 0 });
    expect(s.detectedOffset).toBe('UTC-6');
    expect(s.warnings).toEqual([]);
    expect(s.tradesCreated).toBeGreaterThan(0);
    expect(await db.trades.count()).toBe(s.tradesCreated);
    expect(await db.importBatches.count()).toBe(1);
  });

  itWithSamples('re-importing the same file changes nothing', async () => {
    await importFiles(db, [{ name: 'Fills.csv', text: fillsCsv }], useFileAccount);
    const before = await db.trades.toArray();

    const s = await importFiles(db, [{ name: 'Fills.csv', text: fillsCsv }], useFileAccount);
    expect(s).toMatchObject({ fillsRead: 279, newFills: 0, duplicatesSkipped: 279, tradesCreated: 0, tradesUpdated: 0 });
    expect(await db.trades.toArray()).toEqual(before);
  });

  itWithSamples('two overlapping halves give the same trades as the whole file', async () => {
    const first = csvOf(rows.slice(0, 180));
    const second = csvOf(rows.slice(120));
    await importFiles(db, [{ name: 'a.csv', text: first }], useFileAccount);
    const s = await importFiles(db, [{ name: 'b.csv', text: second }], useFileAccount);
    expect(s.duplicatesSkipped).toBe(60);
    const split = (await db.trades.toArray()).filter((t) => !t.deleted);

    const whole = new JournalDB(`test-whole-${Math.random()}`);
    await setSetting(whole, 'displayTimeZone', 'America/Chicago');
    await importFiles(whole, [{ name: 'Fills.csv', text: fillsCsv }], useFileAccount);
    const expected = await whole.trades.toArray();
    await whole.delete();

    const strip = (ts: typeof split) =>
      ts.map(({ createdAt: _c, updatedAt: _u, ...rest }) => rest).sort((a, b) => a.key.localeCompare(b.key));
    expect(strip(split)).toEqual(strip(expected));
  });

  itWithSamples('applies an account override (blank allowed)', async () => {
    await importFiles(db, [{ name: 'Fills.csv', text: csvOf(rows.slice(0, 2)) }], { accountOverride: '' });
    const fills = await db.fills.toArray();
    expect(fills.map((f) => f.account)).toEqual(['', '']);
    const [trade] = await db.trades.toArray();
    expect(trade.key).toBe('|MESZ6|713136051368');
  });

  itWithSamples('reports a wrong report type instead of importing', async () => {
    const perf = readSample('Performance(1).csv');
    const s = await importFiles(db, [{ name: 'Performance.csv', text: perf }], useFileAccount);
    expect(s.fillsRead).toBe(0);
    expect(s.warnings[0]).toContain('Performance');
  });

  itWithSamples('assigns trades to calendar days in the display timezone', async () => {
    await importFiles(db, [{ name: 'Fills.csv', text: fillsCsv }], useFileAccount);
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

  itWithSamples('uses the default fee when a fill has no commission', async () => {
    await setSetting(db, 'defaultFeePerContract', 0.5);
    const noFees = csvOf(rows.slice(0, 2)).replace(/,0\.39(\r?\n|$)/g, ',$1');
    await importFiles(db, [{ name: 'x.csv', text: noFees }], useFileAccount);
    const [trade] = await db.trades.toArray();
    expect(trade).toMatchObject({ fees: 1, feesEstimated: true, pnlGross: -21.25, pnlNet: -22.25 });
  });

  it('seeds default specs, grades and level names on first run', async () => {
    expect(await db.contractSpecs.where('root').equals('NNQ').first()).toMatchObject({ pointValue: 0.2, tickSize: 0.5 });
    expect((await db.grades.orderBy('sortOrder').toArray()).map((g) => g.label)).toEqual(['A+', 'A', 'B+', 'B', 'C+', 'C', 'F']);
    expect(await db.levelNames.count()).toBeGreaterThan(0);
  });
});

describe('importFiles with IBKR Flex Trades', () => {
  const head =
    '"ClientAccountID","AssetClass","Symbol","UnderlyingSymbol","Multiplier","TransactionType","TradeID","OrderID","Date/Time","Buy/Sell","Quantity","Price","Commission","LevelOfDetail"';
  const ibkr = (...r: string[]) => [head, ...r].join('\n');

  it('builds trades, and adds a new product with the file’s point value', async () => {
    const text = ibkr(
      '"U1","FUT","ZNH7","ZN","1000","ExchTrade","1","9","20261201;093000","BUY","2","112.5","-4.5","EXECUTION"',
      '"U1","FUT","ZNH7","ZN","1000","ExchTrade","2","9","20261201;094500","SELL","-2","112.75","-4.5","EXECUTION"',
      '"U1","STK","MU","MU","1","ExchTrade","3","9","20261201;093000","BUY","10","700","-1","EXECUTION"',
    );
    const s = await importFiles(db, [{ name: 'ibkr.csv', text }], useFileAccount);
    expect(s).toMatchObject({ fillsRead: 2, newFills: 2, tradesCreated: 1 });
    expect(s.warnings.join(' ')).toContain('skipped 1 stock row');
    expect(await db.contractSpecs.where('root').equals('ZN').first()).toMatchObject({ pointValue: 1000 });
    const [trade] = await db.trades.toArray();
    // 0.25 points × $1000 × 2 contracts, minus $9 commission; 09:30 Eastern is 08:30 in Chicago.
    expect(trade).toMatchObject({ account: 'U1', direction: 'long', pnlPoints: 0.25, pnlGross: 500, fees: 9, pnlNet: 491, tradingDate: '2026-12-01' });
    // Importing the same file again changes nothing.
    expect(await importFiles(db, [{ name: 'ibkr.csv', text }], useFileAccount)).toMatchObject({ newFills: 0, duplicatesSkipped: 2 });
  });

  itWithSamples('samples/ibkr.csv: each closed trade’s gross P&L equals IBKR’s Proceeds of its fills', async () => {
    const text = readSample('ibkr.csv');
    await importFiles(db, [{ name: 'ibkr.csv', text }], useFileAccount);
    const rowsByTradeId = new Map(
      text
        .split(/\r?\n/)
        .slice(1)
        .filter(Boolean)
        .map((l) => l.slice(1, -1).split('","'))
        .map((cells) => [cells[27], cells]),
    );
    const head0 = text.split(/\r?\n/)[0].slice(1, -1).split('","');
    const proceedsCol = head0.indexOf('Proceeds');
    expect(head0.indexOf('TradeID')).toBe(27);
    const fills = new Map((await db.fills.toArray()).map((f) => [f.id, f]));
    const closed = (await db.trades.toArray()).filter((t) => !t.deleted && t.status === 'closed');
    expect(closed.length).toBeGreaterThan(100);
    for (const t of closed) {
      const theirs = t.allocations.reduce((sum, a) => {
        const f = fills.get(a.fillId)!;
        return sum + Number(rowsByTradeId.get(f.externalId)![proceedsCol]) * (a.qty / f.qty);
      }, 0);
      expect(t.pnlGross, t.key).toBeCloseTo(theirs, 2);
    }
  });
});

describe('importFiles with a TradingView trade history', () => {
  const head =
    'Symbol,Trade number,Type,Date and time,Order ID,Signal,Price,Size (qty),Size (value),Net PnL USD,Return %,Commission USD,Cumulative PnL USD,Cumulative PnL %';
  const text = [
    head,
    'CME_MINI:MES1!,1,Exit short,"Dec 1, 2026, 08:45",8,8,6990,2,69900,92,0.13,8,92,0.01',
    'CME_MINI:MES1!,1,Entry short,"Dec 1, 2026, 08:30",7,7,7000,2,70000,92,0.13,8,92,0.01',
    'NASDAQ:AAPL,2,Entry long,"Dec 1, 2026, 09:00",9,9,200,5,1000,0,0,0,92,0.01',
  ].join('\n');

  it('builds trades under the TradingView Paper account, with times read in the display timezone', async () => {
    const s = await importFiles(db, [{ name: 'tv.csv', text }], useFileAccount);
    expect(s).toMatchObject({ fillsRead: 2, newFills: 2, tradesCreated: 1 });
    expect(s.warnings.join(' ')).toContain('skipped 1 stock row');
    const [trade] = await db.trades.toArray();
    // 10 points × $5 × 2 contracts, minus the $8 commission TradingView lists on both rows.
    expect(trade).toMatchObject({ account: 'TradingView Paper', symbol: 'MES1!', direction: 'short', pnlGross: 100, fees: 8, pnlNet: 92, entryTime: '2026-12-01T14:30:00.000Z' });
    expect(await importFiles(db, [{ name: 'tv.csv', text }], useFileAccount)).toMatchObject({ newFills: 0, duplicatesSkipped: 2 });
  });

  it('uses the account chosen on the import page', async () => {
    await importFiles(db, [{ name: 'tv.csv', text }], { accountOverride: 'Paper 2' });
    expect((await db.trades.toArray())[0].account).toBe('Paper 2');
  });
});
