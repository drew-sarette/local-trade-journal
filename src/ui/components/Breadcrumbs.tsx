/**
 * Breadcrumbs: where the page is in the menu, then the page's own crumbs, e.g.
 * "Stats › Day stats", "Trades › To review › MNQZ6 Long · 12/10 09:31",
 * "Days › December 2026 › Wed, Dec 10". The menu part comes from menu.ts, so it always
 * matches the top bar. A submenu's name (Stats) is plain text, as it isn't a page; the
 * other crumbs but the last are links, and the last one names the page you are on.
 */
import { useEffect } from 'react';
import { Link, useLocation } from 'react-router';
import { findInMenu, hereOf } from '../menu';

export interface Crumb {
  label: string;
  /** Leave out for the current page (the last crumb), or for a submenu's name. */
  to?: string;
}

interface Props {
  /** Crumbs below the menu page, e.g. a month and a day. */
  items?: Crumb[];
  /**
   * The URL of the menu page this page belongs to, when it isn't the current URL: a
   * trade's page belongs to the list it was opened from (lastListUrl('/trades')).
   */
  parent?: string;
}

export default function Breadcrumbs({ items = [], parent }: Props) {
  const { pathname, search } = useLocation();
  const found = findInMenu(hereOf(parent ?? pathname + search));
  const crumbs: Crumb[] = [];
  if (found?.group) crumbs.push({ label: found.group.label });
  // The menu page links back, unless it is the page you are on.
  if (found) crumbs.push({ label: found.page.label, to: items.length ? (parent ?? found.page.to) : undefined });
  crumbs.push(...items);

  return (
    <nav className="breadcrumbs" aria-label="Breadcrumb">
      <ol>
        {crumbs.map((c, i) => (
          <li key={i}>
            {i === crumbs.length - 1 ? <span aria-current="page">{c.label}</span> : c.to ? <Link to={c.to}>{c.label}</Link> : <span>{c.label}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}

// A crumb back to a list returns to the list as you left it (its filters, sort, month, view).
// Kept for this browser tab only (sessionStorage), so a new tab starts from the plain list.
const KEY = 'lastListUrl:';

/** Call in a list page to remember its current URL (path + query). */
export function useRememberListUrl() {
  const { pathname, search } = useLocation();
  useEffect(() => {
    try {
      sessionStorage.setItem(KEY + pathname, pathname + search);
    } catch {
      // Storage can be unavailable (private mode): crumbs then link to the plain list.
    }
  }, [pathname, search]);
}

/** The list URL last seen at `path` in this tab, or `path` itself. */
export function lastListUrl(path: string): string {
  try {
    return sessionStorage.getItem(KEY + path) ?? path;
  } catch {
    return path;
  }
}
