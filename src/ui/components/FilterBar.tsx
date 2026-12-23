/** The trade filter controls. Used by the trades list and the stats page. */
import { instrumentOf } from '../../domain/contracts';
import { EMPTY_FILTER, isFilterEmpty, parseLast, type TradeFilter } from '../../domain/filters';
import { levelsByGroup } from '../../domain/levelOrder';
import type { Tag } from '../../domain/types';
import { useSettings, type JournalData } from '../hooks';
import MultiSelect, { type Option } from './MultiSelect';
import { tagLabel } from './TagChip';

export type HideableFilter = 'last' | 'entryTime' | 'direction' | 'outcome' | 'review' | 'process' | 'playbook' | 'grade' | 'level';

interface Props {
  data: JournalData;
  filter: TradeFilter;
  onChange: (f: TradeFilter) => void;
  /** Filters to leave out, e.g. the per-trade ones on the day stats page. */
  hide?: HideableFilter[];
  /** The tags the Tags filter offers (default every tag). Day stats offers day tags only. */
  tagOptions?: Tag[];
}

/**
 * Trade tags, then day tags (a trade has its day's tags too), each by name. Headed by kind
 * when both kinds are offered.
 */
export function tagFilterOptions(tags: Tag[], data: Pick<JournalData, 'categoryById'>): Option[] {
  const both = new Set(tags.map((t) => t.kind)).size > 1;
  return (['trade', 'day'] as const).flatMap((kind) =>
    tags
      .filter((t) => t.kind === kind)
      .map((t) => ({ value: t.id, label: tagLabel(t, data.categoryById), group: both ? (kind === 'trade' ? 'Trade tags' : 'Day tags') : undefined }))
      .sort((a, b) => a.label.localeCompare(b.label)),
  );
}

export default function FilterBar({ data, filter, onChange, hide = [], tagOptions = data.tags }: Props) {
  const set = <K extends keyof TradeFilter>(key: K, value: TradeFilter[K]) => onChange({ ...filter, [key]: value });

  // Only offer contracts that actually have trades (accounts are chosen in the top bar).
  // NQ, MNQ and NNQ are one instrument (NQ), and so on.
  const instruments = [...new Set(data.rows.map((r) => instrumentOf(r.trade.root)))].sort();
  const timeZone = useSettings().displayTimeZone;
  const wraps = !!filter.entryFrom && !!filter.entryTo && filter.entryFrom > filter.entryTo;

  return (
    <div className="filterbar">
      <label className="row">
        From
        <input type="date" value={filter.from ?? ''} onChange={(e) => set('from', e.target.value || null)} />
      </label>
      <label className="row">
        To
        <input type="date" value={filter.to ?? ''} onChange={(e) => set('to', e.target.value || null)} />
      </label>

      {!hide.includes('last') && (
        <label className="row filter-last" title="Only your most recent trades (by entry time) among those matching the other filters, e.g. your last 50 NQ trades. Empty = all.">
          Last
          <input
            type="number"
            min={1}
            step={1}
            inputMode="numeric"
            placeholder="all"
            value={filter.last ?? ''}
            onChange={(e) => set('last', parseLast(e.target.value))}
          />
          trades
        </label>
      )}

      {!hide.includes('entryTime') && (
        <fieldset
          className="filter-time"
          title={`Time the trade was entered, in your display timezone (${timeZone}). From is included, To isn't: 09:30 to 10:00 is the first half hour. A From later than To runs past midnight, e.g. 17:00 to 08:00 for the overnight session.`}
        >
          <legend className="small muted">Entry time{wraps ? ' (overnight)' : ''}</legend>
          <label className="row">
            From
            <input type="time" value={filter.entryFrom ?? ''} onChange={(e) => set('entryFrom', e.target.value || null)} />
          </label>
          <label className="row">
            To
            <input type="time" value={filter.entryTo ?? ''} onChange={(e) => set('entryTo', e.target.value || null)} />
          </label>
        </fieldset>
      )}

      <MultiSelect
        label="Instrument"
        options={instruments.map((r) => ({ value: r, label: r }))}
        selected={filter.instruments}
        onChange={(v) => set('instruments', v)}
      />

      {!hide.includes('direction') && (
        <select value={filter.direction ?? ''} onChange={(e) => set('direction', (e.target.value || null) as TradeFilter['direction'])}>
          <option value="">Long & short</option>
          <option value="long">Long</option>
          <option value="short">Short</option>
        </select>
      )}

      {!hide.includes('outcome') && (
        <select value={filter.outcome ?? ''} onChange={(e) => set('outcome', (e.target.value || null) as TradeFilter['outcome'])}>
          <option value="">Winners & losers</option>
          <option value="win">Winners</option>
          <option value="loss">Losers</option>
        </select>
      )}

      {!hide.includes('review') && (
        <select value={filter.review ?? ''} onChange={(e) => set('review', (e.target.value || null) as TradeFilter['review'])}>
          <option value="">Reviewed or not</option>
          <option value="unreviewed">Not reviewed</option>
          <option value="reviewed">Reviewed</option>
        </select>
      )}
      {!hide.includes('process') && (
        <select
          value={filter.process ?? ''}
          title="Followed: reviewed, with a playbook and its whole checklist ticked. See Trade stats → Process."
          onChange={(e) => set('process', (e.target.value || null) as TradeFilter['process'])}
        >
          <option value="">Any process</option>
          <option value="followed">Followed playbook</option>
          <option value="broken">Didn't follow playbook</option>
          <option value="unrated">Not rated yet</option>
        </select>
      )}

      {!hide.includes('playbook') && (
        <MultiSelect
          label="Playbook"
          options={playbookFilterOptions(data)}
          selected={filter.playbookIds}
          onChange={(v) => set('playbookIds', v)}
        />
      )}
      {!hide.includes('grade') && (
        <MultiSelect
          label="Grade"
          options={gradeFilterOptions(data)}
          selected={filter.gradeIds}
          onChange={(v) => set('gradeIds', v)}
        />
      )}
      {!hide.includes('level') && (
        <MultiSelect
          label="Level"
          options={levelFilterOptions(data)}
          selected={filter.levelNameIds}
          onChange={(v) => set('levelNameIds', v)}
        />
      )}
      <MultiSelect
        label="Tags"
        options={[...tagFilterOptions(tagOptions, data), ...deletedTagOptions(tagOptions, data)]}
        selected={filter.tagIds}
        onChange={(v) => set('tagIds', v)}
      />
      {filter.tagIds.length > 1 && (
        <select value={filter.tagMode} onChange={(e) => set('tagMode', e.target.value as 'any' | 'all')}>
          <option value="any">Match any tag</option>
          <option value="all">Match all tags</option>
        </select>
      )}

      {!isFilterEmpty(filter) && (
        <button type="button" className="link" onClick={() => onChange(EMPTY_FILTER)}>
          Clear filters
        </button>
      )}
    </div>
  );
}

/** Deleted items that trades still have, for a filter: listed after the others, under their own heading. */
function deletedInUse(ids: Iterable<string>, byId: Map<string, { id: string; name: string; deleted: boolean }>): Option[] {
  return [...new Set(ids)]
    .map((id) => byId.get(id))
    .filter((x) => x?.deleted)
    .map((x) => ({ value: x!.id, label: x!.name, group: 'Deleted from your list' }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/** The playbooks on the list, then deleted ones that trades still use. */
function playbookFilterOptions(data: JournalData): Option[] {
  const listed = [...data.playbooks].sort((a, b) => a.name.localeCompare(b.name)).map((p) => ({ value: p.id, label: p.name, group: 'Playbooks' }));
  const deleted = deletedInUse(data.rows.flatMap((r) => (r.journal?.playbookId ? [r.journal.playbookId] : [])), data.playbookById);
  return deleted.length ? [...listed, ...deleted] : listed.map(({ group: _, ...o }) => o);
}

/** The levels on the list, by group, then deleted levels that trades are still marked with. */
function levelFilterOptions(data: JournalData): Option[] {
  const listed = levelsByGroup(data.levelNames, data.levelGroups).map(({ level, group }) => ({ value: level.id, label: level.name, group: group?.name ?? 'No group' }));
  return [...listed, ...deletedInUse(data.rows.flatMap((r) => r.levelNameIds), data.levelNameById)];
}

/** The grades on the scale, then deleted ones that trades still have. */
function gradeFilterOptions(data: JournalData): Option[] {
  const listed = data.grades.map((g) => ({ value: g.id, label: g.label, group: 'Grades' }));
  const deleted = deletedInUse(
    data.rows.flatMap((r) => (r.gradeId ? [r.gradeId] : [])),
    new Map([...data.gradeById].map(([id, g]) => [id, { id, name: g.label, deleted: g.deleted }])),
  );
  return deleted.length ? [...listed, ...deleted] : listed.map(({ group: _, ...o }) => o);
}

/** Deleted tags that trades (or their days) still have, of the kinds offered. */
function deletedTagOptions(offered: Tag[], data: JournalData): Option[] {
  const kinds = new Set(offered.map((t) => t.kind));
  const labelled = new Map(
    [...data.tagById].filter(([, t]) => kinds.has(t.kind)).map(([id, t]) => [id, { id, name: tagLabel(t, data.categoryById), deleted: t.deleted }]),
  );
  return deletedInUse(data.rows.flatMap((r) => r.tagIds), labelled);
}
