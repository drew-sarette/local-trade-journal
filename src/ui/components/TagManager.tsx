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
import type { Tag, TagCategory } from '../../domain/types';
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

  const categoryById = new Map(data.categories.map((c) => [c.id, c]));
  const groups: { category: TagCategory | null; tags: Tag[] }[] = [
    ...data.categories.map((c) => ({ category: c, tags: data.tags.filter((t) => t.categoryId === c.id) })),
    { category: null, tags: data.tags.filter((t) => t.categoryId === null) },
  ];
  const allLabels = data.tags
    .map((t) => ({ id: t.id, label: tagLabel(t, categoryById) }))
    .sort((a, b) => a.label.localeCompare(b.label));

  return (
    <section className="card stack-tight tag-manager">
      <h2>Tags</h2>
      <p className="muted small">
        Type <code>category: name</code> to put a tag in a category (e.g. <code>mistake: chased</code>). Renaming,
        recoloring and merging update every trade and day. Changing a category's color recolors all its tags.
      </p>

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
                    if (confirm(`Delete category "${category.name}"? Its tags are kept, without a category.`)) void deleteCategory(db, category.id);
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
            <TagRow key={tag.id} tag={tag} label={tagLabel(tag, categoryById)} usage={data.usage.get(tag.id)} others={allLabels.filter((o) => o.id !== tag.id)} />
          ))}
        </div>
      ))}

      {data.tags.length === 0 && <p className="muted small">No tags yet.</p>}
      <AddBox placeholder="New tag, e.g. emotion: FOMO" onAdd={(text) => findOrCreateTag(db, text)} />
    </section>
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
  const used = usage ? `${usage.trades} trade${usage.trades === 1 ? '' : 's'}${usage.days ? ` · ${usage.days} day${usage.days === 1 ? '' : 's'}` : ''}` : 'unused';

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
          if (confirm(`Delete tag "${label}"? It will be removed from ${used === 'unused' ? 'nothing' : used}.`)) void deleteTag(db, tag.id);
        }}
      >
        Delete
      </button>
    </div>
  );
}
