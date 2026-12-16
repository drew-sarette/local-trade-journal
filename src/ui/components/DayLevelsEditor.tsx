/**
 * Shows and edits the key levels of one day, sorted by price (highest first).
 * With `selection`, each level gets a checkbox and its distance from the trade's entry.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { addDayLevel, createNamed, deleteDayLevel, updateDayLevel } from '../../db/lists';
import { db } from '../../db/schema';
import { describeDistance, levelDistance } from '../../domain/levels';
import { formatPrice } from '../format';
import { NumberField } from './fields';
import QuickAddSelect from './QuickAddSelect';

interface Props {
  date: string;
  selection?: {
    avgEntry: number;
    selectedIds: string[];
    onChange: (ids: string[]) => void;
  };
}

export default function DayLevelsEditor({ date, selection }: Props) {
  const data = useLiveQuery(async () => {
    const [levels, names] = await Promise.all([db.dayLevels.where('date').equals(date).toArray(), db.levelNames.toArray()]);
    return {
      levels: levels.filter((l) => !l.deleted).sort((a, b) => b.price - a.price),
      names: names.filter((n) => !n.deleted),
    };
  }, [date]);

  const [newNameId, setNewNameId] = useState<string | null>(null);
  const [newPrice, setNewPrice] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (!data) return null;
  const nameOf = (id: string) => data.names.find((n) => n.id === id)?.name ?? '?';
  const pickable = data.names.filter((n) => !n.archived).sort((a, b) => a.name.localeCompare(b.name));

  async function add() {
    const price = Number(newPrice);
    if (!newNameId || newPrice.trim() === '' || !Number.isFinite(price)) {
      setError('Choose a level name and enter a price.');
      return;
    }
    const id = await addDayLevel(db, date, newNameId, price);
    // On a trade, a level added from the trade form is probably the one it was taken at.
    if (selection) selection.onChange([...selection.selectedIds, id]);
    setNewPrice('');
    setNewNameId(null);
    setError(null);
  }

  function toggle(id: string) {
    if (!selection) return;
    const { selectedIds, onChange } = selection;
    onChange(selectedIds.includes(id) ? selectedIds.filter((x) => x !== id) : [...selectedIds, id]);
  }

  return (
    <div className="stack-tight">
      {data.levels.length === 0 && <p className="muted small">No levels for this day yet.</p>}
      {data.levels.length > 0 && (
        <table className="table compact">
          <tbody>
            {data.levels.map((l) => {
              const selected = selection?.selectedIds.includes(l.id) ?? false;
              return (
                <tr key={l.id} className={selected ? 'selected' : ''}>
                  {selection && (
                    <td>
                      <input type="checkbox" checked={selected} onChange={() => toggle(l.id)} aria-label={`Taken at ${nameOf(l.levelNameId)}`} />
                    </td>
                  )}
                  <td>{nameOf(l.levelNameId)}</td>
                  <td className="num">
                    <NumberField className="price-input" value={l.price} onSave={(v) => (v === null ? Promise.reject(new Error('Price required')) : updateDayLevel(db, l.id, { price: v }))} />
                  </td>
                  {selection && (
                    <td className="num muted" title="Entry − level, in points">
                      {describeDistance(levelDistance(selection.avgEntry, l.price))}
                    </td>
                  )}
                  <td>
                    <button
                      type="button"
                      className="link"
                      title="Delete level"
                      onClick={() => {
                        if (confirm(`Delete ${nameOf(l.levelNameId)} ${formatPrice(l.price)} from this day?`)) void deleteDayLevel(db, l.id);
                      }}
                    >
                      ✕
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      <div className="row wrap">
        <QuickAddSelect
          options={pickable.map((n) => ({ value: n.id, label: n.name }))}
          value={newNameId}
          onChange={setNewNameId}
          onCreate={(name) => createNamed(db, 'levelNames', name)}
          emptyLabel="Level…"
          newLabel="+ New level name…"
        />
        <input
          type="number"
          step="any"
          className="price-input"
          placeholder="Price"
          value={newPrice}
          onChange={(e) => setNewPrice(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void add()}
        />
        <button type="button" onClick={() => void add()}>
          Add level
        </button>
        {error && <span className="loss small">{error}</span>}
      </div>
    </div>
  );
}
