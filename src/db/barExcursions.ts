/**
 * MAE/MFE from a TradingView bar file of any bar size. The bars are used once and NOT stored:
 * import your fills first, then the bars for those days.
 *
 * Smaller bars are more exact, so values from smaller bars are never replaced by values from
 * bigger ones (10-second values stay when a 1-minute file covers the same trade).
 *
 * Bars for a product also apply to products on the same underlying (NQ bars → NQ, MNQ, NNQ
 * trades; see PRODUCT_FAMILIES in domain/contracts.ts).
 */
import { barRootsFor } from '../domain/contracts';
import { barSeries, checkFillPrices, excursionFromBars, type Excursion } from '../domain/excursion';
import { nowIso } from '../domain/ids';
import type { Fill, Trade, TradeJournal } from '../domain/types';
import type { ParsedBar } from '../import/parseTradingView';
import { updateJournal } from './journal';
import type { JournalDB } from './schema';

/** Bar size of a bar-computed value; older values were all from 1-minute bars. */
export const barSecondsOf = (j: TradeJournal | undefined) => (j?.excursionSource === 'bars' ? (j.excursionBarSeconds ?? 60) : null);

export interface BarPlan {
  barsRead: number;
  barSeconds: number;
  from: string | null;
  to: string | null;
  /** Closed trades of matching products fully covered by the bars, with their new values. */
  covered: { trade: Trade; excursion: Excursion; journal: TradeJournal | undefined }[];
  /** Matching closed trades that overlap the bars' time range but aren't fully inside them (or cross a long gap). */
  notCovered: number;
  /**
   * Covered trades whose fill prices are outside the bars' ranges: the bars are for another
   * contract month or product, so these trades are skipped.
   */
  priceMismatch: number;
  /** Typical (median) "bars − fills" offset in points among mismatched trades. */
  typicalOffset: number | null;
}

export interface BarApplyResult {
  computed: number;
  skippedManual: number;
  /** Trades kept as they were because their values came from smaller bars. */
  keptFiner: number;
  notCovered: number;
}

/** Work out which trades these bars cover and their MAE/MFE. Changes nothing. */
export async function planBarExcursions(db: JournalDB, root: string, bars: ParsedBar[], barSeconds: number): Promise<BarPlan> {
  const series = barSeries(bars, barSeconds * 1000);
  const { starts, ends } = series;
  const sorted = series.bars;
  const plan: BarPlan = {
    barsRead: bars.length,
    barSeconds,
    from: sorted[0]?.time ?? null,
    to: sorted[sorted.length - 1]?.time ?? null,
    covered: [],
    notCovered: 0,
    priceMismatch: 0,
    typicalOffset: null,
  };
  if (!sorted.length) return plan;

  const first = starts[0];
  const lastEnd = ends[ends.length - 1];
  const trades = (await db.trades.toArray()).filter(
    (t) => !t.deleted && t.status === 'closed' && t.exitTime && barRootsFor(t.root).includes(root),
  );
  const journals = await db.tradeJournals.bulkGet(trades.map((t) => t.id));
  const fillsById = new Map(
    (await db.fills.bulkGet([...new Set(trades.flatMap((t) => t.allocations.map((a) => a.fillId)))]))
      .filter((f): f is Fill => !!f)
      .map((f) => [f.id, f]),
  );
  const tickSizes = new Map((await db.contractSpecs.toArray()).map((s) => [s.root, s.tickSize]));
  const offsets: number[] = [];

  trades.forEach((trade, i) => {
    const entry = Date.parse(trade.entryTime);
    const exit = Date.parse(trade.exitTime!);
    if (exit < first || entry >= lastEnd) return; // entirely outside these bars: not our business
    const excursion = excursionFromBars({ ...trade, exitTime: trade.exitTime! }, series);
    if (!excursion) {
      plan.notCovered++;
      return;
    }
    // Do the fills actually fall inside these bars? Allow 2 ticks for NQ-vs-MNQ differences.
    const fills = trade.allocations.map((a) => fillsById.get(a.fillId)).filter((f): f is Fill => !!f);
    const check = checkFillPrices(fills, series, 2 * (tickSizes.get(trade.root) ?? 0.25));
    if (check.mismatch) {
      plan.priceMismatch++;
      offsets.push(check.offset!);
      return;
    }
    plan.covered.push({ trade, excursion, journal: journals[i] });
  });

  if (offsets.length) {
    offsets.sort((a, b) => a - b);
    plan.typicalOffset = offsets[Math.floor(offsets.length / 2)];
  }
  return plan;
}

/** Save MAE/MFE for the covered trades. Manual values are kept unless `overwriteManual`. */
export async function applyBarPlan(db: JournalDB, plan: BarPlan, options: { overwriteManual: boolean }): Promise<BarApplyResult> {
  const result: BarApplyResult = { computed: 0, skippedManual: 0, keptFiner: 0, notCovered: plan.notCovered };
  for (const { trade, excursion, journal } of plan.covered) {
    if (journal?.excursionSource === 'manual' && !options.overwriteManual) {
      result.skippedManual++;
      continue;
    }
    const existing = barSecondsOf(journal);
    if (existing !== null && existing < plan.barSeconds) {
      result.keptFiner++;
      continue;
    }
    result.computed++;
    await updateJournal(db, trade.id, {
      maePoints: excursion.maePoints,
      mfePoints: excursion.mfePoints,
      excursionSource: 'bars',
      excursionBarSeconds: plan.barSeconds,
    });
  }
  return result;
}

/**
 * Remove every MAE/MFE value that was computed from bars (manual values are kept).
 * Useful after importing bars for the wrong contract. Returns how many trades were cleared.
 */
export async function clearBarExcursions(db: JournalDB): Promise<number> {
  return db.transaction('rw', db.tradeJournals, async () => {
    const journals = (await db.tradeJournals.toArray()).filter((j) => !j.deleted && j.excursionSource === 'bars');
    const now = nowIso();
    await db.tradeJournals.bulkPut(journals.map((j) => ({ ...j, maePoints: null, mfePoints: null, excursionSource: null, excursionBarSeconds: null, updatedAt: now })));
    return journals.length;
  });
}
