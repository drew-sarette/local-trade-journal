import type { ReactNode } from 'react';
import type { Tag, TagCategory } from '../../domain/types';

/** Full display name of a tag: "category: name", or just "name" if uncategorized. */
export function tagLabel(tag: Tag, categoryById: Map<string, TagCategory>): string {
  const category = tag.categoryId ? categoryById.get(tag.categoryId) : undefined;
  return category ? `${category.name}: ${tag.name}` : tag.name;
}

/** A chip in a color (border, and a light fill of it): tags and levels. */
/** `deleted`: no longer on its list (a deleted level still on a trade): dashed and faded. */
export function ColorChip({ color, deleted = false, children }: { color: string; deleted?: boolean; children: ReactNode }) {
  return (
    <span className={deleted ? 'chip chip-deleted' : 'chip'} style={{ borderColor: color, background: `${color}22` }}>
      {children}
    </span>
  );
}

/** A tag's chip. A deleted tag (still on a trade or day) is dashed and struck through. */
export default function TagChip({ tag, categoryById }: { tag: Tag; categoryById: Map<string, TagCategory> }) {
  const chip = (
    <ColorChip color={tag.color} deleted={tag.deleted}>
      {tagLabel(tag, categoryById)}
    </ColorChip>
  );
  return tag.deleted ? <span title="Deleted from your tags (Settings → Tags). Kept here until you remove it.">{chip}</span> : chip;
}
