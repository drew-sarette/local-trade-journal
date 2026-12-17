/** Day stats, "Tags on green and red days": which tags show up on green days and on red days. */
import { useState, type ReactNode } from 'react';
import { tagDayStats, type DayResult } from '../../domain/dayStats';
import { ALL_GROUPS, UNCATEGORIZED_ID } from '../../domain/tagShares';
import type { Unit } from '../../domain/tradeRows';
import { DAY_HELP } from '../dayStatsHelp';
import { formatAmount, pnlClass } from '../format';
import type { JournalData } from '../hooks';
import { pct } from '../statFormat';
import InfoTip from './InfoTip';
import { tagLabel } from './TagChip';

/** Fewest days a tag needs to be called "most on green/red days". */
const MIN_TAG_DAYS = 3;

/** Which tags show up on green days and on red days, for all tags or one tag group. */
export default function DayTagsOnDays({ data, days, unit }: { data: JournalData; days: DayResult[]; unit: Unit }) {
  const [group, setGroup] = useState(ALL_GROUPS);
  const categories = [...data.tagCategories].sort((a, b) => a.name.localeCompare(b.name));
  const include = (id: string) => {
    const tag = data.tagById.get(id);
    if (!tag) return false; // deleted tag
    return group === ALL_GROUPS || (tag.categoryId ?? UNCATEGORIZED_ID) === group;
  };
  const stats = tagDayStats(days, include);
  const green = days.filter((d) => d.net > 0).length;
  const red = days.filter((d) => d.net < 0).length;
  const lean = (t: (typeof stats)[number]) => t.onGreen - t.onRed;
  const enough = stats.filter((t) => t.days >= MIN_TAG_DAYS);
  const greenSide = enough
    .filter((t) => lean(t) > 0)
    .sort((a, b) => lean(b) - lean(a))
    .slice(0, 3);
  const redSide = enough
    .filter((t) => lean(t) < 0)
    .sort((a, b) => lean(a) - lean(b))
    .slice(0, 3);
  const name = (id: string) => {
    const tag = data.tagById.get(id)!;
    return (
      <span className="row tight">
        <span className="swatch" style={{ background: tag.color }} />
        {tagLabel(tag, data.categoryById)}
      </span>
    );
  };

  return (
    <section className="day-section">
      <div className="row spread">
        <h2 className="with-tip">
          Tags on green and red days <InfoTip help={DAY_HELP.tags} />
        </h2>
        <select value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Tag group to show">
          <option value={ALL_GROUPS}>All tags</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
          <option value={UNCATEGORIZED_ID}>No group</option>
        </select>
      </div>

      {stats.length === 0 ? (
        <p className="muted small">No tags on these days{group === ALL_GROUPS ? '' : ' in this group'}.</p>
      ) : (
        <>
          <div className="card highlight-cols">
            <LeanList title="More common on green days" tone="win" items={greenSide} name={name} />
            <LeanList title="More common on red days" tone="loss" items={redSide} name={name} />
          </div>
          <details className="more">
            <summary>
              All {stats.length} tag{stats.length === 1 ? '' : 's'} as a table
            </summary>
            <div className="table-scroll">
              <table className="table">
                <thead>
                  <tr>
                    <th>Tag</th>
                    <th className="num">Days</th>
                    <th className="num">Green</th>
                    <th className="num">Red</th>
                    <th className="num">On green days ({green})</th>
                    <th className="num">On red days ({red})</th>
                    <th className="num">Net P&L of those days</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.map((t) => (
                    <tr
                      key={t.tagId}
                      className={t.days < MIN_TAG_DAYS ? 'small-sample' : ''}
                      title={t.days < MIN_TAG_DAYS ? 'Few days: read with care' : undefined}
                    >
                      <td>{name(t.tagId)}</td>
                      <td className="num">{t.days}</td>
                      <td className="num">{t.green}</td>
                      <td className="num">{t.red}</td>
                      <td className="num">{pct(t.onGreen)}</td>
                      <td className="num">{pct(t.onRed)}</td>
                      <td className="num">
                        <span className={pnlClass(t.net)}>{formatAmount(t.net, unit)}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="muted small">Greyed rows have fewer than {MIN_TAG_DAYS} days.</p>
          </details>
        </>
      )}
    </section>
  );
}

function LeanList({
  title,
  tone,
  items,
  name,
}: {
  title: string;
  tone: 'win' | 'loss';
  items: ReturnType<typeof tagDayStats>;
  name: (id: string) => ReactNode;
}) {
  return (
    <div className="stack-tight">
      <div className={`mini-heading ${tone}`}>
        {tone === 'win' ? '▲' : '▼'} {title}
      </div>
      {items.length === 0 ? (
        <span className="muted small">None stand out (tags need {MIN_TAG_DAYS}+ days).</span>
      ) : (
        <ul className="highlight-list">
          {items.map((t) => (
            <li key={t.tagId} className="lean-item">
              {name(t.tagId)}
              <span className="muted small">
                on {pct(t.onGreen)} of green days · {pct(t.onRed)} of red days
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
