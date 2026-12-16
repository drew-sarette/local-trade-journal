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
const SYMBOL_RE = /^([A-Z0-9]+?)([FGHJKMNQUVXZ])(\d{1,2})$/;

/** "NQZ6" -> "NQ". Returns the input unchanged if it doesn't look like a futures symbol. */
export function symbolToRoot(symbol: string): string {
  const m = SYMBOL_RE.exec(symbol.trim().toUpperCase());
  return m ? m[1] : symbol.trim().toUpperCase();
}
