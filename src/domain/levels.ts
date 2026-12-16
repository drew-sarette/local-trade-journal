/** Key-level helpers. Pure. */

/**
 * Distance from a level to the entry, in points: avgEntry − levelPrice.
 * Positive = entry was above the level, negative = below.
 */
export function levelDistance(avgEntry: number, levelPrice: number): number {
  return Math.round((avgEntry - levelPrice) * 1e6) / 1e6;
}

/** "+12.5 above", "-3.25 below", "at level". */
export function describeDistance(points: number): string {
  if (points === 0) return 'at level';
  return `${points > 0 ? '+' : ''}${points} ${points > 0 ? 'above' : 'below'}`;
}
