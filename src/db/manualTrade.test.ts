import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { deleteTrades } from './deletion';
import { EMPTY_REVIEW, logManualTrade, type ManualTradeInput } from './manualTrade';
import { JournalDB } from './schema';
import { setSetting } from './settings';

let db: JournalDB;
beforeEach(async () => {
  db = new JournalDB(`test-${Math.random()}`);
  await db.open();
  await setSetting(db, 'displayTimeZone', 'America/Chicago');
});
afterEach(() => db.delete());

const input = (over: Partial<ManualTradeInput> = {}): ManualTradeInput => ({
  account: 'Sim',
  symbol: 'mnqz6',
  direction: 'long',
  qty: 2,
  entryLocal: '2026-12-08T09:44',
  entryPrice: 21000,
  exitLocal: '2026-12-08T09:46:30',
  exitPrice: 21010.5,
  commission: 2.08,
  ...over,
});

describe('logManualTrade', () => {
  it('builds a closed trade from the entry and exit, with times read in the display timezone', async () => {
    const id = await logManualTrade(db, input());
    const trade = await db.trades.get(id);
    // 10.5 points × $2 × 2 contracts = $42, minus $2.08 commission.
    expect(trade).toMatchObject({
      account: 'Sim',
      symbol: 'MNQZ6',
      root: 'MNQ',
      direction: 'long',
      status: 'closed',
      entryTime: '2026-12-08T15:44:00.000Z',
      exitTime: '2026-12-08T15:46:30.000Z',
      tradingDate: '2026-12-08',
      totalQty: 2,
      pnlPoints: 10.5,
      pnlGross: 42,
      fees: 2.08,
      pnlNet: 39.92,
    });
    const fills = await db.fills.orderBy('time').toArray();
    expect(fills.map((f) => [f.source, f.side, f.qty, f.commission])).toEqual([
      ['manual', 'buy', 2, 1.04],
      ['manual', 'sell', 2, 1.04],
    ]);
  });

  it('a short', async () => {
    const short = await db.trades.get(await logManualTrade(db, input({ direction: 'short', exitPrice: 20990 })));
    expect(short).toMatchObject({ direction: 'short', pnlPoints: 10 });
  });

  it('saves no journal entry when no review field is filled in', async () => {
    await logManualTrade(db, input());
    expect(await db.tradeJournals.count()).toBe(0);
  });

  it('saves the review fields with the trade, snapshotting the playbook checklist', async () => {
    const a = { id: 'a', label: 'At a level' };
    const b = { id: 'b', label: 'Waited for confirmation' };
    await db.playbooks.add({ id: 'orb', createdAt: '', updatedAt: '', deleted: false, name: 'ORB', archived: false, description: '', checklist: [a, b] });
    const id = await logManualTrade(db, input(), {
      ...EMPTY_REVIEW,
      playbookId: 'orb',
      gradeId: 'g',
      checklist: [a],
      stopPrice: 20990,
      maePoints: 3,
      tagIds: ['fomo'],
      levelNameIds: ['PDH', 'PDH'],
      notes: 'Chased it.',
      reviewed: true,
    });
    expect(await db.tradeJournals.get(id)).toMatchObject({
      playbookId: 'orb',
      gradeId: 'g',
      checklist: [a],
      checklistSnapshot: [a, b],
      stopPrice: 20990,
      maePoints: 3,
      mfePoints: null,
      excursionSource: 'manual',
      tagIds: ['fomo'],
      levelNameIds: ['PDH'],
      notes: 'Chased it.',
    });
    expect((await db.tradeJournals.get(id))?.reviewedAt).toBeTruthy();
  });

  it('checks the review fields before saving anything', async () => {
    await expect(logManualTrade(db, input(), { ...EMPTY_REVIEW, maePoints: -1 })).rejects.toThrow('MAE');
    await expect(logManualTrade(db, input(), { ...EMPTY_REVIEW, stopPrice: 0 })).rejects.toThrow('stop');
    expect(await db.fills.count()).toBe(0);
  });

  it('without a commission, uses the default fee', async () => {
    await setSetting(db, 'defaultFeePerContract', 0.5);
    const trade = await db.trades.get(await logManualTrade(db, input({ commission: null })));
    expect(trade).toMatchObject({ fees: 2, feesEstimated: true }); // $0.50 × 2 contracts × 2 sides
  });

  it('refuses a trade that overlaps another on the same account and contract', async () => {
    await logManualTrade(db, input());
    await expect(logManualTrade(db, input({ entryLocal: '2026-12-08T09:45', exitLocal: '2026-12-08T09:50' }))).rejects.toThrow('overlaps');
    // Another account, or right after, is fine.
    await logManualTrade(db, input({ account: 'Other' }));
    await logManualTrade(db, input({ entryLocal: '2026-12-08T09:47', exitLocal: '2026-12-08T09:50' }));
    expect(await db.trades.count()).toBe(3);
  });

  it('checks the input', async () => {
    await expect(logManualTrade(db, input({ symbol: 'ABCH7' }))).rejects.toThrow('Unknown product "ABC"');
    await expect(logManualTrade(db, input({ qty: 1.5 }))).rejects.toThrow('whole number');
    await expect(logManualTrade(db, input({ exitLocal: '2026-12-08T09:40' }))).rejects.toThrow('after the entry');
    await expect(logManualTrade(db, input({ exitPrice: NaN }))).rejects.toThrow('exit price');
    await expect(logManualTrade(db, input({ exitLocal: '' }))).rejects.toThrow('exit date');
    await expect(logManualTrade(db, input({ account: '  ' }))).rejects.toThrow('account');
    await expect(logManualTrade(db, input({ entryLocal: '' }))).rejects.toThrow('entry date');
    expect(await db.fills.count()).toBe(0);
  });

  it('a logged trade can be journaled and deleted like an imported one', async () => {
    const id = await logManualTrade(db, input());
    await deleteTrades(db, [id]);
    expect((await db.trades.get(id))?.deleted).toBe(true);
    expect((await db.fills.toArray()).every((f) => f.deleted)).toBe(true);
  });
});
