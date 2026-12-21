/**
 * Parse a TradingView Paper Trading "trade history" CSV (Trading Panel → History → Export)
 * into plain fill objects. No database access here. Only futures are imported, like IBKR:
 * stock, crypto and forex rows are counted and skipped.
 *
 * The file has one row per entry and one per exit, numbered by trade:
 * - Scale-ins are already merged: an entry or exit row has the average price of its fills.
 * - "Commission USD" is the whole trade's, repeated on both rows: half goes to each fill.
 * - A reversal is one order that exits a trade and enters the next, so an Order ID can appear
 *   twice; the fill id is Order ID + trade number + entry/exit, unique and stable across exports.
 * - "Date and time" has no seconds and no timezone. TradingView writes it in the timezone of
 *   your chart settings; it is read in `timeZone` (the app's display timezone). Fills in the
 *   same minute get 1 ms apart, in trade order, entries before exits, so trades group correctly.
 * - Symbols carry the exchange ("CME_MINI:MNQ1!"). Continuous contracts ("MNQ1!") keep that
 *   name as their symbol; "NQZ2026" is a dated contract. Both map to their root ("MNQ", "NQ").
 * - There is no account column: fills get TRADINGVIEW_ACCOUNT unless the import sets one.
 */
import Papa from 'papaparse';
import { symbolToRoot } from '../domain/contracts';
import { formatOffset, zonedToUtc } from '../domain/time';
import type { ParsedFill, ParseResult } from './parseTradovate';

/** Column mapping for the trade history export. Fix names HERE if TradingView changes them. */
export const TRADINGVIEW_TRADES_COLUMNS = {
  symbol: 'Symbol', // "CME_MINI:MNQ1!", "COMEX:GCG2027", "NASDAQ:AAPL"
  tradeNumber: 'Trade number',
  type: 'Type', // "Entry long", "Exit long", "Entry short", "Exit short"
  dateTime: 'Date and time', // "Mar 16, 2026, 14:08"
  orderId: 'Order ID',
  price: 'Price',
  qty: 'Size (qty)',
  value: 'Size (value)', // price × qty × point value: gives the point value of a new product
  commission: 'Commission USD', // for the whole trade, on both rows
} as const;
const COL = TRADINGVIEW_TRADES_COLUMNS;

const REQUIRED = [COL.symbol, COL.tradeNumber, COL.type, COL.dateTime, COL.orderId, COL.price, COL.qty] as const;

/** The account of TradingView fills when the import doesn't set one (the file has no account). */
export const TRADINGVIEW_ACCOUNT = 'TradingView Paper';

/** Exchange prefixes of futures on TradingView. */
const FUTURES_EXCHANGES = new Set(['CME', 'CME_MINI', 'CBOT', 'CBOT_MINI', 'NYMEX', 'NYMEX_MINI', 'COMEX', 'COMEX_MINI', 'ICEUS', 'ICEEUR', 'EUREX', 'CFE']);
const STOCK_EXCHANGES = new Set(['NASDAQ', 'NYSE', 'AMEX', 'ARCA', 'BATS', 'OTC']);
const CRYPTO_EXCHANGES = new Set(['COINBASE', 'BITSTAMP', 'BINANCE', 'KRAKEN', 'BYBIT', 'OKX', 'BITFINEX', 'GEMINI', 'CRYPTO']);

export interface TradingViewParseResult extends ParseResult {
  /** Dollars per point per contract, per product root, from Size (value) ÷ (price × qty). */
  pointValues: Record<string, number>;
  /** Rows skipped because they are not futures, by kind, e.g. { stock: 10, crypto: 38 }. */
  skipped: Record<string, number>;
}

/** True if the text looks like a TradingView trade history export. */
export function isTradingViewTradesCsv(csvText: string): boolean {
  const first = csvText.replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0] ?? '';
  return REQUIRED.every((c) => first.includes(c));
}

/** "CME_MINI:MNQ1!" → { exchange: "CME_MINI", symbol: "MNQ1!", root: "MNQ" }. */
export function splitTradingViewSymbol(text: string): { exchange: string; symbol: string; root: string } {
  const [exchange, symbol] = text.includes(':') ? text.split(':', 2) : ['', text];
  const s = symbol.trim().toUpperCase();
  return { exchange: exchange.trim().toUpperCase(), symbol: s, root: symbolToRoot(s.replace(/\d+!$/, '')) };
}

const MONTHS: Record<string, string> = { Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12' };

/** "Mar 16, 2026, 14:08" → "2026-03-16T14:08:00" (wall clock, no zone); also "2026-03-16 14:08(:ss)". Null if invalid. */
export function parseTradingViewDateTime(text: string | undefined): string | null {
  const t = text?.trim() ?? '';
  let m = t.match(/^([A-Z][a-z]{2}) (\d{1,2}), (\d{4}),? (\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (m && MONTHS[m[1]]) {
    const [, mon, d, y, h, mi, s] = m;
    return `${y}-${MONTHS[mon]}-${d.padStart(2, '0')}T${h.padStart(2, '0')}:${mi}:${s ?? '00'}`;
  }
  m = t.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (m) {
    const [, y, mo, d, h, mi, s] = m;
    return `${y}-${mo}-${d}T${h}:${mi}:${s ?? '00'}`;
  }
  return null;
}

export function parseTradingViewTrades(csvText: string, timeZone: string): TradingViewParseResult {
  const result: TradingViewParseResult = { fills: [], tickSizes: {}, detectedOffsets: [], warnings: [], error: null, pointValues: {}, skipped: {} };
  const parsed = Papa.parse<Record<string, string>>(csvText.replace(/^\uFEFF/, ''), {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim(),
    transform: (v) => v.trim(),
  });
  const headers = parsed.meta.fields ?? [];
  const missing = REQUIRED.filter((c) => !headers.includes(c));
  if (missing.length) {
    result.error = `Not a TradingView trade history export (missing columns: ${missing.join(', ')}).`;
    return result;
  }

  // Read every usable futures row, then put them in trading order (the file is newest first).
  const read: { fill: ParsedFill; local: string; trade: number; exit: boolean }[] = [];
  parsed.data.forEach((row, index) => {
    const line = index + 2;
    const problem = (msg: string) => result.warnings.push(`Line ${line}: ${msg} — row skipped.`);

    const { exchange, symbol, root } = splitTradingViewSymbol(row[COL.symbol] ?? '');
    const continuous = /\d+!$/.test(symbol);
    if (!FUTURES_EXCHANGES.has(exchange) && !continuous) {
      const kind = STOCK_EXCHANGES.has(exchange) ? 'stock' : CRYPTO_EXCHANGES.has(exchange) ? 'crypto' : exchange === 'FX' || exchange === 'OANDA' ? 'forex' : 'other';
      result.skipped[kind] = (result.skipped[kind] ?? 0) + 1;
      return;
    }

    const type = (row[COL.type] ?? '').toLowerCase();
    const m = type.match(/^(entry|exit) (long|short)$/);
    if (!m) return problem(`unknown type "${row[COL.type]}"`);
    const exit = m[1] === 'exit';
    const long = m[2] === 'long';
    // Entering long or exiting short buys; entering short or exiting long sells.
    const side = exit !== long ? 'buy' : 'sell';

    const qty = Number(row[COL.qty]);
    const price = Number(row[COL.price]);
    if (!(qty > 0) || !Number.isFinite(price) || price <= 0) return problem('invalid quantity or price');
    const local = parseTradingViewDateTime(row[COL.dateTime]);
    if (!local) return problem(`invalid date and time "${row[COL.dateTime]}"`);
    const orderId = row[COL.orderId];
    if (!orderId) return problem('no Order ID');

    const value = Number(row[COL.value]);
    if (value > 0) result.pointValues[root] = Math.round((value / (price * qty)) * 1e4) / 1e4;
    const commission = Number(row[COL.commission]);

    const trade = Number(row[COL.tradeNumber]) || 0;
    read.push({
      local,
      trade,
      exit,
      fill: {
        source: 'tradingview',
        // One order can end one trade and start the next (a reversal), or close several trades.
        externalId: `${orderId}:${trade}:${exit ? 'exit' : 'entry'}`,
        orderId,
        account: TRADINGVIEW_ACCOUNT,
        symbol,
        root,
        side,
        qty,
        price,
        time: '', // set below
        // The trade's commission is on both rows: half belongs to each.
        commission: Number.isFinite(commission) ? Math.round((commission / 2) * 1e6) / 1e6 : null,
      },
    });
  });

  read.sort((a, b) => (a.local < b.local ? -1 : a.local > b.local ? 1 : a.trade - b.trade || Number(a.exit) - Number(b.exit)));
  const offsets = new Set<number>();
  let lastLocal = '';
  let sameMinute = 0;
  for (const r of read) {
    sameMinute = r.local === lastLocal ? sameMinute + 1 : 0;
    lastLocal = r.local;
    const utc = zonedToUtc(r.local, timeZone);
    offsets.add(Math.round((Date.parse(r.local + 'Z') - Date.parse(utc)) / 60000));
    result.fills.push({ ...r.fill, time: new Date(Date.parse(utc) + sameMinute).toISOString() });
  }

  result.detectedOffsets = [...offsets].sort((a, b) => a - b).map((m) => `${formatOffset(m)} (read as ${timeZone})`);
  for (const e of parsed.errors) result.warnings.push(`CSV problem on line ${(e.row ?? 0) + 2}: ${e.message}`);
  return result;
}
