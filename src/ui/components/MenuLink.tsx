/**
 * A button-styled link to another menu page, named as in the menu: "Open in Day stats",
 * "Open in All trades". Used where a page offers its trades or filters to another page.
 */
import { Link } from 'react-router';
import { findInMenu, hereOf } from '../menu';

interface Props {
  /** The URL, with the filter to carry over if any. */
  to: string;
  /** The link keeps the page's filters (said in its tooltip). */
  sameFilters?: boolean;
}

export default function MenuLink({ to, sameFilters = false }: Props) {
  const found = findInMenu(hereOf(to));
  const label = found?.page.label ?? to;
  const where = found?.group ? `${found.group.label} › ${label}` : label;
  return (
    <Link to={to} className="button" title={sameFilters ? `Open ${where} with the same filters` : `Open ${where}`}>
      Open in {label}
    </Link>
  );
}
