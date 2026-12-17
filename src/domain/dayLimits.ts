/**
 * A day's net P&L compared with its loss limit and profit target (all in dollars, net
 * of fees). Pure.
 */

/** Share of the loss limit lost before the day is flagged as close to it. */
export const NEAR_LOSS_LIMIT = 0.8;

export type LimitState = 'none' | 'ok' | 'nearLoss' | 'lossHit' | 'targetHit';

export interface LimitStatus {
  state: LimitState;
  /** Dollars left to lose before the loss limit (negative once past it); null without a limit. */
  lossLeft: number | null;
  /** Dollars still to make to reach the target (≤ 0 once reached); null without a target. */
  toTarget: number | null;
}

const cents = (x: number) => Math.round(x * 100) / 100;
const set = (x: number | null | undefined): x is number => typeof x === 'number' && x > 0;

/** `lossLimit` is a positive amount: 500 means "stop at −$500". */
export function dayLimitStatus(net: number, lossLimit: number | null | undefined, profitTarget: number | null | undefined): LimitStatus {
  const lossLeft = set(lossLimit) ? cents(lossLimit + net) : null;
  const toTarget = set(profitTarget) ? cents(profitTarget - net) : null;
  let state: LimitState = 'none';
  if (lossLeft !== null || toTarget !== null) state = 'ok';
  if (set(lossLimit) && -net >= NEAR_LOSS_LIMIT * lossLimit) state = 'nearLoss';
  if (lossLeft !== null && lossLeft <= 0) state = 'lossHit';
  else if (toTarget !== null && toTarget <= 0) state = 'targetHit';
  return { state, lossLeft, toTarget };
}
