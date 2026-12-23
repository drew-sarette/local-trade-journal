/** Settings section: manage tags and tag categories. */
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db } from '../../db/schema';
import {
  deleteCategory,
  deleteTag,
  findOrCreateTag,
  mergeTags,
  recolorCategory,
  recolorTag,
  renameCategory,
  renameTag,
  tagUsage,
} from '../../db/tags';
import type { Tag, TagCategory, TagKind } from '../../domain/types';
import { AddBox, InlineRename } from './ListManagers';
import { tagLabel } from './TagChip';

export default function TagManager() {
  const data = useLiveQuery(async () => {
    const [tags, categories, usage] = await Promise.all([db.tags.toArray(), db.tagCategories.toArray(), tagUsage(db)]);
    return {
      tags: tags.filter((t) => !t.deleted).sort((a, b) => a.name.localeCompare(b.name)),
      categories: categories.filter((c) => !c.deleted).sort((a, b) => a.name.localeCompare(b.name)),
      usage,
    };
  }, []);
  if (!data) return null;

  return (
    <section className="card stack-tight tag-manager">
      <h2>Tags</h2>
      <p className="muted small">
        Type <code>category: name</code> to put a tag in a category (e.g. <code>mistake: chased</code>). Renaming,
        recoloring and merging update every trade and day. Deleting a tag takes it off this list, but trades and days that have it
        keep it until you change them; typing the same tag again brings it back. Changing a category's color recolors all its tags; categories
        are shared by trade and day tags.
      </p>
      <TagKindList kind="trade" {...data} />
      <TagKindList kind="day" {...data} />
    </section>
  );
}

const KIND_INFO: Record<TagKind, { title: string; help: string; placeholder: string }> = {
  trade: { title: 'Trade tags', help: 'Set on a trade.', placeholder: 'New trade tag, e.g. emotion: FOMO' },
  day: {
    title: 'Day tags',
    help: 'Set in a day journal. Every trade of the day has them too, so trades can be filtered and broken down by them.',
    placeholder: 'New day tag, e.g. sleep: tired',
  },
};

interface KindProps {
  kind: TagKind;
  tags: Tag[];
  categories: TagCategory[];
  usage: Map<string, { trades: number; days: number }>;
}

/** The trade tags or the day tags, by category. */
function TagKindList({ kind, tags: allTags, categories, usage }: KindProps) {
  const tags = allTags.filter((t) => t.kind === kind);
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const groups: { category: TagCategory | null; tags: Tag[] }[] = [
    // A category shows where it has tags; one without any tags shows under trade tags.
    ...categories
      .filter((c) => tags.some((t) => t.categoryId === c.id) || (kind === 'trade' && !allTags.some((t) => t.categoryId === c.id)))
      .map((c) => ({ category: c, tags: tags.filter((t) => t.categoryId === c.id) })),
    { category: null, tags: tags.filter((t) => t.categoryId === null) },
  ];
  // Tags can only be merged into another tag of the same kind.
  const allLabels = tags.map((t) => ({ id: t.id, label: tagLabel(t, categoryById) })).sort((a, b) => a.label.localeCompare(b.label));
  const info = KIND_INFO[kind];

  return (
    <div className="stack-tight tag-kind">
      <h3>{info.title}</h3>
      <p className="muted small">{info.help}</p>
      {groups.map(({ category, tags }) => (
        <div key={category?.id ?? 'none'} className="tag-group">
          <div className="row tag-group-header">
            {category ? (
              <>
                <input
                  type="color"
                  value={category.color}
                  title="Category color (applies to all its tags)"
                  onChange={(e) => void recolorCategory(db, category.id, e.target.value)}
                />
                <InlineRename value={category.name} onSave={(name) => renameCategory(db, category.id, name)} />
                <button
                  type="button"
                  className="link"
                  onClick={() => {
                    if (confirm(`Delete category "${category.name}"? Its trade and day tags are kept, without a category.`)) void deleteCategory(db, category.id);
                  }}
                >
                  Delete category
                </button>
              </>
            ) : (
              tags.length > 0 && <strong className="muted">Uncategorized</strong>
            )}
          </div>
          {tags.map((tag) => (
            <TagRow key={tag.id} tag={tag} label={tagLabel(tag, categoryById)} usage={usage.get(tag.id)} others={allLabels.filter((o) => o.id !== tag.id)} />
          ))}
        </div>
      ))}

      {tags.length === 0 && <p className="muted small">No {info.title.toLowerCase()} yet.</p>}
      <AddBox placeholder={info.placeholder} onAdd={(text) => findOrCreateTag(db, text, kind)} />
    </div>
  );
}

interface RowProps {
  tag: Tag;
  label: string;
  usage: { trades: number; days: number } | undefined;
  others: { id: string; label: string }[];
}

function TagRow({ tag, label, usage, others }: RowProps) {
  const [merging, setMerging] = useState(false);
  const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;
  const used = usage ? [usage.trades && count(usage.trades, 'trade'), usage.days && count(usage.days, 'day')].filter(Boolean).join(' · ') || 'unused' : 'unused';

  return (
    <div className="row tag-row">
      <input type="color" value={tag.color} title="Tag color" onChange={(e) => void recolorTag(db, tag.id, e.target.value)} />
      {/* Full "category: name" so editing can also move the tag between categories. */}
      <InlineRename value={label} onSave={(text) => renameTag(db, tag.id, text)} />
      <span className="muted small">{used}</span>
      {merging ? (
        <select
          autoFocus
          defaultValue=""
          onBlur={() => setMerging(false)}
          onChange={(e) => {
            const target = others.find((o) => o.id === e.target.value);
            if (target && confirm(`Merge "${label}" into "${target.label}"? Every trade and day tagged "${label}" gets "${target.label}" instead.`)) {
              void mergeTags(db, tag.id, target.id);
            }
            setMerging(false);
          }}
        >
          <option value="" disabled>
            Merge into…
          </option>
          {others.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      ) : (
        <button type="button" className="link" disabled={others.length === 0} onClick={() => setMerging(true)}>
          Merge
        </button>
      )}
      <button
        type="button"
        className="link"
        onClick={() => {
          const keeps = used === 'unused' ? '' : ` It's on ${used}, which keep it until you change them. Typing the tag again brings it back.`;
          if (confirm(`Delete tag "${label}"?${keeps}`)) void deleteTag(db, tag.id);
        }}
      >
        Delete
      </button>
    </div>
  );
}
