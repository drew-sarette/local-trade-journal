/** Checkboxes for which stats the Stats page shows (the `statsHidden` setting). */
import { setSetting, SETTING_DEFAULTS } from '../../db/settings';
import { db } from '../../db/schema';
import { GROUP_TITLES, STATS, type StatGroup } from '../statsCatalog';
import { useSettings } from '../hooks';

export default function StatsDisplaySettings() {
  const hidden = new Set(useSettings().statsHidden);
  const save = (next: Set<string>) => void setSetting(db, 'statsHidden', [...next]);
  const toggle = (id: string, show: boolean) => {
    const next = new Set(hidden);
    if (show) next.delete(id);
    else next.add(id);
    save(next);
  };

  return (
    <div className="stats-choices">
      {(Object.keys(GROUP_TITLES) as StatGroup[]).map((group) => {
        const items = STATS.filter((s) => s.group === group);
        const allShown = items.every((s) => !hidden.has(s.id));
        return (
          <fieldset key={group}>
            <legend>
              {GROUP_TITLES[group]}{' '}
              <button
                type="button"
                className="link small"
                onClick={() => {
                  const next = new Set(hidden);
                  for (const s of items) {
                    if (allShown) next.add(s.id);
                    else next.delete(s.id);
                  }
                  save(next);
                }}
              >
                {allShown ? 'hide all' : 'show all'}
              </button>
            </legend>
            {items.map((s) => (
              <label key={s.id} className="row check">
                <input type="checkbox" checked={!hidden.has(s.id)} onChange={(e) => toggle(s.id, e.target.checked)} />
                {s.title}
              </label>
            ))}
          </fieldset>
        );
      })}
      <button type="button" className="link small reset-stats" onClick={() => save(new Set(SETTING_DEFAULTS.statsHidden))}>
        Reset to defaults
      </button>
    </div>
  );
}

/** The same choices as a Settings card. */
export function StatsDisplaySection() {
  return (
    <section className="card stack-tight">
      <h2>Trade stats page</h2>
      <p className="muted small">Choose what the Trade stats page shows. Hidden stats are still calculated; nothing is lost.</p>
      <StatsDisplaySettings />
    </section>
  );
}
