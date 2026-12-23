/** Settings sections for managing named lists (expense categories) and grades, and pieces shared by other list editors. */
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import {
  addGrade,
  createNamed,
  moveGrade,
  renameGrade,
  deleteNamed,
  namedUsage,
  renameNamed,
  type ListTable,
  type NamedListTable,
} from '../../db/lists';
import { db } from '../../db/schema';

/** A text box that saves on blur/Enter; reverts and shows the error if saving fails. */
export function InlineRename({ value, onSave }: { value: string; onSave: (v: string) => Promise<void> }) {
  const [text, setText] = useState(value);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setText(value), [value]); // show renames made elsewhere
  async function commit() {
    if (text.trim() === value) return setText(value);
    try {
      await onSave(text);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setText(value);
    }
  }
  return (
    <span className="row">
      <input
        type="text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => void commit()}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
      {error && <span className="loss small">{error}</span>}
    </span>
  );
}

/** Add box: type a name and press Enter. */
export function AddBox({ placeholder, onAdd }: { placeholder: string; onAdd: (name: string) => Promise<unknown> }) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  async function add() {
    if (!text.trim()) return;
    try {
      await onAdd(text);
      setText('');
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }
  return (
    <div className="row">
      <input type="text" value={text} placeholder={placeholder} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void add()} />
      <button type="button" onClick={() => void add()}>
        Add
      </button>
      {error && <span className="loss small">{error}</span>}
    </div>
  );
}

/** What points to each named list, for the delete question: "3 trades are marked with it". */
const USED_BY: Record<ListTable, [one: string, many: string, verb: string]> = {
  levelNames: ['1 trade is', 'trades are', 'marked with'],
  playbooks: ['1 trade uses', 'trades use', ''],
  expenseCategories: ['1 expense is', 'expenses are', 'in'],
  grades: ['1 trade has', 'trades have', ''],
  tags: ['1 trade or day has', 'trades and days have', ''],
};

/**
 * Ask, then delete an item of a named list. Says how many trades or expenses have it: they keep
 * it until changed, and adding the same name again brings it back.
 */
export async function confirmDeleteNamed(table: ListTable, item: { id: string; name: string }, listName: string): Promise<void> {
  const used = await namedUsage(db, table, item.id);
  const [one, many, verb] = USED_BY[table];
  const who = used === 1 ? one : `${used} ${many}`;
  const keeps = used ? ` ${who}${verb ? ` ${verb}` : ''} it and will keep it until you change ${used === 1 ? 'it' : 'them'}.` : '';
  if (confirm(`Delete "${item.name}" from your ${listName}?${keeps}`)) await deleteNamed(db, table, item.id);
}

/** A named list (expense categories): rename inline, delete, add. */
export function NamedListManager({ table, title, help, listName }: { table: NamedListTable; title: string; help: string; listName: string }) {
  const items = useLiveQuery(async () => (await db[table].toArray()).filter((x) => !x.deleted).sort((a, b) => a.name.localeCompare(b.name)), [table]);
  if (!items) return null;

  return (
    <section className="card stack-tight">
      <h2>{title}</h2>
      <p className="muted small">{help}</p>
      {items.length === 0 && <p className="muted small">None yet.</p>}
      {items.map((x) => (
        <div key={x.id} className="row">
          <InlineRename value={x.name} onSave={(name) => renameNamed(db, table, x.id, name)} />
          <button type="button" className="link" onClick={() => void confirmDeleteNamed(table, x, listName)}>
            Delete
          </button>
        </div>
      ))}
      <AddBox placeholder="New name" onAdd={(name) => createNamed(db, table, name)} />
    </section>
  );
}

/** Grade scale: best first. Rename, reorder, add, delete. */
export function GradeManager() {
  const grades = useLiveQuery(async () => (await db.grades.orderBy('sortOrder').toArray()).filter((g) => !g.deleted), []);
  if (!grades) return null;

  return (
    <section className="card stack-tight">
      <h2>Grades</h2>
      <p className="muted small">
        Best grade first. The order is used when sorting trades by grade. Deleting a grade takes it off the scale, but trades that
        have it keep it until you change them; adding the same grade again brings it back.
      </p>
      {grades.map((g, i) => (
        <div key={g.id} className="row">
          <InlineRename value={g.label} onSave={(label) => renameGrade(db, g.id, label)} />
          <button type="button" className="link" disabled={i === 0} onClick={() => void moveGrade(db, g.id, -1)} title="Move up">
            ▲
          </button>
          <button type="button" className="link" disabled={i === grades.length - 1} onClick={() => void moveGrade(db, g.id, 1)} title="Move down">
            ▼
          </button>
          <button type="button" className="link" onClick={() => void confirmDeleteNamed('grades', { id: g.id, name: g.label }, 'grades')}>
            Delete
          </button>
        </div>
      ))}
      <AddBox placeholder="New grade" onAdd={(label) => addGrade(db, label)} />
    </section>
  );
}
