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
import type { ContractSpec, Grade, LevelGroup, LevelName, Playbook, Tag, TagCategory } from '../domain/types';

export function useSettings(): Settings {
  return useLiveQuery(() => getAllSettings(db), [], SETTING_DEFAULTS);
}

/** Points or dollars for P&L and MAE/MFE (a saved setting), plus a setter. */
export function useUnit(): [Unit, (unit: Unit) => void] {
  const settings = useSettings();
  return [settings.amountUnit, (unit) => void setSetting(db, 'amountUnit', unit)];
}

/** The accounts chosen in the top bar (empty = all), plus a setter. Saved on this device only. */
export function useAccountFilter(): [string[], (accounts: string[]) => void] {
  const settings = useSettings();
  return [settings.accountFilter, (accounts) => void setSetting(db, 'accountFilter', accounts)];
}

/** Everything needed to show and filter trades. */
export interface JournalData {
  /** The trades of the accounts chosen in the top bar (all accounts if none are chosen). */
  rows: TradeRow[];
  /** Every trade, of every account: for lists of accounts, not for showing trades. */
  allRows: TradeRow[];
  /** The accounts that have trades, sorted ("" = trades without an account). */
  accounts: string[];
  /** The accounts chosen in the top bar that have trades; empty = all. */
  accountFilter: string[];
  specs: ContractSpec[];
  playbooks: Playbook[];
  grades: Grade[];
  tags: Tag[];
  tagCategories: TagCategory[];
  levelNames: LevelName[];
  levelGroups: LevelGroup[];
  /** Every playbook, deleted ones too (a trade can still use a deleted playbook). */
  playbookById: Map<string, Playbook>;
  /** Every grade, deleted ones too (a trade can still have a deleted grade). */
  gradeById: Map<string, Grade>;
  /** Every tag, deleted ones too (trades and days can still have a deleted tag). */
  tagById: Map<string, Tag>;
  categoryById: Map<string, TagCategory>;
  /** Every level, deleted ones included (a trade can still be marked with a deleted level). */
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

/**
 * The page's URL query string, plus a setter that changes only the given keys (null removes
 * one) and keeps the rest. Used for view state kept in the address (?view=list, ?sort=pnl),
 * so Back and bookmarks return to it. Replaces the history entry instead of adding one.
 */
export function useUrlParams(): [URLSearchParams, (patch: Record<string, string | null>) => void] {
  const [params, setParams] = useSearchParams();
  const update = (patch: Record<string, string | null>) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(patch)) {
          if (value === null) next.delete(key);
          else next.set(key, value);
        }
        return next;
      },
      { replace: true },
    );
  return [params, update];
}

/** The trade filter stored in the URL query string, plus a setter that updates the URL. */
export function useTradeFilter(): [TradeFilter, (f: TradeFilter) => void] {
  const [params, setParams] = useSearchParams();
  // Keyed on the filter's own query string, so the filter stays the same object when other
  // parts of the URL change (sort, view, period). Pages cache their calculations on it.
  const key = filterToParams(paramsToFilter(params)).toString();
  const filter = useMemo(() => paramsToFilter(new URLSearchParams(key)), [key]);
  const setFilter = (f: TradeFilter) => setParams((prev) => filterToParams(f, new URLSearchParams(prev)), { replace: true });
  return [filter, setFilter];
}
