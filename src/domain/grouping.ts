/**
 * Fill → trade grouping. Pure functions only: no React, no database.
 *
 * Rules:
 * - Trades are tracked separately per account + contract symbol.
 * - A trade starts when the position leaves flat and ends when it returns to flat.
 * - Adding to the position (scale in) or partially exiting (scale out) stays in the same trade.
 * - A fill that crosses through flat (long 2 → sell 5 → short 3) is a reversal: part of the
 *   fill closes the first trade and the rest opens a new one.
 * - If the data ends while a position is open, that trade has status "open". When more fills
 *   are imported later, regrouping all fills completes it under the same `key`.
 */
import type { Direction, Fill, FillAllocation, Trade } from './types';

/** The fill fields grouping needs (a full Fill record also fits). */
export type GroupingFill = Pick<
  Fill,
  'id' | 'externalId' | 'account' | 'symbol' | 'root' | 'side' | 'qty' | 'price' | 'time' | 'commission'
>;

/** A trade as computed from fills, before database fields (id, timestamps, tradingDate) are added. */
export type ComputedTrade = Omit<Trade, 'id' | 'createdAt' | 'updatedAt' | 'deleted' | 'tradingDate'>;

export interface GroupingOptions {
  /** Dollars per point for a product root, e.g. "NQ" -> 20. */
  pointValueOf: (root: string) => number;
  /** Used for fills whose commission is null: dollars per contract, per side. */
  defaultFeePerContract: number;
}

/** Key that identifies a trade across re-imports. */
export function tradeKey(account: string, symbol: string, openingFillExternalId: string): string {
  return `${account}|${symbol}|${openingFillExternalId}`;
}

/**
 * Order fills chronologically. Several fills can share the same millisecond, so ties are
 * broken by the broker's fill ID (numeric strings: shorter = smaller, then compare digits).
 */
export function compareFills(a: GroupingFill, b: GroupingFill): number {
  if (a.time !== b.time) return a.time < b.time ? -1 : 1; // ISO strings sort chronologically
  if (a.externalId.length !== b.externalId.length) return a.externalId.length - b.externalId.length;
  return a.externalId < b.externalId ? -1 : a.externalId > b.externalId ? 1 : 0;
}

/** Group all fills (any accounts/contracts, any order) into trades, sorted by entry time. */
export function groupFills(fills: GroupingFill[], options: GroupingOptions): ComputedTrade[] {
  // 1. Split fills by account + symbol.
  const buckets = new Map<string, GroupingFill[]>();
  for (const fill of fills) {
    const bucketKey = `${fill.account}|${fill.symbol}`;
    const list = buckets.get(bucketKey) ?? [];
    list.push(fill);
    buckets.set(bucketKey, list);
  }

  // 2. Walk each bucket in time order.
  const trades: ComputedTrade[] = [];
  for (const bucket of buckets.values()) {
    trades.push(...groupOneContract([...bucket].sort(compareFills), options));
  }

  return trades.sort((a, b) => (a.entryTime < b.entryTime ? -1 : a.entryTime > b.entryTime ? 1 : 0));
}

/** Work-in-progress trade while walking through fills. */
interface OpenTrade {
  openingFill: GroupingFill;
  direction: Direction;
  allocations: FillAllocation[];
  maxPosition: number;
}

/** Group the fills of one account + symbol. `fills` must already be sorted. */
function groupOneContract(fills: GroupingFill[], options: GroupingOptions): ComputedTrade[] {
  const fillsById = new Map(fills.map((f) => [f.id, f]));
  const result: ComputedTrade[] = [];
  let position = 0; // signed: + long, - short
  let current: OpenTrade | null = null;

  for (const fill of fills) {
    const signedQty = fill.side === 'buy' ? fill.qty : -fill.qty;
    let remaining = fill.qty;

    // Part 1: if this fill reduces an existing position, it's (at least partly) an exit.
    if (current && position !== 0 && Math.sign(signedQty) !== Math.sign(position)) {
      const exitQty = Math.min(remaining, Math.abs(position));
      current.allocations.push({ fillId: fill.id, qty: exitQty, role: 'exit' });
      position += Math.sign(signedQty) * exitQty;
      remaining -= exitQty;

      if (position === 0) {
        result.push(finishTrade(current, 'closed', fillsById, options));
        current = null;
      }
    }

    // Part 2: whatever is left opens a new trade or adds to the current one.
    if (remaining > 0) {
      if (!current) {
        current = {
          openingFill: fill,
          direction: signedQty > 0 ? 'long' : 'short',
          allocations: [],
          maxPosition: 0,
        };
      }
      current.allocations.push({ fillId: fill.id, qty: remaining, role: 'entry' });
      position += Math.sign(signedQty) * remaining;
      current.maxPosition = Math.max(current.maxPosition, Math.abs(position));
    }
  }

  // Data ended with a position still on: an open trade.
  if (current) result.push(finishTrade(current, 'open', fillsById, options));
  return result;
}

/** Compute all the numbers for a trade from its fill allocations. */
function finishTrade(
  t: OpenTrade,
  status: 'open' | 'closed',
  fillsById: Map<string, GroupingFill>,
  options: GroupingOptions,
): ComputedTrade {
  const fill = (id: string) => fillsById.get(id)!;
  const entries = t.allocations.filter((a) => a.role === 'entry');
  const exits = t.allocations.filter((a) => a.role === 'exit');

  const entryQty = sum(entries.map((a) => a.qty));
  const exitQty = sum(exits.map((a) => a.qty));
  // Volume-weighted average prices.
  const avgEntry = sum(entries.map((a) => a.qty * fill(a.fillId).price)) / entryQty;
  const avgExit = exitQty > 0 ? sum(exits.map((a) => a.qty * fill(a.fillId).price)) / exitQty : null;

  // Fees: a fill's commission is shared pro rata when the fill is split by a reversal.
  let fees = 0;
  let feesEstimated = false;
  for (const a of t.allocations) {
    const f = fill(a.fillId);
    if (f.commission === null) {
      feesEstimated = true;
      fees += options.defaultFeePerContract * a.qty;
    } else {
      fees += (f.commission * a.qty) / f.qty;
    }
  }

  const times = t.allocations.map((a) => fill(a.fillId).time).sort();
  const entryTime = times[0];
  const lastTime = times[times.length - 1];
  const dirSign = t.direction === 'long' ? 1 : -1;
  const pointValue = options.pointValueOf(t.openingFill.root);

  let pnlPoints: number | null = null;
  let pnlGross: number | null = null;
  let pnlNet: number | null = null;
  if (status === 'closed' && avgExit !== null) {
    pnlPoints = round((avgExit - avgEntry) * dirSign, 6);
    // Use the exact sum per exit (not the rounded average) so dollars match the broker.
    pnlGross = round(
      sum(exits.map((a) => (fill(a.fillId).price - avgEntry) * dirSign * a.qty)) * pointValue,
      2,
    );
    pnlNet = round(pnlGross - fees, 2);
  }

  return {
    key: tradeKey(t.openingFill.account, t.openingFill.symbol, t.openingFill.externalId),
    account: t.openingFill.account,
    symbol: t.openingFill.symbol,
    root: t.openingFill.root,
    direction: t.direction,
    status,
    entryTime,
    exitTime: status === 'closed' ? lastTime : null,
    avgEntry: round(avgEntry, 6),
    avgExit: avgExit === null ? null : round(avgExit, 6),
    totalQty: entryQty,
    maxPosition: t.maxPosition,
    fillCount: new Set(t.allocations.map((a) => a.fillId)).size,
    durationSec:
      status === 'closed' ? (Date.parse(lastTime) - Date.parse(entryTime)) / 1000 : null,
    pnlPoints,
    pnlGross,
    fees: round(fees, 2),
    pnlNet,
    feesEstimated,
    allocations: t.allocations,
  };
}

function sum(values: number[]): number {
  return values.reduce((acc, v) => acc + v, 0);
}

/** Round to `decimals` places, avoiding floating-point noise like 0.30000000000000004. */
export function round(value: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * f) / f;
}
