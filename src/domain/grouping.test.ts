import { describe, expect, it } from 'vitest';
import { groupFills, type GroupingFill, type GroupingOptions } from './grouping';
import { dedupeFills, reconcileTrades } from './merge';

// ---------- test helpers ----------

const options: GroupingOptions = {
  pointValueOf: (root) => ({ NQ: 20, MNQ: 2 })[root] ?? 1,
  defaultFeePerContract: 0.5,
};

const T0 = Date.parse('2026-12-08T15:00:00.000Z');

/**
 * Build a fill. `sec` = seconds after T0. Commission defaults to 1.29 per contract
 * (like NQ in the sample export); pass `commission: null` to simulate a missing value.
 */
function fill(
  externalId: string,
  side: 'buy' | 'sell',
  qty: number,
  price: number,
  sec: number,
  extra: Partial<GroupingFill> = {},
): GroupingFill {
  return {
    id: `f-${extra.account ?? 'A'}-${externalId}`,
    externalId,
    account: 'A',
    symbol: 'NQZ6',
    root: 'NQ',
    side,
    qty,
    price,
    time: new Date(T0 + sec * 1000).toISOString(),
    commission: Math.round(1.29 * qty * 100) / 100,
    ...extra,
  };
}

// ---------- grouping ----------

describe('groupFills', () => {
  it('simple long round trip', () => {
    const [t, ...rest] = groupFills([fill('1', 'buy', 1, 100, 0), fill('2', 'sell', 1, 110, 60)], options);
    expect(rest).toHaveLength(0);
    expect(t).toMatchObject({
      key: 'A|NQZ6|1',
      direction: 'long',
      status: 'closed',
      avgEntry: 100,
      avgExit: 110,
      totalQty: 1,
      maxPosition: 1,
      fillCount: 2,
      durationSec: 60,
      pnlPoints: 10,
      pnlGross: 200,
      fees: 2.58,
      pnlNet: 197.42,
      feesEstimated: false,
    });
    expect(t.entryTime).toBe('2026-12-08T15:00:00.000Z');
    expect(t.exitTime).toBe('2026-12-08T15:01:00.000Z');
  });

  it('simple short round trip (losing)', () => {
    const [t] = groupFills([fill('1', 'sell', 2, 100, 0), fill('2', 'buy', 2, 102.5, 30)], options);
    expect(t).toMatchObject({ direction: 'short', pnlPoints: -2.5, pnlGross: -100, totalQty: 2 });
  });

  it('scale in: several entries, one exit', () => {
    const trades = groupFills(
      [fill('1', 'buy', 1, 100, 0), fill('2', 'buy', 1, 102, 10), fill('3', 'sell', 2, 105, 20)],
      options,
    );
    expect(trades).toHaveLength(1);
    expect(trades[0]).toMatchObject({
      avgEntry: 101,
      avgExit: 105,
      totalQty: 2,
      maxPosition: 2,
      fillCount: 3,
      pnlPoints: 4,
      pnlGross: 160,
    });
  });

  it('scale out: one entry, several exits', () => {
    const trades = groupFills(
      [fill('1', 'buy', 3, 100, 0), fill('2', 'sell', 1, 101, 10), fill('3', 'sell', 2, 104, 20)],
      options,
    );
    expect(trades).toHaveLength(1);
    expect(trades[0]).toMatchObject({ avgEntry: 100, avgExit: 103, totalQty: 3, maxPosition: 3, pnlGross: 180 });
  });

  it('scale in and out in the same trade', () => {
    // position: +2 → +1 → +2 → 0
    const trades = groupFills(
      [
        fill('1', 'buy', 2, 100, 0),
        fill('2', 'sell', 1, 105, 10),
        fill('3', 'buy', 1, 102, 20),
        fill('4', 'sell', 2, 110, 30),
      ],
      options,
    );
    expect(trades).toHaveLength(1);
    const t = trades[0];
    expect(t.totalQty).toBe(3);
    expect(t.maxPosition).toBe(2);
    expect(t.fillCount).toBe(4);
    expect(t.avgEntry).toBeCloseTo(100.666667, 5);
    expect(t.avgExit).toBeCloseTo(108.333333, 5);
    // Cash flow check: -200 -102 +105 +220 = +23 points*contracts → $460
    expect(t.pnlGross).toBe(460);
  });

  it('reversal splits the fill between two trades', () => {
    // long 2 → sell 5 (closes 2, opens short 3) → buy 3 (closes short)
    const trades = groupFills(
      [fill('1', 'buy', 2, 100, 0), fill('2', 'sell', 5, 110, 10), fill('3', 'buy', 3, 105, 20)],
      options,
    );
    expect(trades).toHaveLength(2);
    const [long, short] = trades;

    expect(long).toMatchObject({ key: 'A|NQZ6|1', direction: 'long', status: 'closed', totalQty: 2, pnlGross: 400 });
    expect(long.allocations).toEqual([
      { fillId: 'f-A-1', qty: 2, role: 'entry' },
      { fillId: 'f-A-2', qty: 2, role: 'exit' },
    ]);

    // The new trade is keyed by the reversing fill.
    expect(short).toMatchObject({ key: 'A|NQZ6|2', direction: 'short', status: 'closed', totalQty: 3, avgEntry: 110 });
    expect(short.pnlGross).toBe(300);
    expect(short.allocations[0]).toEqual({ fillId: 'f-A-2', qty: 3, role: 'entry' });

    // Fill 2's commission (5 × 1.29 = 6.45) is split 2/5 and 3/5.
    expect(long.fees).toBe(2.58 + 2.58);
    expect(short.fees).toBe(3.87 + 3.87);
    // Both trades share the reversal fill.
    expect(long.exitTime).toBe(short.entryTime);
  });

  it('keeps contracts and accounts apart when fills interleave', () => {
    const mnq = { symbol: 'MNQZ6', root: 'MNQ' };
    const trades = groupFills(
      [
        fill('1', 'buy', 1, 100, 0), // NQ long opens
        fill('2', 'sell', 2, 200, 5, mnq), // MNQ short opens
        fill('3', 'buy', 1, 50, 7, { account: 'B' }), // account B NQ long opens
        fill('4', 'sell', 1, 104, 10), // NQ long closes
        fill('5', 'buy', 2, 199, 15, mnq), // MNQ short closes
        fill('6', 'sell', 1, 51, 20, { account: 'B' }), // account B closes
      ],
      options,
    );
    expect(trades.map((t) => [t.key, t.status, t.pnlGross])).toEqual([
      ['A|NQZ6|1', 'closed', 80],
      ['A|MNQZ6|2', 'closed', 4], // 1 point × 2 contracts × $2
      ['B|NQZ6|3', 'closed', 20],
    ]);
  });

  it('an open position at the end of the data is an open trade', () => {
    const [t] = groupFills([fill('1', 'buy', 2, 100, 0), fill('2', 'sell', 1, 103, 10)], options);
    expect(t).toMatchObject({
      status: 'open',
      exitTime: null,
      durationSec: null,
      pnlGross: null,
      pnlNet: null,
      avgExit: 103,
      totalQty: 2,
    });
  });

  it('several round trips in a row become separate trades', () => {
    const trades = groupFills(
      [fill('1', 'buy', 1, 100, 0), fill('2', 'sell', 1, 101, 1), fill('3', 'sell', 1, 101, 2), fill('4', 'buy', 1, 99, 3)],
      options,
    );
    expect(trades.map((t) => [t.direction, t.pnlPoints])).toEqual([
      ['long', 1],
      ['short', 2],
    ]);
  });

  it('input order does not matter; same-millisecond fills are ordered by fill ID', () => {
    const fills = [
      fill('100', 'buy', 1, 100, 0),
      fill('101', 'sell', 1, 105, 5),
      fill('102', 'sell', 1, 105, 5), // same ms as 101: opens a short after 101 closes the long
      fill('103', 'buy', 1, 104, 9),
    ];
    const expected = groupFills(fills, options);
    expect(groupFills([...fills].reverse(), options)).toEqual(expected);
    expect(expected.map((t) => t.key)).toEqual(['A|NQZ6|100', 'A|NQZ6|102']);
  });

  it('uses the default fee when the export has no commission', () => {
    const [t] = groupFills(
      [fill('1', 'buy', 2, 100, 0, { commission: null }), fill('2', 'sell', 2, 101, 10)],
      options,
    );
    expect(t.feesEstimated).toBe(true);
    expect(t.fees).toBe(1 + 2.58); // 2 × $0.50 default + 2 × $1.29 actual
  });

  it('avoids floating-point noise in dollar amounts', () => {
    const mnq = { symbol: 'MNQZ6', root: 'MNQ', commission: 0.39 };
    const [t] = groupFills([fill('1', 'buy', 1, 26534.5, 0, mnq), fill('2', 'sell', 1, 26526.75, 9, mnq)], options);
    expect(t.pnlGross).toBe(-15.5);
    expect(t.pnlNet).toBe(-16.28);
  });
});

// ---------- importing into existing data ----------

describe('imports', () => {
  it('open position spanning two imports is completed under the same key', () => {
    const batch1 = [fill('1', 'buy', 2, 100, 0), fill('2', 'buy', 1, 101, 10)];
    const batch2 = [fill('3', 'sell', 3, 105, 3600)];

    const afterFirst = groupFills(batch1, options);
    expect(afterFirst).toHaveLength(1);
    expect(afterFirst[0].status).toBe('open');

    const { newFills } = dedupeFills(new Set(batch1.map((f) => f.externalId)), batch2);
    const afterSecond = groupFills([...batch1, ...newFills], options);
    const r = reconcileTrades(afterFirst, afterSecond);

    expect(r.created).toHaveLength(0);
    expect(r.removed).toHaveLength(0);
    expect(r.updated).toHaveLength(1);
    expect(r.updated[0].next).toMatchObject({ key: afterFirst[0].key, status: 'closed', totalQty: 3 });
  });

  it('re-importing the same file creates nothing', () => {
    const batch = [fill('1', 'buy', 1, 100, 0), fill('2', 'sell', 1, 101, 10)];
    const stored = groupFills(batch, options);

    const { newFills, duplicates } = dedupeFills(new Set(batch.map((f) => f.externalId)), batch);
    expect(newFills).toHaveLength(0);
    expect(duplicates).toBe(2);

    const r = reconcileTrades(stored, groupFills(batch, options));
    expect(r).toMatchObject({ created: [], updated: [], removed: [], unchanged: 1 });
  });

  it('overlapping date ranges only add the new fills', () => {
    const all = [
      fill('1', 'buy', 1, 100, 0),
      fill('2', 'sell', 1, 101, 10),
      fill('3', 'buy', 1, 100, 20),
      fill('4', 'sell', 1, 102, 30),
    ];
    const first = all.slice(0, 3); // ends with an open trade
    const second = all.slice(1); // overlaps fills 2 and 3

    const stored = groupFills(first, options);
    const { newFills, duplicates } = dedupeFills(new Set(first.map((f) => f.externalId)), second);
    expect(newFills.map((f) => f.externalId)).toEqual(['4']);
    expect(duplicates).toBe(2);

    const r = reconcileTrades(stored, groupFills([...first, ...newFills], options));
    expect(r.created).toHaveLength(0);
    expect(r.unchanged).toBe(1);
    expect(r.updated.map((u) => u.next.status)).toEqual(['closed']);
  });

  it('drops duplicates within one batch (two overlapping files at once)', () => {
    const a = fill('1', 'buy', 1, 100, 0);
    const { newFills, duplicates } = dedupeFills(new Set(), [a, a, fill('2', 'sell', 1, 101, 1)]);
    expect(newFills).toHaveLength(2);
    expect(duplicates).toBe(1);
  });

  it('reports trades that disappear when an earlier missing fill is imported', () => {
    // First import missed the opening buy; the lone sell looked like a short.
    const stored = groupFills([fill('2', 'sell', 1, 101, 10)], options);
    expect(stored[0]).toMatchObject({ key: 'A|NQZ6|2', direction: 'short' });

    const r = reconcileTrades(stored, groupFills([fill('1', 'buy', 1, 100, 0), fill('2', 'sell', 1, 101, 10)], options));
    expect(r.created.map((t) => t.key)).toEqual(['A|NQZ6|1']);
    expect(r.removed.map((t) => t.key)).toEqual(['A|NQZ6|2']);
  });
});
