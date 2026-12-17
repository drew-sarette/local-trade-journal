import { describe, expect, it } from 'vitest';
import { barRootsFor, instrumentOf, symbolToRoot } from './contracts';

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
    ['NQZ2026', 'NQ'], // TradingView: 4-digit year
  ])('%s -> %s', (symbol, root) => {
    expect(symbolToRoot(symbol)).toBe(root);
  });

  it('returns unknown formats unchanged', () => {
    expect(symbolToRoot('BTCUSD')).toBe('BTCUSD');
  });
});

describe('barRootsFor', () => {
  it('own root first, then the same-underlying family', () => {
    expect(barRootsFor('MNQ')).toEqual(['MNQ', 'NQ', 'NNQ']);
    expect(barRootsFor('ES')).toEqual(['ES', 'MES']);
    expect(barRootsFor('ZN')).toEqual(['ZN']);
  });
});

describe('instrumentOf', () => {
  it('groups mini, micro and nano under the full-size root', () => {
    expect(['NQ', 'MNQ', 'NNQ', 'MES', 'M2K', 'MGC'].map(instrumentOf)).toEqual(['NQ', 'NQ', 'NQ', 'ES', 'RTY', 'GC']);
  });
  it('keeps an unknown root as is', () => expect(instrumentOf('ZB')).toBe('ZB'));
});
