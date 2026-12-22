import { describe, expect, it } from 'vitest';
import { bestAndWorst, loserTag } from './highlights';
import { computeStats, NONE_KEY, type Breakdown } from './stats';
import type { TradeRow } from './tradeRows';

const row = (pnl: number, tagIds: string[] = []): TradeRow =>
  ({ trade: { pnlNet: pnl, pnlPoints: pnl, fees: 0 }, r: null, tagIds }) as unknown as TradeRow;
const group = (key: string, pnls: number[]): Breakdown => ({ key, stats: computeStats(pnls.map((p) => row(p))) });
const many = (n: number, pnl: number) => Array.from({ length: n }, () => pnl);

describe('bestAndWorst', () => {
  it('names the best money-maker and the worst money-loser', () => {
    const out = bestAndWorst('playbook', [group('a', many(10, 5)), group('b', many(12, -3)), group('c', many(10, 1))], 10);
    expect(out).toEqual([
      { kind: 'best', dimension: 'playbook', key: 'a', net: 50, trades: 10 },
      { kind: 'worst', dimension: 'playbook', key: 'b', net: -36, trades: 12 },
    ]);
  });

  it('ignores small groups and the "none" group', () => {
    const out = bestAndWorst('playbook', [group('a', many(10, 5)), group('tiny', many(3, 100)), group(NONE_KEY, many(20, -9))], 10);
    expect(out).toEqual([]); // only one group is big enough: nothing to compare
  });

  it('does not call a losing group "best" or a winning one "worst"', () => {
    const out = bestAndWorst('hour', [group('9', many(10, -1)), group('10', many(10, -2))], 10);
    expect(out.map((h) => [h.kind, h.key])).toEqual([['worst', '10']]);
  });
});

describe('loserTag', () => {
  it('finds the tag far more common on losers than winners', () => {
    const rows = [
      ...many(6, -1).map((p) => row(p, ['fomo', 'trend'])),
      ...many(4, -1).map((p) => row(p, ['trend'])),
      ...many(10, 1).map((p) => row(p, ['trend'])),
      row(2, ['fomo']),
    ];
    expect(loserTag(rows, 'dollars', new Set(['fomo', 'trend']), 10)).toEqual({
      tagId: 'fomo',
      losers: 6,
      ofLosers: 10,
      loserShare: 0.6,
      winnerShare: 1 / 11,
    });
  });

  it('needs enough losers', () => {
    expect(loserTag(many(5, -1).map((p) => row(p, ['fomo'])), 'dollars', new Set(['fomo']), 10)).toBeNull();
  });

  it('skips excluded tags', () => {
    const rows = [...many(6, -1).map((p) => row(p, ['fomo', 'chop'])), ...many(4, -1).map((p) => row(p)), ...many(10, 1).map((p) => row(p, ['chop']))];
    expect(loserTag(rows, 'dollars', new Set(['fomo', 'chop']), 10, new Set(['fomo']))).toBeNull(); // chop is more common on winners
    expect(loserTag(rows, 'dollars', new Set(['fomo', 'chop']), 10)?.tagId).toBe('fomo');
  });
});
