import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ParsedBar } from '../import/parseTradingView';
import { applyBarPlan, clearBarExcursions, planBarExcursions } from './barExcursions';
import { importFiles } from './importService';
import { setManualExcursion } from './journal';
import { JournalDB } from './schema';
import { setSetting } from './settings';

// One MNQ long: buy 100.00 at 15:44:30, sell 103.00 at 15:46:10 (UTC).
const fills = [
  'Fill ID,Order ID,_timestamp,Timestamp,Account,B/S,Quantity,Price,Contract,Product,commission,_tickSize',
  '1,1,2026-12-08 15:44:30.000Z,12/08/2026 09:44:30,A, Buy,2,100.00,MNQZ6,MNQ,0.78,0.25',
  '2,2,2026-12-08 15:46:10.000Z,12/08/2026 09:46:10,A, Sell,2,103.00,MNQZ6,MNQ,0.78,0.25',
].join('\n');

const bar = (hhmm: string, low: number, high: number): ParsedBar => ({ time: `2026-12-08T${hhmm}:00.000Z`, open: low, high, low, close: high });
const nqBars = [bar('15:43', 50, 200), bar('15:44', 98.5, 101), bar('15:45', 97.75, 104), bar('15:46', 99, 105.25), bar('15:47', 50, 200)];

let db: JournalDB;
let tradeId: string;
const journal = () => db.tradeJournals.get(tradeId);

beforeEach(async () => {
  db = new JournalDB(`test-${Math.random()}`);
  await db.open();
  await setSetting(db, 'displayTimeZone', 'America/Chicago');
  await importFiles(db, [{ name: 'f.csv', text: fills }], { accountOverride: null });
  tradeId = (await db.trades.toArray())[0].id;
});
afterEach(() => db.delete());

describe('bar excursions', () => {
  it('NQ bars set MAE/MFE on an MNQ trade', async () => {
    const plan = await planBarExcursions(db, 'NQ', nqBars, 60);
    expect(plan.covered).toHaveLength(1);
    expect(await journal()).toBeUndefined(); // planning changes nothing

    const r = await applyBarPlan(db, plan, { overwriteManual: false });
    expect(r).toEqual({ computed: 1, skippedManual: 0, keptFiner: 0, notCovered: 0 });
    expect(await journal()).toMatchObject({ maePoints: 2.25, mfePoints: 5.25, excursionSource: 'bars', excursionBarSeconds: 60 });
  });

  it('bars are not stored', async () => {
    await applyBarPlan(db, await planBarExcursions(db, 'NQ', nqBars, 60), { overwriteManual: false });
    expect(db.tables.map((t) => t.name)).not.toContain('priceBars');
  });

  it('keeps manual values unless asked to overwrite', async () => {
    await setManualExcursion(db, tradeId, { maePoints: 1, mfePoints: 2 });
    const plan = await planBarExcursions(db, 'NQ', nqBars, 60);
    expect(await applyBarPlan(db, plan, { overwriteManual: false })).toMatchObject({ computed: 0, skippedManual: 1 });
    expect(await journal()).toMatchObject({ maePoints: 1, excursionSource: 'manual' });

    await applyBarPlan(db, plan, { overwriteManual: true });
    expect(await journal()).toMatchObject({ maePoints: 2.25, excursionSource: 'bars' });
  });

  it('counts overlapping trades that miss a minute as not covered', async () => {
    const plan = await planBarExcursions(db, 'NQ', nqBars.slice(0, 3), 60); // ends at 15:45
    expect(plan).toMatchObject({ covered: [], notCovered: 1 });
  });

  it('skips trades whose fills are outside the bars (wrong contract month), reporting the offset', async () => {
    // Same bars shifted 250 points up, like NQ1! after rolling from December to March.
    const march = nqBars.map((b) => ({ ...b, low: b.low + 250, high: b.high + 250 }));
    const plan = await planBarExcursions(db, 'NQ', march, 60);
    expect(plan).toMatchObject({ covered: [], priceMismatch: 1 });
    expect(plan.typicalOffset).toBeGreaterThan(240);
  });

  it('10-second bars refine 1-minute values; 1-minute bars never replace 10-second values', async () => {
    await applyBarPlan(db, await planBarExcursions(db, 'NQ', nqBars, 60), { overwriteManual: false });
    // 10-second bars from just before the entry to just after the exit, with skipped bars.
    const tens: ParsedBar[] = [
      { time: '2026-12-08T15:44:20.000Z', open: 100, high: 100.5, low: 99, close: 100 },
      { time: '2026-12-08T15:44:30.000Z', open: 100, high: 101, low: 99.5, close: 100 },
      { time: '2026-12-08T15:45:10.000Z', open: 100, high: 103.5, low: 99.25, close: 103 },
      { time: '2026-12-08T15:46:10.000Z', open: 103, high: 103.25, low: 102.5, close: 103 },
    ];
    const fine = await planBarExcursions(db, 'NQ', tens, 10);
    expect(fine.covered).toHaveLength(1);
    expect(await applyBarPlan(db, fine, { overwriteManual: false })).toMatchObject({ computed: 1, keptFiner: 0 });
    expect(await journal()).toMatchObject({ maePoints: 0.75, mfePoints: 3.5, excursionBarSeconds: 10 });

    expect(await applyBarPlan(db, await planBarExcursions(db, 'NQ', nqBars, 60), { overwriteManual: false })).toMatchObject({ computed: 0, keptFiner: 1 });
    expect(await journal()).toMatchObject({ maePoints: 0.75, excursionBarSeconds: 10 });
  });

  it('clearBarExcursions removes only bar-computed values', async () => {
    await applyBarPlan(db, await planBarExcursions(db, 'NQ', nqBars, 60), { overwriteManual: false });
    expect(await clearBarExcursions(db)).toBe(1);
    expect(await journal()).toMatchObject({ maePoints: null, mfePoints: null, excursionSource: null, excursionBarSeconds: null });
  });

  it('ignores trades outside the bars and other products', async () => {
    expect(await planBarExcursions(db, 'NQ', [bar('18:00', 1, 2), bar('18:01', 1, 2)], 60)).toMatchObject({ covered: [], notCovered: 0 });
    expect(await planBarExcursions(db, 'ES', nqBars, 60)).toMatchObject({ covered: [], notCovered: 0 });
  });
});
