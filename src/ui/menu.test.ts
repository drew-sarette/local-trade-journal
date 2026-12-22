import { describe, expect, it } from 'vitest';
import { findInMenu, hereOf } from './menu';

/** "Group › Page" (or "Page") for a URL, as the breadcrumbs show it. */
const where = (url: string) => {
  const found = findInMenu(hereOf(url));
  return found ? [found.group?.label, found.page.label].filter(Boolean).join(' › ') : null;
};

describe('findInMenu', () => {
  it('places every page under its menu item', () => {
    expect(where('/dashboard')).toBe('Dashboard');
    expect(where('/trades')).toBe('Trades › All trades');
    expect(where('/trades?dir=long')).toBe('Trades › All trades');
    expect(where('/trades?review=unreviewed')).toBe('Trades › To review');
    expect(where('/trades/new')).toBe('Trades › Log a trade');
    expect(where('/days')).toBe('Days');
    expect(where('/days?month=2026-12')).toBe('Days');
    expect(where('/stats?dir=short')).toBe('Stats › Trade stats');
    expect(where('/days/stats')).toBe('Stats › Day stats');
    expect(where('/import')).toBe('Import › Fills');
    expect(where('/import/bars')).toBe('Import › Price bars (MAE/MFE)');
    expect(where('/settings/playbooks')).toBe('Settings');
  });

  it('puts pages below a list under that list', () => {
    expect(where('/trades/abc')).toBe('Trades › All trades');
    expect(where('/days/2026-12-10')).toBe('Days');
  });
});
