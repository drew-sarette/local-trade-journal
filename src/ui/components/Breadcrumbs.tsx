/**
 * Breadcrumbs: "Days › December 2026 › Wed, Dec 10" at the top of pages below a top-level page.
 * Every crumb but the last is a link; the last one names the page you are on.
 */
import { useEffect } from 'react';
import { Link, useLocation } from 'react-router';

export interface Crumb {
  label: string;
  /** Leave out for the current page (the last crumb). */
  to?: string;
}

export default function Breadcrumbs({ items }: { items: Crumb[] }) {
  return (
    <nav className="breadcrumbs" aria-label="Breadcrumb">
      <ol>
        {items.map((c, i) => (
          <li key={i}>
            {c.to ? <Link to={c.to}>{c.label}</Link> : <span aria-current="page">{c.label}</span>}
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
