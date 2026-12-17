/**
 * One stat: a small label (with an optional ⓘ), a big value and an optional line under it.
 * Used by Trade stats, Day stats and the Dashboard.
 */
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { StatHelp } from '../statsCatalog';
import InfoTip from './InfoTip';

interface Props {
  label: ReactNode;
  value: ReactNode;
  sub?: ReactNode;
  /** A stat id from statsCatalog.ts, or the help itself: adds an ⓘ next to the label. */
  help?: string | StatHelp;
  /** Extra class for the value, e.g. "win" or "loss". */
  valueClass?: string;
  /** Makes the whole tile a link. */
  to?: string;
  /** Without its own card, for tiles that sit together in one card (Day stats). */
  bare?: boolean;
}

export default function StatTile({ label, value, sub, help, valueClass = '', to, bare = false }: Props) {
  const body = (
    <>
      <div className={`stat-label${help ? ' with-tip' : ''}`}>
        {label}
        {help && (
          <>
            {' '}
            <InfoTip help={help} />
          </>
        )}
      </div>
      <div className={`stat-value ${valueClass}`.trim()}>{value}</div>
      {sub && <div className="stat-label">{sub}</div>}
    </>
  );
  if (to) {
    return (
      <Link to={to} className="card tile tile-link">
        {body}
      </Link>
    );
  }
  return <div className={bare ? 'tile' : 'card tile'}>{body}</div>;
}
