/**
 * React hooks for reading the database.
 * useLiveQuery re-runs the query and re-renders whenever the underlying tables change,
 * so pages stay up to date after imports and edits without manual refreshing.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useContext, useMemo } from 'react';
import { useSearchParams } from 'react-router';
import type { DayIndex } from '../db/days';
import { db } from '../db/schema';
import { DayIndexContext, JournalDataContext } from './JournalDataProvider';
import { getAllSettings, setSetting, SETTING_DEFAULTS, type Settings } from '../db/settings';
import { filterToParams, paramsToFilter, type TradeFilter } from '../domain/filters';
import type { TradeRow, Unit } from '../domain/tradeRows';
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

/** Trades + journals + lookup lists, loaded once for the whole app (see JournalDataProvider). Undefined while loading. */
export function useJournalData(): JournalData | undefined {
  return useContext(JournalDataContext);
}

/** The day records (by date, reviewed, tags, dates with content), loaded once for the whole app. Undefined while loading. */
export function useDayIndex(): DayIndex | undefined {
  return useContext(DayIndexContext);
}

/** The trade filter stored in the URL query string, plus a setter that updates the URL. */
export function useTradeFilter(): [TradeFilter, (f: TradeFilter) => void] {
  const [params, setParams] = useSearchParams();
  const filter = useMemo(() => paramsToFilter(params), [params]);
  const setFilter = (f: TradeFilter) => setParams((prev) => filterToParams(f, new URLSearchParams(prev)), { replace: true });
  return [filter, setFilter];
}
