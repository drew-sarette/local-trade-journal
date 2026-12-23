import { describe, expect, it } from 'vitest';
import { selectAccounts } from './filters';
import type { TradeRow } from './tradeRows';

const row = (id: string, account: string) => ({ trade: { id, account } }) as unknown as TradeRow;
const rows = [row('t1', 'LIVE'), row('t2', 'SIM'), row('t3', ''), row('t4', 'LIVE')];
const ids = (r: TradeRow[]) => r.map((x) => x.trade.id);

describe('selectAccounts', () => {
  it('lists the accounts with trades, sorted', () => {
    expect(selectAccounts(rows, []).accounts).toEqual(['', 'LIVE', 'SIM']);
  });
  it('shows every trade when no account is chosen', () => {
    expect(ids(selectAccounts(rows, []).rows)).toEqual(['t1', 't2', 't3', 't4']);
  });
  it('shows only the chosen accounts, including trades without an account', () => {
    expect(ids(selectAccounts(rows, ['LIVE']).rows)).toEqual(['t1', 't4']);
    expect(ids(selectAccounts(rows, ['SIM', '']).rows)).toEqual(['t2', 't3']);
  });
  it('ignores chosen accounts that no longer have trades', () => {
    const r = selectAccounts(rows, ['GONE', 'SIM']);
    expect(r.accountFilter).toEqual(['SIM']);
    expect(ids(r.rows)).toEqual(['t2']);
    expect(ids(selectAccounts(rows, ['GONE']).rows)).toEqual(['t1', 't2', 't3', 't4']); // none left = all
  });
});
