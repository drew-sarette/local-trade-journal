/**
 * Contract specifications and symbol parsing.
 *
 * Futures symbols are ROOT + MONTH CODE + YEAR, e.g. "NQZ6" = NQ, December, 2026.
 * Month codes: F G H J K M N Q U V X Z (Jan..Dec). Some feeds use 2-digit years ("NQZ26").
 */

export interface SpecDefaults {
  root: string;
  pointValue: number;
  tickSize: number;
}

/** Defaults seeded into the editable `contractSpecs` table on first run. */
export const DEFAULT_CONTRACT_SPECS: SpecDefaults[] = [
  { root: 'NQ', pointValue: 20, tickSize: 0.25 },
  { root: 'MNQ', pointValue: 2, tickSize: 0.25 },
  { root: 'NNQ', pointValue: 0.2, tickSize: 0.5 }, // nano: 1/10 of MNQ
  { root: 'ES', pointValue: 50, tickSize: 0.25 },
  { root: 'MES', pointValue: 5, tickSize: 0.25 },
  { root: 'YM', pointValue: 5, tickSize: 1 },
  { root: 'MYM', pointValue: 0.5, tickSize: 1 },
  { root: 'RTY', pointValue: 50, tickSize: 0.1 },
  { root: 'M2K', pointValue: 5, tickSize: 0.1 },
  { root: 'CL', pointValue: 1000, tickSize: 0.01 },
  { root: 'MCL', pointValue: 100, tickSize: 0.01 },
  { root: 'GC', pointValue: 100, tickSize: 0.1 },
  { root: 'MGC', pointValue: 10, tickSize: 0.1 },
];

// Lazy `+?` so "M2KZ6" gives root "M2K" (not "M2KZ" + "6").
// Years can be 1, 2 or 4 digits: NQZ6, NQZ26, NQZ2026 (TradingView uses 4).
const SYMBOL_RE = /^([A-Z0-9]+?)([FGHJKMNQUVXZ])(\d{1,2}|\d{4})$/;

/** "NQZ6" -> "NQ". Returns the input unchanged if it doesn't look like a futures symbol. */
export function symbolToRoot(symbol: string): string {
  const m = SYMBOL_RE.exec(symbol.trim().toUpperCase());
  return m ? m[1] : symbol.trim().toUpperCase();
}

/**
 * Products that track the same underlying at the same prices. Price bars of any member
 * can be used for MAE/MFE of the others (NQ bars for an MNQ trade, and so on).
 */
const PRODUCT_FAMILIES: string[][] = [
  ['NQ', 'MNQ', 'NNQ'],
  ['ES', 'MES'],
  ['YM', 'MYM'],
  ['RTY', 'M2K'],
  ['CL', 'MCL'],
  ['GC', 'MGC'],
];

/**
 * The instrument a contract root belongs to: the full-size root of its family, so NQ, MNQ and
 * NNQ are all "NQ" (and MES is "ES"). Filters and breakdowns group by instrument, because
 * points per contract mean the same in all sizes. A root outside the families is its own instrument.
 */
export function instrumentOf(root: string): string {
  return PRODUCT_FAMILIES.find((f) => f.includes(root))?.[0] ?? root;
}

/** Roots whose bars can be used for `root`, its own root first. */
export function barRootsFor(root: string): string[] {
  const family = PRODUCT_FAMILIES.find((f) => f.includes(root)) ?? [root];
  return [root, ...family.filter((r) => r !== root)];
}
