/**
 * Tag picker with autocomplete.
 * - Type to filter existing tags; ↑/↓ to move, Enter to pick.
 * - If nothing matches exactly, Enter creates the tag ("mistake: chased" creates it in a category).
 * - Backspace in an empty box removes the last tag.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db } from '../../db/schema';
import { findOrCreateTag } from '../../db/tags';
import { parseTagInput, sameName } from '../../domain/tags';
import TagChip, { tagLabel } from './TagChip';

interface Props {
  value: string[];
  onChange: (tagIds: string[]) => void;
}

const MAX_SUGGESTIONS = 8;

export default function TagInput({ value, onChange }: Props) {
  const data = useLiveQuery(async () => {
    const [tags, categories] = await Promise.all([db.tags.toArray(), db.tagCategories.toArray()]);
    return {
      tags: tags.filter((t) => !t.deleted),
      categoryById: new Map(categories.filter((c) => !c.deleted).map((c) => [c.id, c])),
    };
  }, []);
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const [error, setError] = useState<string | null>(null);

  if (!data) return null;
  const { tags, categoryById } = data;
  const tagById = new Map(tags.map((t) => [t.id, t]));

  // Suggestions: unselected tags whose "category: name" contains the text; prefix matches first.
  const query = text.trim().toLowerCase();
  const matches = tags
    .filter((t) => !value.includes(t.id))
    .map((t) => ({ tag: t, label: tagLabel(t, categoryById) }))
    .filter((m) => m.label.toLowerCase().includes(query) || m.tag.name.toLowerCase().includes(query))
    .sort((a, b) => {
      const ap = a.tag.name.toLowerCase().startsWith(query) || a.label.toLowerCase().startsWith(query) ? 0 : 1;
      const bp = b.tag.name.toLowerCase().startsWith(query) || b.label.toLowerCase().startsWith(query) ? 0 : 1;
      return ap - bp || a.label.localeCompare(b.label);
    })
    .slice(0, MAX_SUGGESTIONS);

  // Offer "Create" unless the typed text is exactly an existing tag.
  const parsed = parseTagInput(text);
  const exact =
    parsed &&
    tags.find((t) => {
      const catName = t.categoryId ? (categoryById.get(t.categoryId)?.name ?? null) : null;
      const sameCategory =
        parsed.category === null ? catName === null : catName !== null && sameName(catName, parsed.category);
      return sameCategory && sameName(t.name, parsed.name);
    });
  const options: ({ kind: 'tag'; id: string; label: string } | { kind: 'create'; label: string })[] = [
    ...matches.map((m) => ({ kind: 'tag' as const, id: m.tag.id, label: m.label })),
    ...(parsed && !exact ? [{ kind: 'create' as const, label: text.trim() }] : []),
  ];
  // An exact match that's already selected: nothing to add.
  if (exact && !value.includes(exact.id) && !options.some((o) => o.kind === 'tag' && o.id === exact.id)) {
    options.unshift({ kind: 'tag', id: exact.id, label: tagLabel(exact, categoryById) });
  }

  function reset() {
    setText('');
    setHighlight(0);
    setError(null);
  }

  async function pick(option: (typeof options)[number]) {
    try {
      const id = option.kind === 'tag' ? option.id : await findOrCreateTag(db, option.label);
      if (!value.includes(id)) onChange([...value, id]);
      reset();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="taginput">
      <div className="taginput-box">
        {value.map((id) => {
          const tag = tagById.get(id);
          if (!tag) return null;
          return (
            <span key={id} className="taginput-chip">
              <TagChip tag={tag} categoryById={categoryById} />
              <button type="button" className="link" aria-label="Remove tag" onClick={() => onChange(value.filter((x) => x !== id))}>
                ✕
              </button>
            </span>
          );
        })}
        <input
          type="text"
          value={text}
          placeholder={value.length ? '' : 'Add tags… (e.g. mistake: chased)'}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onChange={(e) => {
            setText(e.target.value);
            setHighlight(0);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setHighlight((h) => Math.min(h + 1, options.length - 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setHighlight((h) => Math.max(h - 1, 0));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              if (options[highlight]) void pick(options[highlight]);
            } else if (e.key === 'Backspace' && text === '' && value.length) {
              onChange(value.slice(0, -1));
            } else if (e.key === 'Escape') {
              reset();
              setOpen(false);
            }
          }}
        />
      </div>
      {open && options.length > 0 && (
        <ul className="taginput-menu">
          {options.map((o, i) => (
            <li
              key={o.kind === 'tag' ? o.id : 'create'}
              className={i === highlight ? 'active' : ''}
              // onMouseDown (not onClick) fires before the input loses focus.
              onMouseDown={(e) => {
                e.preventDefault();
                void pick(o);
              }}
              onMouseEnter={() => setHighlight(i)}
            >
              {o.kind === 'create' ? (
                <>
                  Create <strong>{o.label}</strong>
                </>
              ) : (
                o.label
              )}
            </li>
          ))}
        </ul>
      )}
      {error && <span className="loss small">{error}</span>}
    </div>
  );
}
