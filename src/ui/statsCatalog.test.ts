import { describe, expect, it } from 'vitest';
import { SETTING_DEFAULTS } from '../db/settings';
import { helpFor, STAT_BY_ID, STATS } from './statsCatalog';

describe('statsCatalog', () => {
  it('has unique ids', () => {
    expect(new Set(STATS.map((s) => s.id)).size).toBe(STATS.length);
  });
  it('hides only real stats by default, and keeps the summary shown', () => {
    for (const id of SETTING_DEFAULTS.statsHidden) expect(STAT_BY_ID.has(id), id).toBe(true);
    const shown = STATS.filter((s) => !SETTING_DEFAULTS.statsHidden.includes(s.id)).map((s) => s.id);
    expect(shown).toEqual(['net', 'winRate', 'payoff', 'expectancy', 'maxDrawdown', 'scorecard', 'afterStreak', 'highlights', 'processGrid', 'processSkipped', 'processByPlaybook', 'processOverTime', 'equity', 'byTag', 'scatter', 'byPlaybook', 'byHour']);
  });
  it('explains the breakdown table columns', () => {
    for (const id of ['trades', 'winRate', 'net', 'expectancy', 'profitFactor', 'avgWin', 'avgLoss']) expect(helpFor(id).text).toBeTruthy();
  });
});
