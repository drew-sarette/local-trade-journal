/**
 * The app's menu: its pages, grouped as in the top bar. The top bar (NavMenu) and the
 * breadcrumbs both read it, so a breadcrumb trail always says where a page is in the menu.
 */
import { EMPTY_FILTER, filterToParams } from '../domain/filters';

export interface Page {
  to: string;
  label: string;
  /** A second line in a submenu. */
  hint?: string;
  /** Paths under `to` that belong to another menu item (e.g. /days/stats is Day stats, not Days). */
  except?: string[];
  /** When the link has a query (a filter), whether the current URL is this view. */
  matchSearch?: (search: URLSearchParams) => boolean;
}
export interface Group {
  label: string;
  items: Page[];
}
export type Item = Page | Group;

const TO_REVIEW = `/trades?${filterToParams({ ...EMPTY_FILTER, review: 'unreviewed' })}`;
const isToReview = (search: URLSearchParams) => search.get('review') === 'unreviewed';

export const MENU: Item[] = [
  { to: '/dashboard', label: 'Dashboard' },
  {
    label: 'Trades',
    items: [
      { to: '/trades', label: 'All trades', hint: 'The list, with filters and sorting', except: ['/trades/new'], matchSearch: (s) => !isToReview(s) },
      { to: TO_REVIEW, label: 'To review', hint: 'Trades not marked Reviewed yet', matchSearch: isToReview },
      { to: '/trades/new', label: 'Log a trade', hint: "By hand, for a trade you can't import" },
    ],
  },
  { to: '/days', label: 'Days', except: ['/days/stats'] },
  {
    label: 'Stats',
    items: [
      { to: '/stats', label: 'Trade stats', hint: 'Per trade: P&L, scorecard, process, breakdowns' },
      { to: '/days/stats', label: 'Day stats', hint: 'Per day: green and red days, limits, over time' },
    ],
  },
  {
    label: 'Import',
    items: [
      { to: '/import', label: 'Fills', hint: 'Tradovate, Interactive Brokers or TradingView CSV', except: ['/import/bars'] },
      { to: '/import/bars', label: 'Price bars (MAE/MFE)', hint: 'TradingView chart data, to compute MAE/MFE' },
    ],
  },
  { to: '/expenses', label: 'Expenses' },
  { to: '/settings', label: 'Settings' },
  { to: '/help', label: 'Help' },
];

/** Whether the URL is this page or one under it (a trade, a day, a settings topic). */
export function isActive(page: Page, { path, search }: Here): boolean {
  if (page.except?.some((e) => path === e || path.startsWith(`${e}/`))) return false;
  const [to] = page.to.split('?');
  if (path === to) return page.matchSearch ? page.matchSearch(search) : true;
  return path.startsWith(`${to}/`) && !page.to.includes('?'); // a filtered view doesn't own the pages under it
}

export interface Here {
  path: string;
  search: URLSearchParams;
}

/** A URL ("/trades?review=unreviewed") as a Here. */
export function hereOf(url: string): Here {
  const [path, query = ''] = url.split('?');
  return { path, search: new URLSearchParams(query) };
}

/** Where the URL is in the menu: its page, and the submenu holding it (null for a top-level page). */
export function findInMenu(here: Here): { group: Group | null; page: Page } | null {
  for (const item of MENU) {
    if ('items' in item) {
      const page = item.items.find((p) => isActive(p, here));
      if (page) return { group: item, page };
    } else if (isActive(item, here)) return { group: null, page: item };
  }
  return null;
}
