import { readFileSync } from 'node:fs';
import Papa from 'papaparse';
import { describe, expect, it } from 'vitest';
import { groupFills } from '../domain/grouping';
import { DEFAULT_CONTRACT_SPECS } from '../domain/contracts';
import { parseTradovateFills } from './parseTradovate';

const sample = (name: string) => readFileSync(new URL(`../../samples/${name}`, import.meta.url), 'utf8');

describe('parseTradovateFills on samples/Fills.csv', () => {
  const result = parseTradovateFills(sample('Fills.csv'), 'America/Chicago');

  it('reads every fill without warnings', () => {
    expect(result.error).toBeNull();
    expect(result.warnings).toEqual([]);
    expect(result.fills).toHaveLength(279);
  });

  it('maps the first row correctly', () => {
    expect(result.fills[0]).toEqual({
      source: 'tradovate',
      externalId: '713136051368',
      orderId: '713136051361',
      account: 'DEMO7345243',
      symbol: 'MESZ6',
      root: 'MES',
      side: 'buy',
      qty: 1,
      price: 7223.5,
      time: '2026-12-08T15:44:07.518Z',
      commission: 0.39,
    });
  });

  it('detects the export timezone offset (US Central, winter)', () => {
    expect(result.detectedOffsets).toEqual(['UTC-6']);
  });

  it('reads tick sizes per product', () => {
    expect(result.tickSizes).toEqual({ MES: 0.25, MNQ: 0.25, NQ: 0.25, NNQ: 0.5 });
  });

  it('total P&L matches Tradovate\'s own Performance report', () => {
    const pointValues = new Map(DEFAULT_CONTRACT_SPECS.map((s) => [s.root, s.pointValue]));
    const fills = result.fills.map((f) => ({ ...f, id: f.externalId }));
    const trades = groupFills(fills, { pointValueOf: (r) => pointValues.get(r)!, defaultFeePerContract: 0 });

    expect(trades.every((t) => t.status === 'closed')).toBe(true);
    const ourGross = trades.reduce((s, t) => s + t.pnlGross!, 0);

    // Performance "pnl" looks like "$(21.25)" or "$1,010.00".
    const perf = Papa.parse<Record<string, string>>(sample('Performance(1).csv'), { header: true, skipEmptyLines: true });
    const theirGross = perf.data.reduce((s, row) => {
      const n = Number(row.pnl.replace(/[$,)]/g, '').replace('(', '-'));
      return s + n;
    }, 0);

    expect(ourGross).toBeCloseTo(theirGross, 2);
    // Commissions: total from the file.
    const totalCommission = result.fills.reduce((s, f) => s + f.commission!, 0);
    expect(trades.reduce((s, t) => s + t.fees, 0)).toBeCloseTo(totalCommission, 2);
  });
});

describe('parseTradovateFills: other files and edge cases', () => {
  it.each([
    ['Performance(1).csv', 'Performance'],
    ['Orders(1).csv', 'Orders'],
    ['Position History.csv', 'Position History'],
  ])('recognises %s as a %s report', (file, name) => {
    const r = parseTradovateFills(sample(file), 'America/Chicago');
    expect(r.fills).toHaveLength(0);
    expect(r.error).toContain(`"${name}"`);
  });

  const header =
    'Fill ID,Order ID,_timestamp,Timestamp,Account,B/S,Quantity,Price,Contract,Product,commission,_tickSize';

  it('empty commission becomes null', () => {
    const r = parseTradovateFills(
      `${header}\n1,2,2026-07-01 14:00:00.000Z,07/01/2026 09:00:00,ACC, Buy,1,100,NQU6,NQ,,0.25`,
      'America/Chicago',
    );
    expect(r.fills[0].commission).toBeNull();
    expect(r.detectedOffsets).toEqual(['UTC-5']); // Central daylight time
  });

  it('falls back to the local column + timezone when there is no UTC column', () => {
    const noUtc = 'Fill ID,Order ID,Timestamp,Account,B/S,Quantity,Price,Contract,Product,commission';
    const r = parseTradovateFills(`${noUtc}\n1,2,12/08/2026 09:44:07,ACC, Sell,2,100,NQZ6,NQ,2.58`, 'America/Chicago');
    expect(r.fills[0].time).toBe('2026-12-08T15:44:07.000Z');
    expect(r.warnings[0]).toContain('America/Chicago');
  });

  it('skips bad rows with a warning', () => {
    const r = parseTradovateFills(
      `${header}\n1,2,2026-07-01 14:00:00.000Z,07/01/2026 09:00:00,ACC, Hold,1,100,NQU6,NQ,1,0.25`,
      'America/Chicago',
    );
    expect(r.fills).toHaveLength(0);
    expect(r.warnings[0]).toMatch(/Line 2: unknown side/);
  });
});
