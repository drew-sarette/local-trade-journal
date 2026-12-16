import { describe, expect, it } from 'vitest';
import { groupFills, type GroupingFill } from './grouping';
import { tradeFillRows } from './tradeFills';
import type { Fill, Trade } from './types';

const mk = (id: string, side: 'buy' | 'sell', qty: number, sec: number): Fill => ({
  id,
  externalId: id,
  orderId: '',
  account: 'A',
  symbol: 'NQZ6',
  root: 'NQ',
  side,
  qty,
  price: 100,
  time: new Date(Date.UTC(2026, 11, 8, 15, 0, sec)).toISOString(),
  commission: 0,
  source: 'tradovate',
  importBatchId: '',
  createdAt: '',
  updatedAt: '',
  deleted: false,
});

const asTrade = (t: ReturnType<typeof groupFills>[number]): Trade => ({
  ...t,
  id: t.key,
  tradingDate: '2026-12-08',
  createdAt: '',
  updatedAt: '',
  deleted: false,
});

describe('tradeFillRows', () => {
  it('tracks the running position of a short trade, using split quantities after a reversal', () => {
    const fills = [mk('1', 'buy', 2, 0), mk('2', 'sell', 5, 1), mk('3', 'buy', 1, 2), mk('4', 'buy', 2, 3)];
    const [, short] = groupFills(fills as GroupingFill[], { pointValueOf: () => 20, defaultFeePerContract: 0 });
    const rows = tradeFillRows(asTrade(short), new Map(fills.map((f) => [f.id, f])));
    expect(rows.map((r) => [r.fill.id, r.qty, r.role, r.positionAfter])).toEqual([
      ['2', 3, 'entry', -3], // 3 of the 5 contracts opened the short
      ['3', 1, 'exit', -2],
      ['4', 2, 'exit', 0],
    ]);
  });
});
