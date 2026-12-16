import { describe, expect, it } from 'vitest';
import { checkFillPrices, excursionFromBars } from './excursion';

const bar = (hhmm: string, low: number, high: number) => ({ time: `2026-12-08T${hhmm}:00.000Z`, low, high });
const bars = [
  bar('15:43', 90, 120), // before the trade: ignored
  bar('15:44', 98, 101), // entry minute
  bar('15:45', 96, 104),
  bar('15:46', 99, 107.5), // exit minute
  bar('15:47', 50, 200), // after the trade: ignored
];

describe('excursionFromBars', () => {
  it('long: MAE from the lowest low, MFE from the highest high', () => {
    const r = excursionFromBars(
      { direction: 'long', avgEntry: 100, entryTime: '2026-12-08T15:44:30.500Z', exitTime: '2026-12-08T15:46:10.000Z' },
      bars,
    );
    expect(r).toEqual({ maePoints: 4, mfePoints: 7.5, barsUsed: 3 });
  });

  it('short: mirrored', () => {
    const r = excursionFromBars(
      { direction: 'short', avgEntry: 100, entryTime: '2026-12-08T15:44:30.000Z', exitTime: '2026-12-08T15:46:10.000Z' },
      bars,
    );
    expect(r).toMatchObject({ maePoints: 7.5, mfePoints: 4 });
  });

  it('never negative (price never went against the trade)', () => {
    const r = excursionFromBars(
      { direction: 'long', avgEntry: 90, entryTime: '2026-12-08T15:45:00.000Z', exitTime: '2026-12-08T15:45:30.000Z' },
      bars,
    );
    expect(r).toMatchObject({ maePoints: 0, mfePoints: 14 });
  });

  it('null when the entry or exit minute has no bar', () => {
    const trade = { direction: 'long' as const, avgEntry: 100, entryTime: '2026-12-08T15:40:00.000Z', exitTime: '2026-12-08T15:45:00.000Z' };
    expect(excursionFromBars(trade, bars)).toBeNull();
    expect(excursionFromBars({ ...trade, entryTime: '2026-12-08T15:44:00.000Z', exitTime: '2026-12-08T15:50:00.000Z' }, bars)).toBeNull();
  });
});

describe('checkFillPrices', () => {
  const byMinute = new Map(bars.map((b) => [Date.parse(b.time), b]));
  const at = (hhmmss: string, price: number) => ({ time: `2026-12-08T${hhmmss}.000Z`, price });

  it('passes when fills are inside their bars (within tolerance)', () => {
    expect(checkFillPrices([at('15:44:30', 100), at('15:46:10', 107.75)], byMinute, 0.5)).toEqual({ mismatch: false, offset: null });
  });

  it('flags fills outside their bar and reports how far off the bars are', () => {
    // 15:44 bar is 98–101 (mid 99.5); a fill at 350 means the bars are ~250 points lower.
    expect(checkFillPrices([at('15:44:30', 350)], byMinute, 0.5)).toEqual({ mismatch: true, offset: -250.5 });
  });

  it('ignores fills in minutes without a bar', () => {
    expect(checkFillPrices([at('16:30:00', 999)], byMinute, 0.5).mismatch).toBe(false);
  });
});
