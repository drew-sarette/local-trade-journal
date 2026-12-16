/**
 * React hooks for reading the database.
 * useLiveQuery re-runs the query and re-renders whenever the underlying tables change,
 * so pages stay up to date after imports and edits without manual refreshing.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { db } from '../db/schema';
import { getAllSettings, setSetting, SETTING_DEFAULTS, type Settings } from '../db/settings';
import { filterToParams, paramsToFilter, type TradeFilter } from '../domain/filters';
import { buildTradeRows, type TradeRow, type Unit } from '../domain/tradeRows';
import type { ContractSpec, DayLevel, Grade, LevelName, Setup, Tag, TagCategory } from '../domain/types';

export function useSettings(): Settings {
  return useLiveQuery(() => getAllSettings(db), [], SETTING_DEFAULTS);
}

/** Points or dollars for P&L and MAE/MFE (a saved setting), plus a setter. */
export function useUnit(): [Unit, (unit: Unit) => void] {
  const settings = useSettings();
  return [settings.amountUnit, (unit) => void setSetting(db, 'amountUnit', unit)];
}

/** Everything needed to show and filter trades. */
export interface JournalData {
  rows: TradeRow[];
  specs: ContractSpec[];
  setups: Setup[];
  grades: Grade[];
  tags: Tag[];
  tagCategories: TagCategory[];
  levelNames: LevelName[];
  dayLevels: DayLevel[];
  setupById: Map<string, Setup>;
  gradeById: Map<string, Grade>;
  tagById: Map<string, Tag>;
  categoryById: Map<string, TagCategory>;
  levelNameById: Map<string, LevelName>;
}

const alive = <T extends { deleted: boolean }>(items: T[]) => items.filter((i) => !i.deleted);
const byId = <T extends { id: string }>(items: T[]) => new Map(items.map((i) => [i.id, i]));

/** Loads trades + journals + lookup lists. Undefined while loading. */
export function useJournalData(): JournalData | undefined {
  return useLiveQuery(async () => {
    const [trades, journals, specs, setups, grades, tags, tagCategories, levelNames, dayLevels] = await Promise.all([
      db.trades.toArray(),
      db.tradeJournals.toArray(),
      db.contractSpecs.toArray().then(alive),
      db.setups.toArray().then(alive),
      db.grades.orderBy('sortOrder').toArray().then(alive),
      db.tags.toArray().then(alive),
      db.tagCategories.toArray().then(alive),
      db.levelNames.toArray().then(alive),
      db.dayLevels.toArray().then(alive),
    ]);
    const pointValues = new Map(specs.map((s) => [s.root, s.pointValue]));
    return {
      rows: buildTradeRows(trades, journals, pointValues, dayLevels),
      specs,
      setups,
      grades,
      tags,
      tagCategories,
      levelNames,
      dayLevels,
      setupById: byId(setups),
      gradeById: byId(grades),
      tagById: byId(tags),
      categoryById: byId(tagCategories),
      levelNameById: byId(levelNames),
    };
  }, []);
}

/** The trade filter stored in the URL query string, plus a setter that updates the URL. */
export function useTradeFilter(): [TradeFilter, (f: TradeFilter) => void] {
  const [params, setParams] = useSearchParams();
  const filter = useMemo(() => paramsToFilter(params), [params]);
  const setFilter = (f: TradeFilter) => setParams((prev) => filterToParams(f, new URLSearchParams(prev)), { replace: true });
  return [filter, setFilter];
}
