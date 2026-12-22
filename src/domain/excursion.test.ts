import { describe, expect, it } from 'vitest';
import { barIndexAt, barSeries, barSizeLabel, checkFillPrices, excursionFromBars } from './excursion';

const MIN = 60_000;
const bar = (hhmmss: string, low: number, high: number) => ({ time: `2026-12-08T${hhmmss.length === 5 ? `${hhmmss}:00` : hhmmss}.000Z`, low, high });
const bars = [
  bar('15:43', 90, 120), // before the trade: ignored
  bar('15:44', 98, 101), // entry minute
  bar('15:45', 96, 104),
  bar('15:46', 99, 107.5), // exit minute
  bar('15:47', 50, 200), // after the trade: ignored
];
const minutes = barSeries(bars, MIN);
const at = (hhmmss: string) => `2026-12-08T${hhmmss}.000Z`;
const long = (entry: string, exit: string, avgEntry = 100) => ({ direction: 'long' as const, avgEntry, entryTime: at(entry), exitTime: at(exit) });

describe('excursionFromBars', () => {
  it('long: MAE from the lowest low, MFE from the highest high', () => {
    expect(excursionFromBars(long('15:44:30', '15:46:10'), minutes)).toEqual({ maePoints: 4, mfePoints: 7.5, barsUsed: 3 });
  });

  it('short: mirrored', () => {
    expect(excursionFromBars({ ...long('15:44:30', '15:46:10'), direction: 'short' }, minutes)).toMatchObject({ maePoints: 7.5, mfePoints: 4 });
  });

  it('never negative (price never went against the trade)', () => {
    expect(excursionFromBars(long('15:45:00', '15:45:30', 90), minutes)).toMatchObject({ maePoints: 0, mfePoints: 14 });
  });

  it('null when the trade starts before the first bar or ends after the last', () => {
    expect(excursionFromBars(long('15:40:00', '15:45:00'), minutes)).toBeNull();
    expect(excursionFromBars(long('15:44:00', '15:50:00'), minutes)).toBeNull();
  });

  it('works on 10-second bars, using only the bars the trade was in', () => {
    const tens = barSeries([bar('15:44:00', 90, 120), bar('15:44:10', 99, 101), bar('15:44:20', 98.5, 102), bar('15:44:30', 50, 200)], 10_000);
    // In at 15:44:12, out at 15:44:25: only the 15:44:10 and 15:44:20 bars.
    expect(excursionFromBars(long('15:44:12', '15:44:25'), tens)).toEqual({ maePoints: 1.5, mfePoints: 2, barsUsed: 2 });
  });

  it('a missing bar (nothing traded) inside the trade is fine', () => {
    // 15:44:10 is missing; the entry falls in it.
    const tens = barSeries([bar('15:44:00', 99, 100), bar('15:44:20', 97, 103), bar('15:44:30', 99, 101)], 10_000);
    expect(excursionFromBars(long('15:44:15', '15:44:35'), tens)).toEqual({ maePoints: 3, mfePoints: 3, barsUsed: 2 });
  });

  it('null across a long break in the data (e.g. the daily close)', () => {
    const gap = barSeries([bar('15:44', 99, 101), bar('16:30', 99, 101)], MIN);
    expect(excursionFromBars(long('15:44:10', '16:30:10'), gap)).toBeNull();
    // Entered in the gap, long after the last bar before it.
    expect(excursionFromBars(long('16:20:00', '16:30:10'), gap)).toBeNull();
  });

  it('works on hourly and daily bars', () => {
    const hours = barSeries([bar('14:00', 95, 105), bar('15:00', 90, 110), bar('16:00', 80, 120)], 3_600_000);
    expect(excursionFromBars(long('14:30:00', '15:10:00'), hours)).toMatchObject({ maePoints: 10, mfePoints: 10, barsUsed: 2 });
  });
});

describe('barIndexAt', () => {
  it('finds the bar a time falls in, or -1 in a gap', () => {
    const s = barSeries([bar('15:44:00', 1, 2), bar('15:44:30', 1, 2)], 10_000);
    expect(barIndexAt(s, Date.parse(at('15:44:05')))).toBe(0);
    expect(barIndexAt(s, Date.parse(at('15:44:15')))).toBe(-1);
    expect(barIndexAt(s, Date.parse(at('15:44:39')))).toBe(1);
    expect(barIndexAt(s, Date.parse(at('15:43:59')))).toBe(-1);
  });
});

describe('barSizeLabel', () => {
  it.each([
    [1, '1-second'],
    [10, '10-second'],
    [90, '90-second'],
    [60, '1-minute'],
    [300, '5-minute'],
    [3600, '1-hour'],
    [14400, '4-hour'],
    [86400, '1-day'],
    [604800, '1-week'],
    [2678400, '1-month'],
  ])('%i s → %s', (s, label) => expect(barSizeLabel(s)).toBe(label));
});

describe('checkFillPrices', () => {
  const fill = (hhmmss: string, price: number) => ({ time: at(hhmmss), price });

  it('passes when fills are inside their bars (within tolerance)', () => {
    expect(checkFillPrices([fill('15:44:30', 100), fill('15:46:10', 107.75)], minutes, 0.5)).toEqual({ mismatch: false, offset: null });
  });

  it('flags fills outside their bar and reports how far off the bars are', () => {
    // 15:44 bar is 98–101 (mid 99.5); a fill at 350 means the bars are ~250 points lower.
    expect(checkFillPrices([fill('15:44:30', 350)], minutes, 0.5)).toEqual({ mismatch: true, offset: -250.5 });
  });

  it('ignores fills outside every bar', () => {
    expect(checkFillPrices([fill('16:30:00', 999)], minutes, 0.5).mismatch).toBe(false);
  });
});
