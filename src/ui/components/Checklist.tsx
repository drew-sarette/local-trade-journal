/**
 * Checklists, shared by the day checklist and playbook checklists:
 * - Checklist: tick the items on a day or trade entry.
 * - ChecklistEditor: add, rename, reorder and remove the items, in Settings.
 *
 * Ticks are saved with the item's wording at the time, so an item that was since removed
 * still shows where it was ticked.
 */
import type { ReactNode } from 'react';
import type { ChecklistItem } from '../../domain/types';
import { AddBox, InlineRename } from './ListManagers';

interface ChecklistProps {
  title: string;
  /** The checklist's items, in order. */
  items: ChecklistItem[];
  /** The items ticked on this entry. */
  ticked: ChecklistItem[];
  onToggle: (item: ChecklistItem, checked: boolean) => void;
  /** Shown at the right of the title, e.g. an Edit link. */
  action?: ReactNode;
  /** Shown when there are no items. */
  emptyText: string;
}

export function Checklist({ title, items, ticked, onToggle, action, emptyText }: ChecklistProps) {
  const tickedIds = new Set(ticked.map((c) => c.id));
  const removed = ticked.filter((c) => !items.some((i) => i.id === c.id));
  const done = items.filter((i) => tickedIds.has(i.id)).length;

  return (
    <div className="stack-tight">
      <div className="row spread">
        <span>
          {title}{' '}
          {items.length > 0 && (
            <span className={done === items.length ? 'win' : 'muted'}>
              {done}/{items.length}
            </span>
          )}
        </span>
        {action}
      </div>
      {items.length === 0 && removed.length === 0 && <p className="muted small">{emptyText}</p>}
      <ul className="checklist">
        {items.map((item) => (
          <ChecklistRow key={item.id} item={item} checked={tickedIds.has(item.id)} onToggle={onToggle} />
        ))}
        {removed.map((item) => (
          <ChecklistRow key={item.id} item={item} checked removed onToggle={onToggle} />
        ))}
      </ul>
    </div>
  );
}

interface RowProps {
  item: ChecklistItem;
  checked: boolean;
  removed?: boolean;
  onToggle: (item: ChecklistItem, checked: boolean) => void;
}

function ChecklistRow({ item, checked, removed = false, onToggle }: RowProps) {
  return (
    <li>
      <label className={`checklist-item${checked ? ' is-checked' : ''}`}>
        <input type="checkbox" checked={checked} onChange={(e) => onToggle(item, e.target.checked)} />
        <span>{item.label}</span>
        {removed && <span className="muted small">(no longer on the checklist)</span>}
      </label>
    </li>
  );
}

interface EditorProps {
  items: ChecklistItem[];
  /** Apply a change to the latest saved list (not this render's copy), so quick edits can't undo each other. */
  save: (change: (list: ChecklistItem[]) => ChecklistItem[]) => Promise<void>;
  placeholder: string;
}

/** Add, rename, reorder and remove checklist items. */
export function ChecklistEditor({ items, save, placeholder }: EditorProps) {
  function move(id: string, by: number) {
    void save((list) => {
      const i = list.findIndex((x) => x.id === id);
      const j = i + by;
      if (i < 0 || j < 0 || j >= list.length) return list;
      const next = [...list];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  }

  return (
    <div className="stack-tight">
      {items.length === 0 && <p className="muted small">No items.</p>}
      {items.map((item, i) => (
        <div key={item.id} className="row">
          <InlineRename
            value={item.label}
            onSave={async (raw) => {
              const label = raw.trim();
              if (!label) throw new Error('Item cannot be empty.');
              await save((list) => list.map((x) => (x.id === item.id ? { ...x, label } : x)));
            }}
          />
          <button type="button" disabled={i === 0} onClick={() => move(item.id, -1)} title="Move up">
            ↑
          </button>
          <button type="button" disabled={i === items.length - 1} onClick={() => move(item.id, 1)} title="Move down">
            ↓
          </button>
          <button
            type="button"
            className="link"
            onClick={() => confirm(`Remove “${item.label}” from the checklist?`) && void save((list) => list.filter((x) => x.id !== item.id))}
          >
            Remove
          </button>
        </div>
      ))}
      <AddBox
        placeholder={placeholder}
        onAdd={async (raw) => {
          const label = raw.trim();
          if (label) await save((list) => [...list, { id: crypto.randomUUID(), label }]);
        }}
      />
    </div>
  );
}
