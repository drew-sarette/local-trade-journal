/**
 * The frame shared by Trade stats and Day stats: title with the unit label, links on the
 * right, a filter sidebar (on top on narrow screens), and the stats beside it.
 */
import type { ReactNode } from 'react';
import type { Unit } from '../../domain/tradeRows';

interface Props {
  title: string;
  unit: Unit;
  /** Shown above the title, e.g. breadcrumbs. */
  above?: ReactNode;
  /** Links at the right of the title. */
  links?: ReactNode;
  /** The sidebar under its "Filters" heading. */
  sidebar: ReactNode;
  /** The note under the stats. */
  footnote?: ReactNode;
  children: ReactNode;
}

export default function StatsLayout({ title, unit, above, links, sidebar, footnote, children }: Props) {
  return (
    <div className="stack">
      {above}
      <div className="row spread">
        <div className="row title-row">
          <h1>{title}</h1>
          <span className="unit-badge" title="Change with the Points | $ switch at the top">
            {unit === 'points' ? 'Points per contract, before fees' : 'Dollars, net of fees'}
          </span>
        </div>
        {links && <div className="row">{links}</div>}
      </div>
      <div className="stats-layout">
        <aside className="stats-sidebar">
          <h2>Filters</h2>
          {sidebar}
        </aside>
        <div className="stack stats-main">
          {children}
          {footnote && <p className="muted small">{footnote}</p>}
        </div>
      </div>
    </div>
  );
}
