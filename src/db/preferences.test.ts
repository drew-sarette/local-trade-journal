import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { importFiles } from './importService';
import {
  addContractSpec,
  deleteContractSpec,
  isValidTimeZone,
  setDefaultFee,
  setDisplayTimeZone,
  updateContractSpec,
} from './preferences';
import { JournalDB } from './schema';
import { getSetting, setSetting } from './settings';

// Two MES fills (one round trip, -$21.25 gross) with the commission column emptied.
const csv = [
  'Fill ID,Order ID,_timestamp,Timestamp,Account,B/S,Quantity,Price,Contract,Product,commission,_tickSize',
  '1,1,2026-12-09 03:00:00.000Z,12/08/2026 21:00:00,A, Buy,1,7223.50,MESZ6,MES,,0.25',
  '2,2,2026-12-09 03:01:00.000Z,12/08/2026 21:01:00,A, Sell,1,7219.25,MESZ6,MES,,0.25',
].join('\n');

let db: JournalDB;
const trade = async () => (await db.trades.toArray())[0];
const mesSpec = async () => (await db.contractSpecs.where('root').equals('MES').first())!;

beforeEach(async () => {
  db = new JournalDB(`test-${Math.random()}`);
  await db.open();
  await setSetting(db, 'displayTimeZone', 'America/Chicago');
  await importFiles(db, [{ name: 'x.csv', text: csv }], { accountOverride: null });
});
afterEach(() => db.delete());

describe('settings that regroup trades', () => {
  it('timezone moves the trading date', async () => {
    expect((await trade()).tradingDate).toBe('2026-12-08');
    await setDisplayTimeZone(db, 'Europe/Berlin');
    expect((await trade()).tradingDate).toBe('2026-12-09');
    await expect(setDisplayTimeZone(db, 'Mars/Olympus')).rejects.toThrow();
    expect(await getSetting(db, 'displayTimeZone')).toBe('Europe/Berlin');
  });

  it('default fee applies to fills without commission', async () => {
    expect((await trade()).fees).toBe(3.8); // the starter fee, $1.90 per contract per side
    await setDefaultFee(db, 0.35);
    expect(await trade()).toMatchObject({ fees: 0.7, pnlNet: -21.95, feesEstimated: true });
    await expect(setDefaultFee(db, -1)).rejects.toThrow();
  });

  it('point value change recomputes P&L', async () => {
    await updateContractSpec(db, (await mesSpec()).id, { pointValue: 50 });
    expect((await trade()).pnlGross).toBe(-212.5);
    await expect(updateContractSpec(db, (await mesSpec()).id, { tickSize: 0 })).rejects.toThrow();
  });
});

describe('contract specs', () => {
  it('add validates and refuses duplicates', async () => {
    await addContractSpec(db, ' zn ', 1000, 0.015625);
    expect(await db.contractSpecs.where('root').equals('ZN').first()).toMatchObject({ pointValue: 1000 });
    await expect(addContractSpec(db, 'ZN', 1000, 0.01)).rejects.toThrow('already exists');
    await expect(addContractSpec(db, 'X Y', 1, 1)).rejects.toThrow();
  });

  it('cannot delete a product that has fills; can delete an unused one', async () => {
    await expect(deleteContractSpec(db, (await mesSpec()).id)).rejects.toThrow("can't be deleted");
    const cl = (await db.contractSpecs.where('root').equals('CL').first())!;
    await deleteContractSpec(db, cl.id);
    expect((await db.contractSpecs.get(cl.id))?.deleted).toBe(true);
    // ...and re-adding revives it.
    await addContractSpec(db, 'CL', 1000, 0.01);
    expect((await db.contractSpecs.get(cl.id))?.deleted).toBe(false);
  });

  it('isValidTimeZone', () => {
    expect(isValidTimeZone('America/New_York')).toBe(true);
    expect(isValidTimeZone('Nowhere/Land')).toBe(false);
  });
});
