import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseTradingViewBars, rootFromTradingViewFileName } from './parseTradingView';

const SAMPLE = 'CME_MINI_NQ1!, 1.csv';
const sample = readFileSync(new URL(`../../samples/${SAMPLE}`, import.meta.url), 'utf8');

describe('parseTradingViewBars on the sample', () => {
  const r = parseTradingViewBars(sample);

  it('reads all bars without problems', () => {
    expect(r.error).toBeNull();
    expect(r.warnings).toEqual([]);
    expect(r.bars).toHaveLength(300);
  });

  it('converts Unix seconds to UTC', () => {
    expect(r.bars[0]).toEqual({ time: '2026-12-16T11:29:00.000Z', open: 26279, high: 26279.25, low: 26276.25, close: 26278.25 });
    expect(r.bars[299].time).toBe('2026-12-16T16:28:00.000Z');
  });
});

describe('parseTradingViewBars edge cases', () => {
  it('accepts ISO times with offset and extra columns', () => {
    const r = parseTradingViewBars(
      'time,open,high,low,close,Volume\n2026-12-08T09:44:00-06:00,1,2,0.5,1.5,10\n2026-12-08T09:45:00-06:00,1,2,0.5,1.5,10',
    );
    expect(r.bars.map((b) => b.time)).toEqual(['2026-12-08T15:44:00.000Z', '2026-12-08T15:45:00.000Z']);
  });

  it('rejects other timeframes', () => {
    const r = parseTradingViewBars('time,open,high,low,close\n1797420000,1,2,0,1\n1797420300,1,2,0,1\n1797420600,1,2,0,1');
    expect(r.error).toContain('not 1-minute');
  });

  it('tolerates market breaks (most gaps are still 1 minute)', () => {
    const r = parseTradingViewBars('time,open,high,low,close\n1797420000,1,2,0,1\n1797420060,1,2,0,1\n1797420120,1,2,0,1\n1797423720,1,2,0,1');
    expect(r.error).toBeNull();
  });

  it('rejects files that are not TradingView exports', () => {
    expect(parseTradingViewBars('Fill ID,Price\n1,2').error).toContain('Not a TradingView');
  });

  it('skips bad rows with a warning', () => {
    const r = parseTradingViewBars('time,open,high,low,close\n1797420000,1,2,0,1\nabc,1,2,0,1\n1797420120,1,0,2,1');
    expect(r.bars).toHaveLength(1);
    expect(r.warnings).toHaveLength(2);
  });
});

describe('rootFromTradingViewFileName', () => {
  it.each([
    [SAMPLE, 'NQ'],
    ['CME_MINI_MNQ1!, 1.csv', 'MNQ'],
    ['CME_MINI_NQZ2026, 1.csv', 'NQ'],
    ['NYMEX_CL1!, 1 (2).csv', 'CL'],
    ['COMEX:MGC1!, 1.csv', 'MGC'],
  ])('%s → %s', (name, root) => expect(rootFromTradingViewFileName(name)).toBe(root));

  it('null when unclear', () => expect(rootFromTradingViewFileName('!!!.csv')).toBeNull());
});
