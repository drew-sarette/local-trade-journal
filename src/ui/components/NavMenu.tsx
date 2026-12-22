/**
 * The main menu in the top bar. Every page can be reached from it: top-level pages are
 * links, and related pages and views are grouped under a submenu (Trades, Stats, Import). A submenu opens on hover, keyboard focus or a click/tap.
 */
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { isActive, MENU, type Group, type Here } from '../menu';
import { useDismiss } from '../useDismiss';

export default function NavMenu() {
  const { pathname, search } = useLocation();
  const here: Here = { path: pathname, search: new URLSearchParams(search) };
  return (
    <nav aria-label="Main">
      {MENU.map((item) =>
        'items' in item ? (
          <Submenu key={item.label} group={item} here={here} />
        ) : (
          <Link key={item.to} to={item.to} className={isActive(item, here) ? 'active' : ''} aria-current={isActive(item, here) ? 'page' : undefined}>
            {item.label}
          </Link>
        ),
      )}
    </nav>
  );
}

function Submenu({ group, here }: { group: Group; here: Here }) {
  const [open, setOpen] = useState(false); // by a click or tap; hover and focus open it with CSS
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(ref, open, () => setOpen(false));
  useEffect(() => setOpen(false), [here.path]); // a new page: close it
  const active = group.items.some((p) => isActive(p, here));
  const id = `submenu-${group.label.toLowerCase()}`;

  return (
    <div className={`nav-group ${open ? 'open' : ''}`} ref={ref}>
      <button
        type="button"
        className={`nav-group-button ${active ? 'active' : ''}`}
        aria-expanded={open}
        aria-controls={id}
        onClick={(e) => {
          if (open) e.currentTarget.blur(); // a second click closes it (focus would keep it open)
          setOpen(!open);
        }}
      >
        {group.label} <span aria-hidden="true">▾</span>
      </button>
      <ul className="nav-submenu" id={id}>
        {group.items.map((p) => (
          <li key={p.to}>
            <Link
              to={p.to}
              className={isActive(p, here) ? 'active' : ''}
              aria-current={isActive(p, here) ? 'page' : undefined}
              // Close it, also when hover or focus keeps it open.
              onClick={(e) => {
                setOpen(false);
                e.currentTarget.blur();
              }}
            >
              <span>{p.label}</span>
              {p.hint && <span className="muted small">{p.hint}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
