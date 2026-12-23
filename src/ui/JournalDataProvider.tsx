/**
 * Loads the journal data ONCE for the whole app and shares it with every page
 * (useJournalData / useDayIndex in hooks.ts). Before, each page loaded and rebuilt
 * everything when it opened; now moving between pages reuses what is already loaded,
 * and the live queries refresh it whenever the tables change.
 *
 * Trades and day records are two separate queries on purpose: saving a day's notes
 * then refreshes only the small day index, not every trade row. Trades inherit their
 * day's tags (withDayTags), redone only when day tags change.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { createContext, useMemo, type ReactNode } from 'react';
import { loadDayIndex, type DayIndex } from '../db/days';
import { db } from '../db/schema';
import { selectAccounts } from '../domain/filters';
import { buildTradeRows, withDayTags } from '../domain/tradeRows';
import { useSettings, type JournalData } from './hooks';

export const JournalDataContext = createContext<JournalData | undefined>(undefined);
export const DayIndexContext = createContext<DayIndex | undefined>(undefined);

const alive = <T extends { deleted: boolean }>(items: T[]) => items.filter((i) => !i.deleted);
const byId = <T extends { id: string }>(items: T[]) => new Map(items.map((i) => [i.id, i]));

type LoadedData = Omit<JournalData, 'allRows' | 'accounts' | 'accountFilter'>;

async function loadJournalData(): Promise<LoadedData> {
  const [trades, journals, specs, playbooks, grades, tags, tagCategories, levelNames, levelGroups] = await Promise.all([
    db.trades.toArray(),
    db.tradeJournals.toArray(),
    db.contractSpecs.toArray().then(alive),
    db.playbooks.toArray(), // deleted ones too: trades using a deleted playbook still show it
    db.grades.orderBy('sortOrder').toArray(), // deleted ones too, like tags, levels and playbooks: trades keep them
    db.tags.toArray(),
    db.tagCategories.toArray().then(alive),
    db.levelNames.toArray(), // deleted ones too: trades marked with a deleted level still show it
    db.levelGroups.toArray().then(alive),
  ]);
  const pointValues = new Map(specs.map((s) => [s.root, s.pointValue]));
  const playbookById = byId(playbooks);
  return {
    rows: buildTradeRows(trades, journals, pointValues, playbookById),
    specs,
    playbooks: alive(playbooks),
    grades: alive(grades),
    tags: alive(tags),
    tagCategories,
    levelNames: alive(levelNames),
    levelGroups,
    playbookById,
    gradeById: byId(grades),
    tagById: byId(tags),
    categoryById: byId(tagCategories),
    levelNameById: byId(levelNames),
  };
}

export default function JournalDataProvider({ children }: { children: ReactNode }) {
  const loaded = useLiveQuery(loadJournalData, []);
  const days = useLiveQuery(() => loadDayIndex(db), []);
  // Keyed on text, so saving a day's notes (a new day index) doesn't redo the rows.
  const dayTagsKey = days ? JSON.stringify([...days.tagsByDate].filter(([, ids]) => ids.length)) : '';
  const rows = useMemo(
    () => loaded && days && withDayTags(loaded.rows, days.tagsByDate),
    [loaded, dayTagsKey], // eslint-disable-line react-hooks/exhaustive-deps -- days is read through dayTagsKey
  );
  // Only the trades of the accounts chosen in the top bar, for every page. Keyed on the
  // choice's text: the settings query returns a new array each time a setting changes.
  const chosen = useSettings().accountFilter;
  const chosenKey = chosen.join('\n');
  const journal = useMemo<JournalData | undefined>(
    () => loaded && rows && { ...loaded, allRows: rows, ...selectAccounts(rows, chosen) },
    [loaded, rows, chosenKey], // eslint-disable-line react-hooks/exhaustive-deps -- chosen is read through chosenKey
  );
  return (
    <JournalDataContext.Provider value={journal}>
      <DayIndexContext.Provider value={days}>{children}</DayIndexContext.Provider>
    </JournalDataContext.Provider>
  );
}
