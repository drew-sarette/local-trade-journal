import type { ReactNode } from 'react';
import type { Tag, TagCategory } from '../../domain/types';

/** Full display name of a tag: "category: name", or just "name" if uncategorized. */
export function tagLabel(tag: Tag, categoryById: Map<string, TagCategory>): string {
  const category = tag.categoryId ? categoryById.get(tag.categoryId) : undefined;
  return category ? `${category.name}: ${tag.name}` : tag.name;
}

/** A chip in a color (border, and a light fill of it): tags and levels. */
export function ColorChip({ color, children }: { color: string; children: ReactNode }) {
  return (
    <span className="chip" style={{ borderColor: color, background: `${color}22` }}>
      {children}
    </span>
  );
}

export default function TagChip({ tag, categoryById }: { tag: Tag; categoryById: Map<string, TagCategory> }) {
  return <ColorChip color={tag.color}>{tagLabel(tag, categoryById)}</ColorChip>;
}
