import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { updateDay } from './days';
import { deleteDay, deleteTrades, linkedTrades, tradesOnDate } from './deletion';
import { importTradovateFiles } from './importService';
import { updateJournal } from './journal';
import { JournalDB } from './schema';
import { addScreenshot } from './screenshots';
import { setSetting } from './settings';

const fillsCsv = readFileSync(new URL('../../samples/Fills.csv', import.meta.url), 'utf8');
const importSample = () => importTradovateFiles(db, [{ name: 'Fills.csv', text: fillsCsv }], { accountOverride: null });
const aliveTrades = async () => (await db.trades.toArray()).filter((t) => !t.deleted);

let db: JournalDB;
beforeEach(async () => {
  db = new JournalDB(`test-${Math.random()}`);
  await db.open();
  await setSetting(db, 'displayTimeZone', 'America/Chicago');
  await importSample();
});
afterEach(async () => {
  await db.delete();
});

/** A trade that shares no fill with another trade. */
async function standaloneTrade() {
  for (const t of await aliveTrades()) if ((await linkedTrades(db, [t.id])).length === 1) return t;
  throw new Error('no standalone trade in the sample');
}

describe('deleteTrades', () => {
  it('deletes the trade, its fills, journal and screenshots; other trades stay', async () => {
    const before = await aliveTrades();
    const trade = await standaloneTrade();
    await updateJournal(db, trade.id, { notes: 'bad trade' });
    await addScreenshot(db, { tradeId: trade.id }, 'https://www.tradingview.com/x/abc123/');

    expect(await deleteTrades(db, [trade.id])).toBe(1);

    const after = await aliveTrades();
    expect(after.map((t) => t.id).sort()).toEqual(before.filter((t) => t.id !== trade.id).map((t) => t.id).sort());
    const fills = await db.fills.bulkGet(trade.allocations.map((a) => a.fillId));
    expect(fills.every((f) => f?.deleted)).toBe(true);
    expect((await db.tradeJournals.get(trade.id))?.deleted).toBe(true);
    expect((await db.screenshots.where('tradeId').equals(trade.id).toArray()).every((s) => s.deleted)).toBe(true);
    // Other trades' numbers are unchanged.
    const unchanged = (t: (typeof before)[number]) => [t.id, t.pnlNet, t.totalQty];
    expect(after.map(unchanged).sort()).toEqual(before.filter((t) => t.id !== trade.id).map(unchanged).sort());
  });

  it('re-importing brings the trade back with an empty journal', async () => {
    const trade = await standaloneTrade();
    await updateJournal(db, trade.id, { notes: 'old notes', tagIds: ['x'] });
    await deleteTrades(db, [trade.id]);

    const s = await importSample();
    expect(s.newFills).toBe(trade.allocations.length);
    const back = await db.trades.get(trade.id);
    expect(back?.deleted).toBe(false);
    expect(back?.pnlNet).toBe(trade.pnlNet);

    // The old journal doesn't come back, not even when the trade is edited again.
    await updateJournal(db, trade.id, { gradeId: 'g' });
    expect(await db.tradeJournals.get(trade.id)).toMatchObject({ notes: '', tagIds: [], gradeId: 'g', deleted: false });
  });

  it('deletes trades that share a reversal fill together', async () => {
    // Make a reversal: long 1, then sell 2 (closes the long and opens a short), then buy 1.
    const header = fillsCsv.split(/\r?\n/)[0];
    const row = (id: number, time: string, side: string, qty: number, price: string) =>
      `${id},${id},1,2026-12-09 ${time}Z,2026-12-09,0,${qty},${price},true,1,${id},${id},12/09/2026 00:00:00,12/9/26,REV, ${side},${qty},${price},-2,0,0.25,MESZ6,MES,Micro E-mini S&P 500,0.39`;
    const csv = [header, row(9001, '15:00:00.000', 'Buy', 1, '100'), row(9002, '15:01:00.000', 'Sell', 2, '101'), row(9003, '15:02:00.000', 'Buy', 1, '99')].join('\n');
    await importTradovateFiles(db, [{ name: 'rev.csv', text: csv }], { accountOverride: null });
    const rev = (await aliveTrades()).filter((t) => t.account === 'REV');
    expect(rev).toHaveLength(2);

    expect((await linkedTrades(db, [rev[0].id])).map((t) => t.id).sort()).toEqual(rev.map((t) => t.id).sort());
    expect(await deleteTrades(db, [rev[0].id])).toBe(2);
    expect((await aliveTrades()).filter((t) => t.account === 'REV')).toHaveLength(0);
  });
});

describe('deleteDay', () => {
  it("deletes the day's journal but keeps its trades", async () => {
    const date = (await aliveTrades())[0].tradingDate;
    const tradeCount = (await tradesOnDate(db, date)).length;
    await updateDay(db, date, { notes: 'choppy', tagIds: ['t'] });
    await db.dayLevels.add({ id: 'lvl', createdAt: '', updatedAt: '', deleted: false, date, levelNameId: 'n' });
    await addScreenshot(db, { date }, 'https://www.tradingview.com/x/abc123/');

    await deleteDay(db, date, false);

    expect((await db.days.where('date').equals(date).first())?.deleted).toBe(true);
    expect((await db.dayLevels.get('lvl'))?.deleted).toBe(true);
    expect((await db.screenshots.where('date').equals(date).toArray()).every((s) => s.deleted)).toBe(true);
    expect(await tradesOnDate(db, date)).toHaveLength(tradeCount);

    // Writing to the day again starts from scratch.
    await updateDay(db, date, { notes: 'new' });
    expect(await db.days.where('date').equals(date).first()).toMatchObject({ notes: 'new', tagIds: [], deleted: false });
  });

  it('with trades: deletes the trades of that day too', async () => {
    const date = (await aliveTrades())[0].tradingDate;
    await deleteDay(db, date, true);
    expect(await tradesOnDate(db, date)).toHaveLength(0);
  });
});
