import Papa from 'papaparse';
import { describe, expect, it } from 'vitest';
import { describeWithSamples, readSample } from '../test/samples';
import { isIbkrTradesCsv, parseFlexDateTime, parseIbkrTrades } from './parseIbkr';

const HEAD =
  '"ClientAccountID","AssetClass","Symbol","UnderlyingSymbol","Multiplier","TransactionType","TradeID","OrderID","Date/Time","Buy/Sell","Quantity","Price","Commission","LevelOfDetail"';
const row = (cells: (string | number)[]) => cells.map((c) => `"${c}"`).join(',');
const csv = (...rows: (string | number)[][]) => [HEAD, ...rows.map(row)].join('\n');

describe('parseIbkrTrades', () => {
  const text = csv(
    ['U1', 'FUT', 'MESM6', 'MES', 5, 'ExchTrade', '101', '9', '20260501;112557', 'BUY', 2, 7200.25, -1.24, 'EXECUTION'],
    ['U1', 'FUT', 'MESZ6', 'MES', 5, 'ExchTrade', '102', '9', '20261204;093000', 'SELL', -2, 7210, -1.24, 'EXECUTION'],
    ['U1', 'STK', 'MU', 'MU', 1, 'ExchTrade', '103', '9', '20260512;093000', 'BUY', 100, 774.69, -1, 'EXECUTION'],
    ['U1', 'OPT', 'QQQ   261028C00724000', 'QQQ', 100, 'ExchTrade', '104', '9', '20261028;100709', 'BUY', 1, 2.22, -0.55, 'EXECUTION'],
    ['U1', 'FUT', 'MNQZ6', 'MNQ', 2, 'BookTrade', '105', '', '20261027', 'SELL', -1, 0, 0, 'EXECUTION'],
    ['U1', 'FUT', 'MESM6', 'MES', 5, 'ExchTrade', '', '9', '20260501;112557', 'BUY', 2, 7200.25, -1.24, 'ORDER'],
  );
  const r = parseIbkrTrades(text);

  it('is recognised as an IBKR Flex Trades report', () => {
    expect(isIbkrTradesCsv(text)).toBe(true);
    expect(isIbkrTradesCsv('Fill ID,Order ID,B/S,Quantity\n1,2,Buy,1')).toBe(false);
  });

  it('imports futures executions: US Eastern times to UTC, sells as positive quantities, commission as a cost', () => {
    expect(r.fills).toEqual([
      expect.objectContaining({ source: 'ibkr', externalId: '101', account: 'U1', symbol: 'MESM6', root: 'MES', side: 'buy', qty: 2, price: 7200.25, commission: 1.24, time: '2026-05-01T15:25:57.000Z' }),
      // December is standard time: UTC-5.
      expect.objectContaining({ externalId: '102', side: 'sell', qty: 2, time: '2026-12-04T14:30:00.000Z' }),
    ]);
    expect(r.detectedOffsets).toEqual(['UTC-5 (US Eastern)', 'UTC-4 (US Eastern)']);
    expect(r.pointValues).toEqual({ MES: 5 });
  });

  it('skips stocks and options, summary rows, and book trades at price 0 (with a warning)', () => {
    expect(r.skippedAssetClasses).toEqual({ STK: 1, OPT: 1 });
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0]).toContain('MNQZ6 at price 0');
  });

  it('finds the column names below Flex header records', () => {
    const withHeaders = ['"BOF","U1","Trades","1","20260501","20261204"', '"BOA","U1"', text, '"EOA","U1"', '"EOF","U1"'].join('\n');
    expect(parseIbkrTrades(withHeaders).fills).toHaveLength(2);
  });

  it('explains which report to export instead of an Activity Statement', () => {
    const statement = 'Statement,Header,Field Name,Field Value\nStatement,Data,Title,Activity Statement';
    expect(parseIbkrTrades(statement).error).toContain('Activity Statement');
  });
});

describe('parseFlexDateTime', () => {
  it('reads the layouts a Flex Query can use', () => {
    for (const t of ['20260501;112557', '2026-05-01;11:25:57', '2026-05-01, 11:25:57', '20260501 112557', '05/01/2026 11:25:57'])
      expect(parseFlexDateTime(t), t).toBe('2026-05-01T11:25:57');
    expect(parseFlexDateTime('20261027')).toBeNull();
  });
});

describeWithSamples('parseIbkrTrades on samples/ibkr.csv', () => {
  const text = readSample('ibkr.csv');
  const r = parseIbkrTrades(text);
  const all = Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: true }).data;
  const futures = all.filter((x) => x.AssetClass === 'FUT');

  it('imports every futures fill except the book trade at price 0', () => {
    expect(r.error).toBeNull();
    expect(r.fills).toHaveLength(futures.length - 1);
    expect(r.warnings.filter((w) => !w.includes('price 0'))).toEqual([]);
  });

  it('commissions add up to IBKR’s', () => {
    const theirs = futures.reduce((s, x) => s + Math.abs(Number(x.Commission)), 0);
    expect(r.fills.reduce((s, f) => s + (f.commission ?? 0), 0)).toBeCloseTo(theirs, 6);
  });

  it('prices × multiplier match IBKR’s Proceeds on every fill', () => {
    const proceeds = new Map(futures.map((x) => [x.TradeID, Number(x.Proceeds)]));
    for (const f of r.fills) {
      const signed = (f.side === 'buy' ? -1 : 1) * f.qty * f.price * r.pointValues[f.root];
      expect(signed, f.externalId).toBeCloseTo(proceeds.get(f.externalId)!, 2);
    }
  });
});
