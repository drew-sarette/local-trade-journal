/**
 * Plain-language highlights for the Stats page: the best and worst playbook, tag, hour… and
 * the tag that shows up on losing trades much more than on winners. Pure.
 *
 * Only groups with at least `minTrades` closed trades count, so a lucky trade or two can't
 * become a "best playbook".
 */
import { NONE_KEY, type Breakdown } from './stats';
import { pnlIn, type TradeRow, type Unit } from './tradeRows';

/** Fewest closed trades a group needs before it is called best or worst. */
export const HIGHLIGHT_MIN_TRADES = 10;

/** A group of a dimension (playbook, tag, hour…) that stands out. */
export interface GroupHighlight {
  kind: 'best' | 'worst';
  /** Which dimension, e.g. 'playbook' (the caller's name for it). */
  dimension: string;
  key: string;
  net: number;
  trades: number;
}

/** A tag that is on a much bigger share of losing trades than of winning ones. */
export interface LoserTagHighlight {
  tagId: string;
  /** Losing trades with the tag, and all losing trades. */
  losers: number;
  ofLosers: number;
  /** Share of losers and of winners with the tag (0..1). */
  loserShare: number;
  winnerShare: number;
}

/**
 * The best group (if it made money) and the worst (if it lost money) of one dimension.
 * Needs at least two groups with enough trades, or there is nothing to compare.
 */
export function bestAndWorst(dimension: string, groups: Breakdown[], minTrades = HIGHLIGHT_MIN_TRADES): GroupHighlight[] {
  const ok = groups.filter((g) => g.key !== NONE_KEY && g.stats.trades >= minTrades);
  if (ok.length < 2) return [];
  const sorted = [...ok].sort((a, b) => b.stats.net - a.stats.net);
  const best = sorted[0];
  const worst = sorted[sorted.length - 1];
  const out: GroupHighlight[] = [];
  if (best.stats.net > 0) out.push({ kind: 'best', dimension, key: best.key, net: best.stats.net, trades: best.stats.trades });
  if (worst.stats.net < 0) out.push({ kind: 'worst', dimension, key: worst.key, net: worst.stats.net, trades: worst.stats.trades });
  return out;
}

/**
 * The tag whose share of losing trades most exceeds its share of winning trades: what the
 * losers have in common. Needs `minTrades` losers and the tag on at least 3 of them.
 * Tags in `exclude` (e.g. one already named as the worst tag) are skipped.
 */
export function loserTag(
  rows: TradeRow[],
  unit: Unit,
  known: Set<string>,
  minTrades = HIGHLIGHT_MIN_TRADES,
  exclude: Set<string> = new Set(),
): LoserTagHighlight | null {
  const losers: TradeRow[] = [];
  const winners: TradeRow[] = [];
  for (const r of rows) {
    const pnl = pnlIn(r, unit);
    if (pnl === null) continue;
    if (pnl < 0) losers.push(r);
    else if (pnl > 0) winners.push(r);
  }
  if (losers.length < minTrades) return null;
  const count = (list: TradeRow[]) => {
    const m = new Map<string, number>();
    for (const r of list) for (const id of r.tagIds) if (known.has(id)) m.set(id, (m.get(id) ?? 0) + 1);
    return m;
  };
  const onLosers = count(losers);
  const onWinners = count(winners);
  let best: LoserTagHighlight | null = null;
  for (const [tagId, n] of onLosers) {
    if (n < 3 || exclude.has(tagId)) continue;
    const loserShare = n / losers.length;
    const winnerShare = winners.length ? (onWinners.get(tagId) ?? 0) / winners.length : 0;
    const gap = loserShare - winnerShare;
    if (gap <= 0) continue;
    if (!best || gap > best.loserShare - best.winnerShare || (gap === best.loserShare - best.winnerShare && tagId < best.tagId)) {
      best = { tagId, losers: n, ofLosers: losers.length, loserShare, winnerShare };
    }
  }
  return best;
}
