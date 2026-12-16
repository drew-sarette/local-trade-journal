/**
 * A dropdown with a "+ New…" option at the bottom. Choosing it swaps the dropdown for a
 * text box: type a name, press Enter, and the new item is created and selected.
 */
import { useState } from 'react';

const NEW = '__new__';

interface Props {
  options: { value: string; label: string }[];
  value: string | null;
  onChange: (value: string | null) => void;
  /** Create a new item and return its id. */
  onCreate: (name: string) => Promise<string>;
  emptyLabel?: string;
  newLabel?: string;
}

export default function QuickAddSelect({ options, value, onChange, onCreate, emptyLabel = '—', newLabel = '+ New…' }: Props) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function create() {
    if (!name.trim()) return setAdding(false);
    try {
      const id = await onCreate(name);
      onChange(id);
      setName('');
      setAdding(false);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  if (adding) {
    return (
      <span className="row">
        <input
          type="text"
          autoFocus
          value={name}
          placeholder="Name, then Enter"
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void create();
            if (e.key === 'Escape') setAdding(false);
          }}
        />
        <button type="button" onClick={() => void create()}>
          Add
        </button>
        <button type="button" className="link" onClick={() => setAdding(false)}>
          Cancel
        </button>
        {error && <span className="loss small">{error}</span>}
      </span>
    );
  }

  return (
    <select
      value={value ?? ''}
      onChange={(e) => {
        if (e.target.value === NEW) setAdding(true);
        else onChange(e.target.value || null);
      }}
    >
      <option value="">{emptyLabel}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
      <option value={NEW}>{newLabel}</option>
    </select>
  );
}
