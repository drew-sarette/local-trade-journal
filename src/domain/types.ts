/**
 * Data model for the trade journal.
 *
 * Every stored record extends BaseRecord. These four fields exist so a future
 * Google Drive sync can merge two copies of the database record-by-record:
 * same `id` = same thing, and the copy with the newer `updatedAt` wins.
 * Records are never hard-deleted; `deleted: true` hides them (a "soft delete"),
 * so a deletion can also be synced.
 *
 * All timestamps are UTC ISO strings, e.g. "2026-12-08T15:44:07.518Z".
 */

export interface BaseRecord {
  id: string; // UUID
  createdAt: string;
  updatedAt: string;
  deleted: boolean;
}

export type Side = 'buy' | 'sell';
export type Direction = 'long' | 'short';

/** One execution from the broker. Imported fills never change. */
export interface Fill extends BaseRecord {
  source: 'tradovate' | 'ibkr' | 'tradingview' | 'manual';
  /** The broker's own fill ID (Tradovate Fill ID, IBKR TradeID, TradingView Order ID + entry/exit; a random id for trades logged by hand); used to skip duplicates on re-import. */
  externalId: string;
  orderId: string;
  /** May be blank if the user chose not to set an account. */
  account: string;
  /** Full contract symbol, e.g. "NQZ6". */
  symbol: string;
  /** Product root, e.g. "NQ". */
  root: string;
  side: Side;
  qty: number;
  price: number;
  /** UTC ISO timestamp with milliseconds. */
  time: string;
  /** Total commission for this fill (all contracts), or null if the export had none. */
  commission: number | null;
  importBatchId: string;
}

/** How much of one fill belongs to one trade. A reversal fill is split between two trades. */
export interface FillAllocation {
  fillId: string;
  qty: number;
  role: 'entry' | 'exit';
}

/**
 * A trade: flat → position → flat for one account + contract.
 * Everything here is *computed* from fills and is rewritten on every import.
 * The user's own data (notes, tags, ...) lives in TradeJournal so it is never overwritten.
 */
export interface Trade extends BaseRecord {
  /** Stable identity: `${account}|${symbol}|${opening fill externalId}`. */
  key: string;
  account: string;
  symbol: string;
  root: string;
  direction: Direction;
  status: 'open' | 'closed';
  entryTime: string;
  /** null while the trade is still open. */
  exitTime: string | null;
  /** Calendar date of the entry in the display timezone, "YYYY-MM-DD". */
  tradingDate: string;
  avgEntry: number;
  /** null if nothing has been exited yet. */
  avgExit: number | null;
  /** Total contracts entered (sum of all entries, counting scale-ins). */
  totalQty: number;
  /** Largest absolute position held during the trade. */
  maxPosition: number;
  fillCount: number;
  durationSec: number | null;
  /** Points per contract: (avgExit - avgEntry), sign-adjusted for direction. null while open. */
  pnlPoints: number | null;
  /** Dollars before fees. null while open. */
  pnlGross: number | null;
  /** Commissions + fees in dollars (always counted, even while open). */
  fees: number;
  /** pnlGross - fees. null while open. */
  pnlNet: number | null;
  /** True if any fee came from the default fee setting instead of the export. */
  feesEstimated: boolean;
  allocations: FillAllocation[];
}

/** The user's journal entry for one trade. Same `id` as the trade (1:1). */
export interface TradeJournal extends BaseRecord {
  playbookId: string | null;
  gradeId: string | null;
  /** IDs of the level names ("PDH", "VWAP"…) the trade was taken at. */
  levelNameIds: string[];
  tagIds: string[];
  notes: string;
  /** Initial stop price; when set, R = net P&L / initial risk. */
  stopPrice: number | null;
  /** Points per contract, measured from the average entry price. Always >= 0. */
  maePoints: number | null;
  mfePoints: number | null;
  excursionSource: 'manual' | 'bars' | null;
  /** Size in seconds of the bars MAE/MFE came from (source "bars"), else null. */
  excursionBarSeconds: number | null;
  /** When the trade was marked reviewed (UTC ISO); null = not reviewed. */
  reviewedAt: string | null;
  /** The items of its playbook's checklist ticked on this trade, with their wording when ticked. */
  checklist: ChecklistItem[];
  /**
   * The playbook's checklist when the trade was last ticked or reviewed: the trade is judged
   * against this (see domain/process.ts), so items added to the playbook later don't count.
   * null = not ticked or reviewed yet: use the playbook's checklist as it is now.
   */
  checklistSnapshot: ChecklistItem[] | null;
}

/** A trading day (calendar date in the display timezone). */
export interface Day extends BaseRecord {
  date: string; // "YYYY-MM-DD"
  tagIds: string[];
  notes: string;
  /** When the day was marked reviewed (UTC ISO); null = not reviewed. */
  reviewedAt: string | null;
  /** Daily loss limit in dollars, as a positive amount (net of fees); null = none. */
  lossLimit: number | null;
  /** Daily profit target in dollars (net of fees); null = none. */
  profitTarget: number | null;
  /**
   * The day-checklist items ticked on this day, each with its wording at the time, so a past
   * day still shows what was ticked after the item is renamed or removed from the checklist.
   */
  checklist: ChecklistItem[];
}

/** An item of a checklist: the day checklist, or a playbook's. */
export interface ChecklistItem {
  id: string;
  label: string;
}

/** Reusable level name ("PDH", "VWAP", "POC", ...). */
/**
 * A key level's name ("PDH", "VWAP"…). A named list (domain/namedLists.ts): names unique,
 * whatever their group; a deleted one stays on the trades marked with it, in its color.
 */
export interface LevelName extends BaseRecord {
  name: string;
  /** Its group ("Prior day"…), or null. */
  groupId: string | null;
  /** Shown on the level's chips. Set from its group's color, and can be changed per level. */
  color: string;
}

/** A family of levels ("Initial balance", "Volume profile"…) with one color for all of them. */
export interface LevelGroup extends BaseRecord {
  name: string;
  color: string;
}

/**
 * A playbook: a named setup with a description and a checklist ticked on each trade that uses it.
 * A named list (domain/namedLists.ts): names unique; a deleted one stays on the trades that use it.
 */
export interface Playbook extends BaseRecord {
  name: string;
  /** What the playbook is: when to take it, entry, stop, targets ('' = none). */
  description: string;
  /** The checklist ticked on each trade that uses this playbook. */
  checklist: ChecklistItem[];
}

export interface Grade extends BaseRecord {
  label: string; // "A+", "A", ...
  sortOrder: number; // lower = better
}

export interface TagCategory extends BaseRecord {
  name: string; // "mistake", "emotion", ...
  color: string;
}

/**
 * Trade tags go on trades, day tags on day journals. A trade also counts as having its
 * day's tags (TradeRow.dayTagIds), so trades can be filtered and broken down by them.
 */
export type TagKind = 'trade' | 'day';

export interface Tag extends BaseRecord {
  name: string;
  kind: TagKind;
  categoryId: string | null; // null = uncategorized
  color: string;
}

/**
 * A trading cost outside the trades: a subscription payment, market data, a platform or
 * broker fee, a course… Entered by hand, one record per payment. Not tied to an account.
 * Commissions on trades are already in each trade's net P&L and don't belong here.
 */
export interface Expense extends BaseRecord {
  date: string; // "YYYY-MM-DD", the day it was paid
  /** Dollars, positive. */
  amount: number;
  categoryId: string | null;
  description: string;
}

/**
 * An expense category ("Subscriptions", "Education"…). A named list (domain/namedLists.ts): names
 * unique; a deleted one stays on the expenses in it.
 */
export interface ExpenseCategory extends BaseRecord {
  name: string;
}

/** Point value and tick size per product root. Editable in settings. */
export interface ContractSpec extends BaseRecord {
  root: string;
  pointValue: number; // dollars per 1.00 point per contract
  tickSize: number;
}

/**
 * A link to a chart screenshot (TradingView snapshot, Google Drive file or any web link).
 * Only the URL is stored, never the image. Belongs to a trade OR a day (the other is null).
 */
export interface Screenshot extends BaseRecord {
  tradeId: string | null;
  date: string | null;
  url: string;
  caption: string;
}

export interface ImportSummary {
  fillsRead: number;
  newFills: number;
  duplicatesSkipped: number;
  tradesCreated: number;
  tradesUpdated: number;
  /** Trades that no longer exist after regrouping (soft-deleted). */
  tradesRemoved: number;
  /** e.g. "UTC-6", detected by comparing the local and UTC timestamp columns. */
  detectedOffset: string | null;
  warnings: string[];
}

export interface ImportBatch extends BaseRecord {
  fileName: string;
  importedAt: string;
  summary: ImportSummary;
}

/** Simple key/value settings (display timezone, default fee, ...). */
export interface Setting extends BaseRecord {
  key: string;
  value: unknown;
}
