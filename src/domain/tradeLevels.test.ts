import { describe, expect, it } from 'vitest';
import { levelNameIndex, tradeLevelNameIds } from './tradeRows';
import type { DayLevel, TradeJournal } from './types';

const dayLevel = (id: string, levelNameId: string, deleted = false) => ({ id, levelNameId, deleted, date: '2026-12-08' }) as DayLevel;
const index = levelNameIndex([dayLevel('d1', 'PDH'), dayLevel('d2', 'VWAP'), dayLevel('d3', 'PDH'), dayLevel('d4', 'ONL', true)]);

describe('tradeLevelNameIds', () => {
  it('uses the level names stored on the trade', () => {
    expect(tradeLevelNameIds({ levelNameIds: ['VWAP'], levelIds: ['d1'] } as TradeJournal, index)).toEqual(['VWAP']);
  });

  it('older entries: the names of the linked day levels, once each, skipping deleted ones', () => {
    expect(tradeLevelNameIds({ levelIds: ['d1', 'd2', 'd3', 'd4', 'gone'] } as TradeJournal, index)).toEqual(['PDH', 'VWAP']);
  });

  it('an empty list on the trade wins over older links', () => {
    expect(tradeLevelNameIds({ levelNameIds: [], levelIds: ['d1'] } as unknown as TradeJournal, index)).toEqual([]);
  });

  it('no journal: no levels', () => {
    expect(tradeLevelNameIds(null, index)).toEqual([]);
  });
});
