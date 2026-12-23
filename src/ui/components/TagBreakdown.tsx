/**
 * Tag breakdown cards on the Stats page: a pie of the tags on the filtered trades, for
 * all tags or one tag group. The user can add as many as they like; the list is the
 * `tagBreakdowns` setting.
 */
import { useMemo } from 'react';
import { setSetting, type TagBreakdownConfig } from '../../db/settings';
import { db } from '../../db/schema';
import type { TradeFilter } from '../../domain/filters';
import { ALL_GROUPS, tagShares, UNCATEGORIZED_ID } from '../../domain/tagShares';
import type { TradeRow, Unit } from '../../domain/tradeRows';
import type { JournalData } from '../hooks';
import PieBreakdown, { type BreakdownSlice } from './PieBreakdown';

interface Props {
  data: JournalData;
  /** The trades matching the page's filter. */
  rows: TradeRow[];
  unit: Unit;
  configs: TagBreakdownConfig[];
  openTrades: (filter: Partial<TradeFilter>) => void;
}

/** All the tag breakdown cards, then the button that adds one. */
export default function TagBreakdowns({ data, rows, unit, configs, openTrades }: Props) {
  const save = (next: TagBreakdownConfig[]) => void setSetting(db, 'tagBreakdowns', next);

  function add() {
    // Start the new card on a group no card shows yet, if there is one.
    const used = new Set(configs.map((c) => c.group));
    const unused = [...data.tagCategories].sort((a, b) => a.name.localeCompare(b.name)).find((c) => !used.has(c.id));
    save([...configs, { id: crypto.randomUUID(), group: unused?.id ?? ALL_GROUPS }]);
  }

  return (
    <>
      {configs.map((config) => (
        <TagBreakdown
          key={config.id}
          data={data}
          rows={rows}
          unit={unit}
          group={config.group}
          onGroup={(group) => save(configs.map((c) => (c.id === config.id ? { ...c, group } : c)))}
          onRemove={() => save(configs.filter((c) => c.id !== config.id))}
          openTrades={openTrades}
        />
      ))}
      <button type="button" className="add-breakdown" onClick={add}>
        + Add tag breakdown
      </button>
    </>
  );
}

interface CardProps {
  data: JournalData;
  rows: TradeRow[];
  unit: Unit;
  group: string;
  onGroup: (group: string) => void;
  onRemove: () => void;
  openTrades: (filter: Partial<TradeFilter>) => void;
}

function TagBreakdown({ data, rows, unit, group: wanted, onGroup, onRemove, openTrades }: CardProps) {
  // A group that was deleted since the card was set up falls back to all tags.
  const categories = [...data.tagCategories].sort((a, b) => a.name.localeCompare(b.name));
  const known = wanted === ALL_GROUPS || wanted === UNCATEGORIZED_ID || data.categoryById.has(wanted);
  const group = known ? wanted : ALL_GROUPS;
  const groupName = group === ALL_GROUPS ? null : group === UNCATEGORIZED_ID ? 'No group' : (data.categoryById.get(group)?.name ?? '?');

  const shares = useMemo(
    () =>
      tagShares(
        rows.filter((r) => r.trade.status === 'closed'),
        [...data.tagById.values()], // deleted tags too: the trades still have them
        data.tagCategories,
        { group },
      ),
    [rows, data, group],
  );
  const withTags = (tagIds: string[]) => {
    const ids = new Set(tagIds);
    return rows.filter((r) => r.tagIds.some((id) => ids.has(id)));
  };
  const filterFor = (tagIds: string[]): Partial<TradeFilter> => ({ tagIds, tagMode: 'any' });

  // Pie order: each group (inner ring, only when showing all tags), then its tags.
  const slices: BreakdownSlice[] = [];
  for (const g of shares.groups) {
    if (group === ALL_GROUPS) {
      slices.push({ key: `g-${g.id}`, name: g.name, color: g.color, count: g.count, ring: 'inner', rows: withTags(g.tagIds), filter: filterFor(g.tagIds) });
    }
    // Tags of a group often share the group's color: give each repeat a lighter shade so
    // neighbouring slices can be told apart.
    const seen = new Map<string, number>();
    for (const t of g.tags) {
      const n = seen.get(t.color) ?? 0;
      seen.set(t.color, n + 1);
      const color = n === 0 ? t.color : `color-mix(in srgb, ${t.color} ${Math.max(35, 100 - n * 20)}%, var(--surface))`;
      slices.push({ key: t.id, name: t.name, color, count: t.count, ring: 'outer', rows: withTags(t.tagIds), filter: filterFor(t.tagIds), folded: t.folded });
    }
  }
  const allIds = shares.groups.flatMap((g) => g.tagIds);

  return (
    <PieBreakdown
      data={data}
      unit={unit}
      title={groupName ? `Tags: ${groupName}` : 'Tags'}
      help="byTag"
      controls={
        <>
          <select value={group} onChange={(e) => onGroup(e.target.value)} aria-label="Tag group to show">
            <option value={ALL_GROUPS}>All tags</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
            <option value={UNCATEGORIZED_ID}>No group</option>
          </select>
          <button type="button" className="icon-button" onClick={onRemove} title="Remove this tag breakdown" aria-label="Remove this tag breakdown">
            ×
          </button>
        </>
      }
      slices={slices}
      total={shares.total}
      countLabel="tag uses"
      whole={{ name: groupName ? `All “${groupName}” tags` : 'All tagged trades', rows: withTags(allIds), filter: allIds.length ? filterFor(allIds) : undefined }}
      show={{ direction: true }}
      emptyText={groupName ? `None of these trades have a “${groupName}” tag.` : 'None of these trades have tags.'}
      note={
        <>
          {group === ALL_GROUPS ? 'Inner ring: tag groups. Outer ring: tags.' : ''}
          {shares.untagged > 0 &&
            ` ${shares.untagged} closed trade${shares.untagged === 1 ? ' has' : 's have'} no ${groupName ? `“${groupName}” ` : ''}tag and ${shares.untagged === 1 ? 'is' : 'are'} not in the pie.`}
        </>
      }
      openTrades={openTrades}
    />
  );
}
