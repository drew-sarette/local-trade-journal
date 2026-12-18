/**
 * The trader score ("snowflake"): six parts of trading performance, each scored 0–100, and
 * the overall score = their weighted average. Pure.
 *
 * Parts (closed trades only), with their weight:
 * - Win rate (15%):    how often do trades win? Wins ÷ closed trades; 60% or more → 100, in a
 *                      straight line down to 0%.
 * - Payoff (15%):      how big are wins next to losses? Average win ÷ |average loss|:
 *                      1.0 → 40, 1.5 → 60, 2.0 → 80, 3.0 or more → 100; no wins → 0, no losses → 100.
 *                      Together these two make up the edge. Profit factor is not a part: it can be
 *                      calculated from them (payoff × win rate ÷ (1 − win rate)).
 * - Process (25%):     are the playbooks followed? Share of rated trades that followed their
 *                      playbook (domain/process.ts).
 * - Sortino (20%):     how steady are the days? Annualized Sortino ratio of daily P&L (only losing
 *                      days count as risk). 0 or less → 0, 1 → 40, 2 → 70, 3 → 90, 4 or more → 100.
 * - Drawdown (15%):    how deep do losing streaks go? 100 − 10 × (max drawdown ÷ |average loss|):
 *                      no drawdown = 100, 10 average losses deep or more = 0. Sortino ignores the
 *                      order of days; this catches losses that pile up in a row.
 * - Loss limit (10%):  is the daily loss limit respected? Share of days with a loss limit that
 *                      lost no more than it (in dollars, net, whatever the unit).
 *
 * Process, Sortino and Loss limit need MIN_SAMPLE rated trades / trading days / days with a
 * limit. With fewer, the part is "not counted" and the other parts share its weight.
 * Below MIN_SCORE_TRADES closed trades there is no score at all: a handful of trades says little.
 */
import { dailyResults } from './dayStats';
import { dailyPnl, equityCurve, maxDrawdown, riskRatios } from './performance';
import { processSummary } from './process';
import { computeStats, payoffRatio } from './stats';
import type { TradeRow, Unit } from './tradeRows';

export const MIN_SCORE_TRADES = 10;
/** Rated trades, trading days or days with a loss limit needed for a part that depends on them. */
export const MIN_SAMPLE = 5;
/** Points taken off the drawdown part per average loss of drawdown. */
export const DRAWDOWN_POINTS_PER_LOSS = 10;

/** [value, score] points, straight lines between them; past the ends the score stays the same. */
type Scale = [number, number][];
export const WIN_RATE_SCALE: Scale = [
  [0, 0],
  [0.6, 100],
];
export const PAYOFF_SCALE: Scale = [
  [0, 0],
  [1, 40],
  [1.5, 60],
  [2, 80],
  [3, 100],
];
export const SORTINO_SCALE: Scale = [
  [0, 0],
  [1, 40],
  [2, 70],
  [3, 90],
  [4, 100],
];

export type ScorePartId = 'winRate' | 'payoff' | 'process' | 'sortino' | 'drawdown' | 'lossLimit';

/** Each part's share of the overall score (adds up to 1). */
export const SCORE_WEIGHTS: Record<ScorePartId, number> = {
  winRate: 0.15,
  payoff: 0.15,
  process: 0.25,
  sortino: 0.2,
  drawdown: 0.15,
  lossLimit: 0.1,
};

export interface ScorePart {
  id: ScorePartId;
  /** 0–100, whole number (0 when not counted). */
  score: number;
  /** The measured value the score comes from (a ratio or a share 0..1); null = nothing to measure. */
  raw: number | null;
  /** Its share of the overall score, after leaving out parts that don't count. 0 = not counted. */
  weight: number;
  /** The sample behind it: rated trades (process), trading days (sortino), days with a limit (lossLimit). */
  count?: number;
}

export interface TraderScore {
  /** Weighted average of the counted parts, 0–100, whole number. null below MIN_SCORE_TRADES. */
  overall: number | null;
  parts: ScorePart[];
  trades: number;
  days: number;
  maxDrawdown: number;
}

const clamp = (x: number) => Math.round(Math.min(100, Math.max(0, x)));

/** Score `x` on a scale of points (see Scale). Infinity = the top score, null = 0. */
export function onScale(x: number | null, scale: Scale): number {
  if (x === null) return 0;
  const [first] = scale;
  const last = scale[scale.length - 1];
  if (x <= first[0]) return first[1];
  if (x >= last[0]) return last[1];
  const i = scale.findIndex(([v]) => v >= x);
  const [x0, s0] = scale[i - 1];
  const [x1, s1] = scale[i];
  return clamp(s0 + ((x - x0) / (x1 - x0)) * (s1 - s0));
}

/**
 * `lossLimits`: each day's loss limit in dollars (a positive amount), for the days that have one.
 */
export function traderScore(rows: TradeRow[], unit: Unit, lossLimits: Map<string, number> = new Map()): TraderScore {
  const s = computeStats(rows, unit);
  const dd = maxDrawdown(equityCurve(rows, unit))?.amount ?? 0;
  const avgLoss = s.avgLoss === null ? null : Math.abs(s.avgLoss);
  const days = dailyPnl(rows, unit);

  // Payoff is null without wins (scores 0) and Infinity without losses (scores 100).
  const payoff = payoffRatio(s);
  const proc = processSummary(rows, unit);
  // Sortino is null without losing days: full marks if the days made money.
  const ratios = riskRatios(
    days.map((d) => d.pnl),
    dd,
  );
  const sortino = ratios.sortino ?? (days.some((d) => d.pnl > 0) ? Infinity : null);
  const ddInLosses = dd === 0 ? 0 : avgLoss ? dd / avgLoss : null;
  // Loss limits are in dollars, so they are checked against net dollars whatever the unit.
  const limited = dailyResults(rows, 'dollars').filter((d) => lossLimits.has(d.date));
  const kept = limited.filter((d) => d.net >= -lossLimits.get(d.date)!).length;

  const measured: (Omit<ScorePart, 'weight'> & { counts: boolean })[] = [
    { id: 'winRate', raw: s.winRate, score: onScale(s.winRate, WIN_RATE_SCALE), counts: true },
    { id: 'payoff', raw: payoff, score: onScale(payoff, PAYOFF_SCALE), counts: true },
    { id: 'process', raw: proc.rate, count: proc.rated, score: clamp((proc.rate ?? 0) * 100), counts: proc.rated >= MIN_SAMPLE },
    { id: 'sortino', raw: sortino, count: days.length, score: onScale(sortino, SORTINO_SCALE), counts: days.length >= MIN_SAMPLE },
    { id: 'drawdown', raw: ddInLosses, score: ddInLosses === null ? 0 : clamp(100 - DRAWDOWN_POINTS_PER_LOSS * ddInLosses), counts: true },
    { id: 'lossLimit', raw: limited.length ? kept / limited.length : null, count: limited.length, score: limited.length ? clamp((kept / limited.length) * 100) : 0, counts: limited.length >= MIN_SAMPLE },
  ];
  // Parts that don't count share their weight among the others, in proportion.
  const total = measured.reduce((sum, p) => sum + (p.counts ? SCORE_WEIGHTS[p.id] : 0), 0);
  const parts: ScorePart[] = measured.map(({ counts, ...p }) => ({ ...p, score: counts ? p.score : 0, weight: counts ? SCORE_WEIGHTS[p.id] / total : 0 }));

  return {
    overall: s.trades >= MIN_SCORE_TRADES ? Math.round(parts.reduce((sum, p) => sum + p.score * p.weight, 0)) : null,
    parts,
    trades: s.trades,
    days: days.length,
    maxDrawdown: dd,
  };
}

/** Each day's loss limit (dollars), for the days that have one: the input traderScore needs. */
export function lossLimitsByDate(days: Iterable<{ date: string; lossLimit?: number | null; deleted?: boolean }>): Map<string, number> {
  const out = new Map<string, number>();
  for (const d of days) if (!d.deleted && d.lossLimit && d.lossLimit > 0) out.set(d.date, d.lossLimit);
  return out;
}
