import type { Tag, TagCategory } from '../../domain/types';

/** Full display name of a tag: "category: name", or just "name" if uncategorized. */
export function tagLabel(tag: Tag, categoryById: Map<string, TagCategory>): string {
  const category = tag.categoryId ? categoryById.get(tag.categoryId) : undefined;
  return category ? `${category.name}: ${tag.name}` : tag.name;
}

export default function TagChip({ tag, categoryById }: { tag: Tag; categoryById: Map<string, TagCategory> }) {
  return (
    <span className="chip" style={{ borderColor: tag.color, background: `${tag.color}22` }}>
      {tagLabel(tag, categoryById)}
    </span>
  );
}
