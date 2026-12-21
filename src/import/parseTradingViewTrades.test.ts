import Papa from 'papaparse';
import { describe, expect, it } from 'vitest';
import { groupFills } from '../domain/grouping';
import { describeWithSamples, readSample } from '../test/samples';
import {
  isTradingViewTradesCsv,
  parseTradingViewDateTime,
  parseTradingViewTrades,
  splitTradingViewSymbol,
  TRADINGVIEW_ACCOUNT,
} from './parseTradingViewTrades';

const HEAD =
  'Symbol,Trade number,Type,Date and time,Order ID,Signal,Price,Size (qty),Size (value),Net PnL USD,Return %,Commission USD,Cumulative PnL USD,Cumulative PnL %';
const row = (cells: (string | number)[]) => cells.map((c) => (String(c).includes(',') ? `"${c}"` : c)).join(',');
const csv = (...rows: (string | number)[][]) => [HEAD, ...rows.map(row)].join('\n');
// Symbol, trade, type, time, order, price, qty, value, commission
const r_ = (sym: string, trade: number, type: string, time: string, order: string, price: number, qty: number, value: number, comm = 0) =>
  [sym, trade, type, time, order, order, price, qty, value, 0, 0, comm, 0, 0];

const CT = 'America/Chicago';

describe('parseTradingViewTrades', () => {
  // Newest first, like the real export. Trade 2 is reversed into trade 3 by order 30.
  const text = csv(
    r_('CME_MINI:MNQ1!', 3, 'Exit long', 'Dec 1, 2026, 09:05', '40', 21010, 1, 42020, 1.04),
    r_('CME_MINI:MNQ1!', 3, 'Entry long', 'Dec 1, 2026, 09:01', '30', 21000, 1, 42000, 1.04),
    r_('CME_MINI:MNQ1!', 2, 'Exit short', 'Dec 1, 2026, 09:01', '30', 21000, 1, 42000, 1.04),
    r_('CME_MINI:MNQ1!', 2, 'Entry short', 'Dec 1, 2026, 09:00', '20', 21005, 1, 42010, 1.04),
    r_('NASDAQ:AAPL', 1, 'Exit long', 'Jun 2, 2026, 10:00', '11', 200, 5, 1000),
    r_('COINBASE:BTCUSD', 1, 'Entry long', 'Jun 2, 2026, 09:00', '10', 60000, 0.1, 6000),
    r_('CME_MINI:NQZ2026', 4, 'Entry long', 'Jun 2, 2026, 09:30', '50', 20000, 2, 800000, 4),
  );
  const r = parseTradingViewTrades(text, CT);

  it('is recognised as a TradingView trade history', () => {
    expect(isTradingViewTradesCsv(text)).toBe(true);
    expect(isTradingViewTradesCsv('Fill ID,Order ID,B/S,Quantity\n1,2,Buy,1')).toBe(false);
  });

  it('imports futures in trading order, reading times in the display timezone', () => {
    expect(r.error).toBeNull();
    expect(r.warnings).toEqual([]);
    expect(r.fills.map((f) => [f.externalId, f.side, f.time])).toEqual([
      ['50:4:entry', 'buy', '2026-06-02T14:30:00.000Z'], // June: CDT, UTC-5
      ['20:2:entry', 'sell', '2026-12-01T15:00:00.000Z'], // December: CST, UTC-6
      // Same minute: the exit of trade 2 comes before the entry of trade 3.
      ['30:2:exit', 'buy', '2026-12-01T15:01:00.000Z'],
      ['30:3:entry', 'buy', '2026-12-01T15:01:00.001Z'],
      ['40:3:exit', 'sell', '2026-12-01T15:05:00.000Z'],
    ]);
    expect(r.detectedOffsets).toEqual([`UTC-6 (read as ${CT})`, `UTC-5 (read as ${CT})`]);
  });

  it('fills carry symbol, root, account, and half the trade’s commission each', () => {
    expect(r.fills[0]).toMatchObject({ source: 'tradingview', symbol: 'NQZ2026', root: 'NQ', qty: 2, price: 20000, commission: 2, account: TRADINGVIEW_ACCOUNT, orderId: '50' });
    expect(r.fills[1]).toMatchObject({ symbol: 'MNQ1!', root: 'MNQ', commission: 0.52 });
  });

  it('works out each product’s point value', () => {
    expect(r.pointValues).toEqual({ MNQ: 2, NQ: 20 });
  });

  it('counts the stock and crypto rows it skips', () => {
    expect(r.skipped).toEqual({ stock: 1, crypto: 1 });
  });

  it('a reversal groups into two trades', () => {
    const fills = r.fills.filter((f) => f.root === 'MNQ').map((f, i) => ({ ...f, id: String(i) }));
    const trades = groupFills(fills, { pointValueOf: () => 2, defaultFeePerContract: 0 });
    expect(trades.map((t) => [t.direction, t.allocations.length])).toEqual([
      ['short', 2],
      ['long', 2],
    ]);
  });

  it('warns about rows it cannot read', () => {
    const bad = parseTradingViewTrades(csv(r_('CME:ES1!', 1, 'Entry long', 'yesterday', '1', 6000, 1, 300000)), CT);
    expect(bad.fills).toEqual([]);
    expect(bad.warnings[0]).toContain('invalid date and time');
  });

  it('explains a file that is not a trade history', () => {
    expect(parseTradingViewTrades('Symbol,Side,Qty\nES,Buy,1', CT).error).toContain('Not a TradingView trade history');
  });
});

describe('TradingView symbols and times', () => {
  it('splits exchange, symbol and root', () => {
    expect(splitTradingViewSymbol('CME_MINI:MNQ1!')).toEqual({ exchange: 'CME_MINI', symbol: 'MNQ1!', root: 'MNQ' });
    expect(splitTradingViewSymbol('COMEX:GCG2027')).toEqual({ exchange: 'COMEX', symbol: 'GCG2027', root: 'GC' });
    expect(splitTradingViewSymbol('ES2!').root).toBe('ES');
  });

  it('reads the date layouts', () => {
    expect(parseTradingViewDateTime('Mar 16, 2026, 14:08')).toBe('2026-03-16T14:08:00');
    expect(parseTradingViewDateTime('Dec 1, 2026, 9:05')).toBe('2026-12-01T09:05:00');
    expect(parseTradingViewDateTime('2026-03-16 14:08:30')).toBe('2026-03-16T14:08:30');
    expect(parseTradingViewDateTime('16/03/2026')).toBeNull();
  });
});

describeWithSamples('parseTradingViewTrades on the TradingView sample', () => {
  const text = readSample('paper-trading-trade-history-2026-12-21T17_07_37.326Z.csv');
  const r = parseTradingViewTrades(text, CT);
  const all = Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: true }).data;
  const isFutures = (s: string) => /^(CME|CME_MINI|COMEX|NYMEX|CBOT)/.test(s);
  const futures = all.filter((x) => isFutures(x.Symbol));

  it('imports every futures row and skips the rest', () => {
    expect(r.error).toBeNull();
    expect(r.warnings).toEqual([]);
    expect(r.fills).toHaveLength(futures.length);
    expect(new Set(r.fills.map((f) => f.externalId)).size).toBe(r.fills.length);
    expect(Object.values(r.skipped).reduce((a, b) => a + b, 0)).toBe(all.length - futures.length);
  });

  it('net P&L of each grouped trade matches TradingView’s (within its rounding)', () => {
    const fills = r.fills.map((f, i) => ({ ...f, id: String(i) }));
    const trades = groupFills(fills, { pointValueOf: (root) => r.pointValues[root], defaultFeePerContract: 0 });
    // TradingView's own net P&L per trade number; the fill id carries the trade number.
    const theirs = new Map(futures.map((x) => [x['Trade number'], Number(x['Net PnL USD'])]));
    const byId = new Map(fills.map((f) => [f.id, f]));
    let compared = 0;
    for (const t of trades) {
      if (t.status !== 'closed') continue;
      const nums = new Set(t.allocations.map((a) => byId.get(a.fillId)!.externalId.split(':')[1]));
      if (nums.size !== 1) continue; // compare only trades that are exactly one TradingView trade
      const n = [...nums][0];
      expect(Math.abs(t.pnlNet! - theirs.get(n)!), `trade ${n}`).toBeLessThan(0.75);
      compared++;
    }
    expect(compared).toBeGreaterThan(100);
  });
});
