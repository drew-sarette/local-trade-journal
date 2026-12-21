/**
 * Parse an Interactive Brokers Flex Query "Trades" CSV into plain fill objects. No database
 * access here. Only futures (AssetClass FUT) are imported: the journal is built around
 * futures contracts. Stock, option and other rows are counted and skipped.
 *
 * Timestamps: Date/Time has no timezone; Flex reports use US Eastern by default (stock
 * fills at 09:30:00 and option expirations at 16:20:00 confirm it). It is read in
 * IBKR_TIME_ZONE and stored as UTC.
 *
 * Book trades (TransactionType "BookTrade") are booked by IBKR rather than filled on an
 * exchange. One at price 0 is an account adjustment (e.g. a paper-account reset removing a
 * position), not an exit: importing it would invent a huge loss, so it is skipped with a
 * warning. Book trades at a real price (e.g. a futures contract cash-settling at expiry) count.
 *
 * A Flex CSV can start with header/trailer records ("BOF", "BOA"…) when that option is on, so
 * the parser looks for the line that holds the column names instead of assuming line 1.
 */
import Papa from 'papaparse';
import { symbolToRoot } from '../domain/contracts';
import { formatOffset, zonedToUtc } from '../domain/time';
import { IBKR_TIME_ZONE, IBKR_TRADES_COLUMNS as COL, REQUIRED_IBKR_COLUMNS } from './ibkrColumns';
import type { ParseResult } from './parseTradovate';

export interface IbkrParseResult extends ParseResult {
  /** Dollars per point per contract, per product root, from the Multiplier column. */
  pointValues: Record<string, number>;
  /** Rows skipped because they are not futures, by asset class, e.g. { STK: 13, OPT: 14 }. */
  skippedAssetClasses: Record<string, number>;
}

/** True if the text looks like an IBKR Flex Trades CSV (its column names appear on some line). */
export function isIbkrTradesCsv(csvText: string): boolean {
  return findHeaderLine(csvText) !== null;
}

/** Index of the line with the Flex Trades column names, or null. */
function findHeaderLine(csvText: string): number | null {
  const lines = csvText.replace(/^\uFEFF/, '').split(/\r?\n/, 50);
  const i = lines.findIndex((l) => REQUIRED_IBKR_COLUMNS.every((c) => l.includes(c)) && l.includes(COL.account));
  return i < 0 ? null : i;
}

export function parseIbkrTrades(csvText: string): IbkrParseResult {
  const result: IbkrParseResult = { fills: [], tickSizes: {}, detectedOffsets: [], warnings: [], error: null, pointValues: {}, skippedAssetClasses: {} };

  const headerLine = findHeaderLine(csvText);
  if (headerLine === null) {
    result.error = /^"?(Statement|Account Information)"?,/m.test(csvText)
      ? 'This looks like an IBKR Activity Statement. Please export a Flex Query "Trades" report (CSV) instead.'
      : `Not an IBKR Flex Trades export (needs the columns ${REQUIRED_IBKR_COLUMNS.join(', ')}).`;
    return result;
  }
  const lines = csvText.replace(/^\uFEFF/, '').split(/\r?\n/);
  const parsed = Papa.parse<Record<string, string>>(lines.slice(headerLine).join('\n'), {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim(),
    transform: (v) => v.trim(),
  });

  const offsets = new Set<number>();
  parsed.data.forEach((row, index) => {
    const line = headerLine + index + 2;
    const problem = (msg: string) => result.warnings.push(`Line ${line}: ${msg} — row skipped.`);

    // Trailer records ("EOS", "EOF"…) and repeated header lines are not trades.
    if (!row[COL.tradeId] || row[COL.tradeId] === COL.tradeId) return;
    // Summary rows (orders, closed lots) repeat the executions: only executions are fills.
    const detail = row[COL.levelOfDetail];
    if (detail && detail.toUpperCase() !== 'EXECUTION') return;

    const assetClass = (row[COL.assetClass] ?? '').toUpperCase();
    if (assetClass !== 'FUT') {
      result.skippedAssetClasses[assetClass || '?'] = (result.skippedAssetClasses[assetClass || '?'] ?? 0) + 1;
      return;
    }

    const sideText = (row[COL.side] ?? '').toUpperCase();
    const side = sideText.startsWith('BUY') ? 'buy' : sideText.startsWith('SELL') ? 'sell' : null;
    if (!side) return problem(`unknown side "${row[COL.side]}"`);

    const qty = Math.abs(Number(row[COL.qty]));
    const price = Number(row[COL.price]);
    if (!(qty > 0) || !Number.isFinite(price)) return problem('invalid quantity or price');

    if ((row[COL.transactionType] ?? '').toLowerCase() === 'booktrade' && price === 0) {
      result.warnings.push(
        `Line ${line}: IBKR booked ${row[COL.side]?.toLowerCase()} ${qty} ${row[COL.symbol]} at price 0 on ${row[COL.dateTime]} (an account adjustment, not a market fill) — skipped. If that closed a position, its trade will show as open: delete it on the trade's page if it no longer applies.`,
      );
      return;
    }

    const local = parseFlexDateTime(row[COL.dateTime]);
    if (!local) return problem(`invalid date/time "${row[COL.dateTime]}"`);
    const time = zonedToUtc(local, IBKR_TIME_ZONE);
    offsets.add(Math.round((Date.parse(local + 'Z') - Date.parse(time)) / 60000));

    const symbol = row[COL.symbol].toUpperCase();
    const root = (row[COL.underlying] || symbolToRoot(symbol)).toUpperCase();
    const multiplier = Number(row[COL.multiplier]);
    if (multiplier > 0) result.pointValues[root] = multiplier;
    // IBKR reports commission as a negative amount (money paid).
    const commissionText = row[COL.commission] ?? '';
    const commission = commissionText === '' ? null : Math.abs(Number(commissionText));

    result.fills.push({
      source: 'ibkr',
      externalId: row[COL.tradeId],
      orderId: row[COL.orderId] ?? '',
      account: row[COL.account] ?? '',
      symbol,
      root,
      side,
      qty,
      price,
      time,
      commission: commission !== null && Number.isFinite(commission) ? Math.round(commission * 1e6) / 1e6 : null,
    });
  });

  result.detectedOffsets = [...offsets].sort((a, b) => a - b).map((m) => `${formatOffset(m)} (US Eastern)`);
  for (const e of parsed.errors) result.warnings.push(`CSV problem on line ${headerLine + (e.row ?? 0) + 2}: ${e.message}`);
  return result;
}

/**
 * Flex Date/Time → "YYYY-MM-DDTHH:mm:ss" (wall clock, no zone), or null. Accepts the default
 * "20260501;112557" and the other layouts a Flex Query can be set to, such as
 * "2026-05-01;11:25:57", "2026-05-01, 11:25:57" or "05/01/2026 11:25:57".
 */
export function parseFlexDateTime(text: string | undefined): string | null {
  const t = text?.trim() ?? '';
  let m = t.match(/^(\d{4})-?(\d{2})-?(\d{2})[;,T ]+\s*(\d{2}):?(\d{2}):?(\d{2})$/);
  if (m) {
    const [, y, mo, d, h, mi, s] = m;
    return `${y}-${mo}-${d}T${h}:${mi}:${s}`;
  }
  m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})[;, ]+\s*(\d{1,2}):(\d{2}):(\d{2})$/);
  if (m) {
    const [, mo, d, y, h, mi, s] = m;
    return `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}T${h.padStart(2, '0')}:${mi}:${s}`;
  }
  return null;
}
