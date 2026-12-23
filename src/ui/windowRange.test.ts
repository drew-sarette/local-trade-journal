import { describe, expect, it } from 'vitest';
import { windowRange } from './windowRange';

const at = (bodyTop: number, count = 1000) => windowRange({ count, rowHeight: 40, bodyTop, viewHeight: 800, overscan: 10 });

describe('windowRange', () => {
  it('table below the top of the screen: the first rows, to the bottom edge plus overscan', () =>
    expect(at(200)).toEqual({ start: 0, end: 25 })); // (800 − 200) / 40 = 15 rows on screen, + 10

  it('scrolled into the table: the rows on screen, with overscan both ways', () =>
    expect(at(-4000)).toEqual({ start: 90, end: 130 })); // rows 100–119 on screen

  it('scrolled to the end: never past the last row', () => expect(at(-39_800)).toEqual({ start: 985, end: 1000 }));

  it('table further down than the screen: nothing but overscan', () => expect(at(2000)).toEqual({ start: 0, end: 0 }));

  it('an empty list', () => expect(at(0, 0)).toEqual({ start: 0, end: 0 }));
});
