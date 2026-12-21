/**
 * Column mapping for an Interactive Brokers Flex Query "Trades" report, exported as CSV.
 *
 * If IBKR renames a column, fix it HERE: nothing else refers to raw column names.
 * Left side: our field. Right side: the exact header text in the CSV.
 */
export const IBKR_TRADES_COLUMNS = {
  account: 'ClientAccountID', // e.g. "U1234567" (paper accounts start with "DU")
  assetClass: 'AssetClass', // FUT, STK, OPT, FOP, CASH… (only FUT is imported)
  symbol: 'Symbol', // e.g. "MESM6"
  underlying: 'UnderlyingSymbol', // e.g. "MES": the product root
  multiplier: 'Multiplier', // dollars per point per contract, e.g. 5 for MES
  tradeId: 'TradeID', // unique per execution; used to skip duplicates
  orderId: 'OrderID',
  dateTime: 'Date/Time', // e.g. "20260501;112557", US Eastern by default
  side: 'Buy/Sell', // "BUY" / "SELL"
  qty: 'Quantity', // signed: negative for sells
  price: 'Price',
  commission: 'Commission', // negative = paid; includes exchange and regulatory fees
  levelOfDetail: 'LevelOfDetail', // "EXECUTION" rows are fills; other levels are summaries
  transactionType: 'TransactionType', // "ExchTrade" (a fill on an exchange) or "BookTrade" (booked by IBKR: expiry, adjustment…)
} as const;

/** Columns that must exist for a file to be treated as a Flex Trades report. */
export const REQUIRED_IBKR_COLUMNS = [
  IBKR_TRADES_COLUMNS.assetClass,
  IBKR_TRADES_COLUMNS.symbol,
  IBKR_TRADES_COLUMNS.tradeId,
  IBKR_TRADES_COLUMNS.dateTime,
  IBKR_TRADES_COLUMNS.side,
  IBKR_TRADES_COLUMNS.qty,
  IBKR_TRADES_COLUMNS.price,
] as const;

/** The timezone of the Date/Time column (IBKR's default for Flex reports). */
export const IBKR_TIME_ZONE = 'America/New_York';
