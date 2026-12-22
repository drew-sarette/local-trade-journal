/** The trade filter controls. Used by the trades list and the stats page. */
import { instrumentOf } from '../../domain/contracts';
import { EMPTY_FILTER, isFilterEmpty, type TradeFilter } from '../../domain/filters';
import type { Tag } from '../../domain/types';
import type { JournalData } from '../hooks';
import MultiSelect from './MultiSelect';
import { tagLabel } from './TagChip';

export type HideableFilter = 'direction' | 'outcome' | 'review' | 'process' | 'playbook' | 'grade' | 'level';

interface Props {
  data: JournalData;
  filter: TradeFilter;
  onChange: (f: TradeFilter) => void;
  /** Filters to leave out, e.g. the per-trade ones on the day stats page. */
  hide?: HideableFilter[];
  /** Tags filter: its label and the tags it offers (default "Tags", every tag). Day stats offers day tags only. */
  tagsLabel?: string;
  tagOptions?: Tag[];
}

export default function FilterBar({ data, filter, onChange, hide = [], tagsLabel = 'Tags', tagOptions }: Props) {
  const set = <K extends keyof TradeFilter>(key: K, value: TradeFilter[K]) => onChange({ ...filter, [key]: value });

  // Only offer contracts and accounts that actually have trades.
  // NQ, MNQ and NNQ are one instrument (NQ), and so on.
  const instruments = [...new Set(data.rows.map((r) => instrumentOf(r.trade.root)))].sort();
  const accounts = [...new Set(data.rows.map((r) => r.trade.account))].sort();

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

      {(accounts.length > 1 || filter.accounts.length > 0) && (
        <MultiSelect
          label="Account"
          options={accounts.map((a) => ({ value: a, label: a || '(no account)' }))}
          selected={filter.accounts}
          onChange={(v) => set('accounts', v)}
        />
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
          options={data.playbooks.map((s) => ({ value: s.id, label: s.archived ? `${s.name} (archived)` : s.name }))}
          selected={filter.playbookIds}
          onChange={(v) => set('playbookIds', v)}
        />
      )}
      {!hide.includes('grade') && (
        <MultiSelect
          label="Grade"
          options={data.grades.map((g) => ({ value: g.id, label: g.label }))}
          selected={filter.gradeIds}
          onChange={(v) => set('gradeIds', v)}
        />
      )}
      {!hide.includes('level') && (
        <MultiSelect
          label="Level"
          options={data.levelNames.map((l) => ({ value: l.id, label: l.name }))}
          selected={filter.levelNameIds}
          onChange={(v) => set('levelNameIds', v)}
        />
      )}
      <MultiSelect
        label={tagsLabel}
        options={(tagOptions ?? data.tags)
          .map((t) => ({ value: t.id, label: tagLabel(t, data.categoryById) }))
          .sort((a, b) => a.label.localeCompare(b.label))}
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
