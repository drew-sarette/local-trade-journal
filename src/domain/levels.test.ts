import { describe, expect, it } from 'vitest';
import { describeDistance, levelDistance } from './levels';

describe('levelDistance', () => {
  it('is entry minus level, without float noise', () => {
    expect(levelDistance(21462.75, 21450.25)).toBe(12.5);
    expect(levelDistance(26526.75, 26530.1)).toBe(-3.35);
  });

  it('describes the side', () => {
    expect(describeDistance(12.5)).toBe('+12.5 above');
    expect(describeDistance(-3.25)).toBe('-3.25 below');
    expect(describeDistance(0)).toBe('at level');
  });
});
