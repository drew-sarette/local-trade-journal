import { describe, expect, it } from 'vitest';
import { symbolToRoot } from './contracts';

describe('symbolToRoot', () => {
  it.each([
    ['NQZ6', 'NQ'],
    ['MNQZ6', 'MNQ'],
    ['NNQZ6', 'NNQ'],
    ['M2KZ6', 'M2K'],
    ['MGCG7', 'MGC'],
    ['ESH27', 'ES'], // 2-digit year
    ['mesz6', 'MES'], // lowercase
    ['CLF7', 'CL'],
  ])('%s -> %s', (symbol, root) => {
    expect(symbolToRoot(symbol)).toBe(root);
  });

  it('returns unknown formats unchanged', () => {
    expect(symbolToRoot('BTCUSD')).toBe('BTCUSD');
  });
});
