import { describe, expect, it } from 'vitest';
import { dayLimitStatus } from './dayLimits';

describe('dayLimitStatus', () => {
  it('is "none" without a limit or target', () => {
    expect(dayLimitStatus(-100, null, undefined)).toEqual({ state: 'none', lossLeft: null, toTarget: null });
  });
  it('tracks room before the loss limit and distance to the target', () => {
    expect(dayLimitStatus(-120, 500, 300)).toEqual({ state: 'ok', lossLeft: 380, toTarget: 420 });
  });
  it('flags a day close to (80% of) the loss limit', () => {
    expect(dayLimitStatus(-400, 500, null).state).toBe('nearLoss');
    expect(dayLimitStatus(-399.99, 500, null).state).toBe('ok');
  });
  it('flags a hit loss limit or target', () => {
    expect(dayLimitStatus(-500, 500, 300)).toMatchObject({ state: 'lossHit', lossLeft: 0 });
    expect(dayLimitStatus(-650, 500, null)).toMatchObject({ state: 'lossHit', lossLeft: -150 });
    expect(dayLimitStatus(310, 500, 300)).toMatchObject({ state: 'targetHit', toTarget: -10 });
  });
  it('ignores zero or negative limits', () => {
    expect(dayLimitStatus(-50, 0, -5).state).toBe('none');
  });
});
