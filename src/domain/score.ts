/**
 * The trader score ("snowflake"): six parts of trading performance, each scored 0–100, and
 * the overall score = their average. Inspired by the radar scores of other journalling apps;
 * there is no standard formula, so every part's scale is spelled out here. Pure.
 *
 * Parts (amounts in the chosen unit, closed trades only):
 * - Win rate:        wins ÷ trades, as a percentage.                  50% → 50
 * - Profit factor:   total won ÷ |total lost|, 2.5 or more = 100.      1.0 → 40, 2.0 → 80
 * - Win/loss size:   average win ÷ |average loss|, 2.5 or more = 100.  1.0 → 40
 * - Recovery:        net P&L ÷ max drawdown, 3 or more = 100; a net loss = 0.
 * - Drawdown:        100 − 10 × (max drawdown ÷ average win): no drawdown = 100, a
 *                    drawdown of 10 average wins or more = 0. Sizes the worst dip against
 *                    what a typical win brings back.
 * - Consistency:     green days ÷ trading days, as a percentage (see dayStats.ts).
 *
 * Below MIN_SCORE_TRADES closed trades there is no score: a handful of trades says little.
 */
import { dailyResults } from './dayStats';
import { equityCurve, maxDrawdown } from './performance';
import { computeStats, payoffRatio } from './stats';
import type { TradeRow, Unit } from './tradeRows';

export const MIN_SCORE_TRADES = 10;
/** Profit factor and win/loss size at which their part scores 100. */
export const RATIO_FOR_FULL_SCORE = 2.5;
/** Recovery factor at which its part scores 100. */
export const RECOVERY_FOR_FULL_SCORE = 3;
/** Points taken off the drawdown part per average win of drawdown. */
export const DRAWDOWN_POINTS_PER_WIN = 10;

export type ScorePartId = 'winRate' | 'profitFactor' | 'payoff' | 'recovery' | 'drawdown' | 'consistency';

export interface ScorePart {
  id: ScorePartId;
  /** 0–100, whole number. */
  score: number;
  /** The measured value the score comes from (a ratio, a share 0..1, or an amount). */
  raw: number | null;
}

export interface TraderScore {
  /** Average of the parts, 0–100, whole number. null below MIN_SCORE_TRADES. */
  overall: number | null;
  parts: ScorePart[];
  trades: number;
  days: number;
  maxDrawdown: number;
  avgWin: number | null;
}

const clamp = (x: number) => Math.round(Math.min(100, Math.max(0, x)));
const ratioScore = (r: number | null, full: number) => (r === null ? 0 : r === Infinity ? 100 : clamp((r / full) * 100));

export function traderScore(rows: TradeRow[], unit: Unit): TraderScore {
  const s = computeStats(rows, unit);
  const dd = maxDrawdown(equityCurve(rows, unit))?.amount ?? 0;
  const days = dailyResults(rows, unit);
  const green = days.filter((d) => d.net > 0).length;
  const payoff = payoffRatio(s);
  const recovery = dd > 0 ? s.net / dd : s.net > 0 ? Infinity : null;
  const ddInWins = s.avgWin ? dd / s.avgWin : null;

  const parts: ScorePart[] = [
    { id: 'winRate', raw: s.winRate, score: clamp((s.winRate ?? 0) * 100) },
    { id: 'profitFactor', raw: s.profitFactor, score: ratioScore(s.profitFactor, RATIO_FOR_FULL_SCORE) },
    { id: 'payoff', raw: payoff, score: ratioScore(payoff, RATIO_FOR_FULL_SCORE) },
    { id: 'recovery', raw: recovery, score: s.net <= 0 ? 0 : ratioScore(recovery, RECOVERY_FOR_FULL_SCORE) },
    // Without wins there is nothing to recover a drawdown with: 0 (unless there was no drawdown either).
    { id: 'drawdown', raw: ddInWins, score: dd === 0 ? 100 : ddInWins === null ? 0 : clamp(100 - DRAWDOWN_POINTS_PER_WIN * ddInWins) },
    { id: 'consistency', raw: days.length ? green / days.length : null, score: clamp(days.length ? (green / days.length) * 100 : 0) },
  ];
  const enough = s.trades >= MIN_SCORE_TRADES;
  return {
    overall: enough ? Math.round(parts.reduce((sum, p) => sum + p.score, 0) / parts.length) : null,
    parts,
    trades: s.trades,
    days: days.length,
    maxDrawdown: dd,
    avgWin: s.avgWin,
  };
}
