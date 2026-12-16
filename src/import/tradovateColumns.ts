/**
 * Column mapping for Tradovate's "Fills" CSV export.
 *
 * If Tradovate renames a column, fix it HERE: nothing else refers to raw column names.
 * Left side: our field. Right side: the exact header text in the CSV.
 */
export const TRADOVATE_FILLS_COLUMNS = {
  fillId: 'Fill ID', // unique per fill; used to skip duplicates
  orderId: 'Order ID',
  utcTime: '_timestamp', // e.g. "2026-12-08 15:44:07.518Z" (UTC, with milliseconds)
  localTime: 'Timestamp', // e.g. "12/08/2026 09:44:07" (user's timezone; used to detect the offset)
  side: 'B/S', // " Buy" / " Sell" (leading space is trimmed)
  qty: 'Quantity',
  price: 'Price',
  contract: 'Contract', // e.g. "NQZ6"
  product: 'Product', // e.g. "NQ"
  productDescription: 'Product Description',
  account: 'Account',
  commission: 'commission', // total for the fill (per-contract fee × quantity); may be empty
  tickSize: '_tickSize',
} as const;

/** Columns that must exist for a file to be treated as a Fills export. */
export const REQUIRED_FILLS_COLUMNS = [
  TRADOVATE_FILLS_COLUMNS.fillId,
  TRADOVATE_FILLS_COLUMNS.side,
  TRADOVATE_FILLS_COLUMNS.qty,
  TRADOVATE_FILLS_COLUMNS.price,
  TRADOVATE_FILLS_COLUMNS.contract,
] as const;

/**
 * Other Tradovate reports, recognised by a distinctive column so we can tell the user
 * which export to use instead.
 */
export const OTHER_TRADOVATE_REPORTS: { name: string; column: string }[] = [
  { name: 'Performance', column: 'buyFillId' },
  { name: 'Position History', column: 'Position ID' },
  { name: 'Orders', column: 'Avg Fill Price' },
];
