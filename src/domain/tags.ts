/** Tag text parsing and colors. Pure. */

/** Colors for new tags/categories (readable in light and dark mode). */
export const TAG_PALETTE = ['#2f6fde', '#16803c', '#c4322b', '#b7791f', '#7c3aed', '#0e7490', '#be185d', '#4d7c0f', '#c2410c', '#475569'];

/**
 * "mistake: chased" → { category: "mistake", name: "chased" }
 * "trend day"       → { category: null, name: "trend day" }
 * Only the first ":" splits, and extra spaces are trimmed. Returns null for empty input.
 */
export function parseTagInput(text: string): { category: string | null; name: string } | null {
  const i = text.indexOf(':');
  const category = i >= 0 ? text.slice(0, i).trim().replace(/\s+/g, ' ') : '';
  const name = (i >= 0 ? text.slice(i + 1) : text).trim().replace(/\s+/g, ' ');
  if (!name) return null;
  return { category: category || null, name };
}

/** A stable palette color for a name (same name → same color). */
export function colorForName(name: string): string {
  let hash = 0;
  for (const ch of name.toLowerCase()) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return TAG_PALETTE[hash % TAG_PALETTE.length];
}

/** Case-insensitive name comparison. */
export const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** The starter tag categories of a new journal, each with its color, the kind of its tags, and its tags. */
export const DEFAULT_TAG_CATEGORIES: { name: string; color: string; kind: 'trade' | 'day'; tags: string[] }[] = [
  { name: 'emotion', color: '#26ed32', kind: 'trade', tags: ['FOMO', 'desperate', 'shame', 'unstoppable'] },
  { name: 'entry', color: '#2e2cc4', kind: 'trade', tags: ['confirmation', 'front-run', 'touch'] },
  { name: 'sleep', color: '#2bffe2', kind: 'day', tags: ['good', 'bad'] },
  { name: 'open', color: '#4e5a58', kind: 'day', tags: ['apdv', 'bpdv', 'ipdv'] },
  { name: 'gex', color: '#7c3aed', kind: 'day', tags: ['positive', 'negative'] },
];
