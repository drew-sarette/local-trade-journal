/**
 * Loads the journal data ONCE for the whole app and shares it with every page
 * (useJournalData / useDayIndex in hooks.ts). Before, each page loaded and rebuilt
 * everything when it opened; now moving between pages reuses what is already loaded,
 * and the live queries refresh it whenever the tables change.
 *
 * Trades and day records are two separate queries on purpose: saving a day's notes
 * then refreshes only the small day index, not every trade row.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { createContext, type ReactNode } from 'react';
import { loadDayIndex, type DayIndex } from '../db/days';
import { db } from '../db/schema';
import { buildTradeRows } from '../domain/tradeRows';
import type { JournalData } from './hooks';

export const JournalDataContext = createContext<JournalData | undefined>(undefined);
export const DayIndexContext = createContext<DayIndex | undefined>(undefined);

const alive = <T extends { deleted: boolean }>(items: T[]) => items.filter((i) => !i.deleted);
const byId = <T extends { id: string }>(items: T[]) => new Map(items.map((i) => [i.id, i]));

async function loadJournalData(): Promise<JournalData> {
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
  const setupById = byId(setups);
  return {
    rows: buildTradeRows(trades, journals, pointValues, dayLevels, setupById),
    specs,
    setups,
    grades,
    tags,
    tagCategories,
    levelNames,
    dayLevels,
    setupById,
    gradeById: byId(grades),
    tagById: byId(tags),
    categoryById: byId(tagCategories),
    levelNameById: byId(levelNames),
  };
}

export default function JournalDataProvider({ children }: { children: ReactNode }) {
  const journal = useLiveQuery(loadJournalData, []);
  const days = useLiveQuery(() => loadDayIndex(db), []);
  return (
    <JournalDataContext.Provider value={journal}>
      <DayIndexContext.Provider value={days}>{children}</DayIndexContext.Provider>
    </JournalDataContext.Provider>
  );
}
