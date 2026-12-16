/**
 * Shows and edits the key levels of one day (names only, e.g. "PDH", "VWAP").
 * Picking a name from the dropdown adds it to the day.
 * With `selection` (on a trade), each level gets a checkbox: "the trade was taken here".
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { addDayLevel, createNamed, deleteDayLevel } from '../../db/lists';
import { db } from '../../db/schema';
import QuickAddSelect from './QuickAddSelect';

interface Props {
  date: string;
  selection?: {
    selectedIds: string[];
    onChange: (ids: string[]) => void;
  };
}

export default function DayLevelsEditor({ date, selection }: Props) {
  const data = useLiveQuery(async () => {
    const [levels, names] = await Promise.all([db.dayLevels.where('date').equals(date).toArray(), db.levelNames.toArray()]);
    return { levels: levels.filter((l) => !l.deleted), names: names.filter((n) => !n.deleted) };
  }, [date]);

  if (!data) return null;
  const nameOf = (id: string) => data.names.find((n) => n.id === id)?.name ?? '?';
  const levels = [...data.levels].sort((a, b) => nameOf(a.levelNameId).localeCompare(nameOf(b.levelNameId)));
  // Offer names that are not archived and not already on this day.
  const onDay = new Set(levels.map((l) => l.levelNameId));
  const pickable = data.names.filter((n) => !n.archived && !onDay.has(n.id)).sort((a, b) => a.name.localeCompare(b.name));

  async function add(levelNameId: string | null) {
    if (!levelNameId) return;
    const id = await addDayLevel(db, date, levelNameId);
    // On a trade, a level added from the trade form is probably the one it was taken at.
    if (selection && !selection.selectedIds.includes(id)) selection.onChange([...selection.selectedIds, id]);
  }

  function toggle(id: string) {
    if (!selection) return;
    const { selectedIds, onChange } = selection;
    onChange(selectedIds.includes(id) ? selectedIds.filter((x) => x !== id) : [...selectedIds, id]);
  }

  return (
    <div className="stack-tight">
      {levels.length === 0 && <p className="muted small">No levels for this day yet.</p>}
      {levels.length > 0 && (
        <div className="level-list">
          {levels.map((l) => {
            const selected = selection?.selectedIds.includes(l.id) ?? false;
            return (
              <span key={l.id} className={`level ${selected ? 'selected' : ''}`}>
                {selection ? (
                  <label className="row">
                    <input type="checkbox" checked={selected} onChange={() => toggle(l.id)} />
                    {nameOf(l.levelNameId)}
                  </label>
                ) : (
                  nameOf(l.levelNameId)
                )}
                <button
                  type="button"
                  className="link"
                  title="Remove from this day"
                  onClick={() => {
                    if (confirm(`Remove ${nameOf(l.levelNameId)} from this day? Trades on this day will no longer be linked to it.`))
                      void deleteDayLevel(db, l.id);
                  }}
                >
                  ✕
                </button>
              </span>
            );
          })}
        </div>
      )}

      <div className="row">
        <QuickAddSelect
          options={pickable.map((n) => ({ value: n.id, label: n.name }))}
          value={null}
          onChange={(id) => void add(id)}
          onCreate={(name) => createNamed(db, 'levelNames', name)}
          emptyLabel="Add level…"
          newLabel="+ New level name…"
        />
      </div>
    </div>
  );
}
