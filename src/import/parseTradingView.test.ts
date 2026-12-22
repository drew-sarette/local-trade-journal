import { describe, expect, it } from 'vitest';
import { describeWithSamples, readSample } from '../test/samples';
import { barSeries, excursionFromBars } from '../domain/excursion';
import { parseTradingViewBars, rootFromTradingViewFileName } from './parseTradingView';

const SAMPLE = 'CME_MINI_NQ1!, 1.csv';
const sample = readSample(SAMPLE);

describeWithSamples('parseTradingViewBars on the sample', () => {
  const r = parseTradingViewBars(sample);

  it('reads all bars without problems', () => {
    expect(r.error).toBeNull();
    expect(r.barSeconds).toBe(60);
    expect(r.warnings).toEqual([]);
    expect(r.bars).toHaveLength(300);
  });

  it('converts Unix seconds to UTC', () => {
    expect(r.bars[0]).toEqual({ time: '2026-12-16T11:29:00.000Z', open: 26279, high: 26279.25, low: 26276.25, close: 26278.25 });
    expect(r.bars[299].time).toBe('2026-12-16T16:28:00.000Z');
  });
});

describeWithSamples('parseTradingViewBars on the 10-second sample', () => {
  const r = parseTradingViewBars(readSample('CME_MINI_DL_NQ1!, 10S.csv'));

  it('reads 10-second bars, with their skipped bars and the daily break', () => {
    expect(r).toMatchObject({ error: null, barSeconds: 10, warnings: [] });
    expect(r.bars).toHaveLength(2719);
  });

  it('MAE/MFE from 10-second bars is never bigger than from the same bars as 1-minute bars', () => {
    // The same data rolled up into 1-minute bars.
    const byMinute = new Map<number, { time: string; high: number; low: number }>();
    for (const b of r.bars) {
      const m = Math.floor(Date.parse(b.time) / 60_000) * 60_000;
      const x = byMinute.get(m);
      byMinute.set(m, x ? { ...x, high: Math.max(x.high, b.high), low: Math.min(x.low, b.low) } : { time: new Date(m).toISOString(), high: b.high, low: b.low });
    }
    const tens = barSeries(r.bars, 10_000);
    const mins = barSeries([...byMinute.values()], 60_000);
    let compared = 0;
    let smaller = 0;
    // A 3-minute long every 7 minutes, entering at the 10th second's close price.
    for (let i = 10; i + 30 < r.bars.length; i += 42) {
      const entryTime = new Date(Date.parse(r.bars[i].time) + 5_000).toISOString();
      const exitTime = new Date(Date.parse(entryTime) + 180_000).toISOString();
      const trade = { direction: 'long' as const, avgEntry: r.bars[i].close, entryTime, exitTime };
      const a = excursionFromBars(trade, tens);
      const b = excursionFromBars(trade, mins);
      if (!a || !b) continue;
      expect(a.maePoints).toBeLessThanOrEqual(b.maePoints);
      expect(a.mfePoints).toBeLessThanOrEqual(b.mfePoints);
      if (a.maePoints < b.maePoints || a.mfePoints < b.mfePoints) smaller++;
      compared++;
    }
    expect(compared).toBeGreaterThan(40);
    expect(smaller).toBeGreaterThan(0);
  });
});

describe('parseTradingViewBars edge cases', () => {
  it('accepts ISO times with offset and extra columns', () => {
    const r = parseTradingViewBars(
      'time,open,high,low,close,Volume\n2026-12-08T09:44:00-06:00,1,2,0.5,1.5,10\n2026-12-08T09:45:00-06:00,1,2,0.5,1.5,10',
    );
    expect(r.bars.map((b) => b.time)).toEqual(['2026-12-08T15:44:00.000Z', '2026-12-08T15:45:00.000Z']);
  });

  it('reads any bar size from the spacing', () => {
    const r = parseTradingViewBars('time,open,high,low,close\n1797420000,1,2,0,1\n1797420300,1,2,0,1\n1797420600,1,2,0,1');
    expect(r).toMatchObject({ error: null, barSeconds: 300 });
  });

  it('tolerates market breaks and skipped bars (most gaps are still the bar size)', () => {
    const r = parseTradingViewBars('time,open,high,low,close\n1797420000,1,2,0,1\n1797420060,1,2,0,1\n1797420120,1,2,0,1\n1797423720,1,2,0,1');
    expect(r).toMatchObject({ error: null, barSeconds: 60 });
  });

  it('needs 2 bars to tell their size', () => {
    expect(parseTradingViewBars('time,open,high,low,close\n1797420000,1,2,0,1').error).toContain('at least 2 bars');
  });

  it('rejects files that are not TradingView exports', () => {
    expect(parseTradingViewBars('Fill ID,Price\n1,2').error).toContain('Not a TradingView');
  });

  it('skips bad rows with a warning', () => {
    const r = parseTradingViewBars('time,open,high,low,close\n1797420000,1,2,0,1\nabc,1,2,0,1\n1797420120,1,0,2,1\n1797420180,1,2,0,1');
    expect(r.bars).toHaveLength(2);
    expect(r.warnings).toHaveLength(2);
  });
});

describe('rootFromTradingViewFileName', () => {
  it.each([
    [SAMPLE, 'NQ'],
    ['CME_MINI_DL_NQ1!, 10S.csv', 'NQ'],
    ['CME_MINI_MNQ1!, 1.csv', 'MNQ'],
    ['CME_MINI_NQZ2026, 1.csv', 'NQ'],
    ['NYMEX_CL1!, 1 (2).csv', 'CL'],
    ['COMEX:MGC1!, 1.csv', 'MGC'],
  ])('%s → %s', (name, root) => expect(rootFromTradingViewFileName(name)).toBe(root));

  it('null when unclear', () => expect(rootFromTradingViewFileName('!!!.csv')).toBeNull());
});
