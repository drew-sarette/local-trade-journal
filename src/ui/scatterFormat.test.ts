import { describe, expect, it } from 'vitest';
import { scatterDelta, scatterTick, scatterTicks, slopeStep } from './scatterFormat';

describe('scatter axis ticks and labels', () => {
  it('time of day uses clock steps and labels', () => {
    const ticks = scatterTicks('timeOfDay', 8 * 60 + 35, 14 * 60 + 50);
    expect(ticks[0]).toBe(8 * 60);
    expect(ticks.every((t) => t % 60 === 0)).toBe(true);
    expect(ticks[ticks.length - 1]).toBeGreaterThanOrEqual(14 * 60 + 50);
    expect(scatterTick('timeOfDay', 570, 'points', 'UTC')).toBe('9:30');
  });

  it('time in trade reads as minutes and hours', () => {
    expect(scatterTick('minutes', 45, 'points', 'UTC')).toBe('45m');
    expect(scatterTick('minutes', 90, 'points', 'UTC')).toBe('1h 30m');
    expect(scatterTicks('minutes', 0, 47)).toEqual([0, 10, 20, 30, 40, 50]);
  });

  it('amounts follow the unit; R and fees have their own', () => {
    expect(scatterTick('amount', -1500, 'dollars', 'UTC')).toBe('-$1.5K');
    expect(scatterTick('amount', 12.5, 'points', 'UTC')).toBe('12.5');
    expect(scatterTick('r', 2, 'points', 'UTC')).toBe('2R');
    expect(scatterDelta('r', 0.25, 'points')).toBe('+0.25R');
    expect(scatterDelta('minutes', -3, 'points')).toBe('-3m');
  });

  it('quotes the slope per a step that suits the axis', () => {
    expect(slopeStep('amount', 'dollars', 'MAE')).toEqual({ step: 100, words: 'every $100 more of MAE' });
    expect(slopeStep('timeOfDay', 'points', 'Entry time of day').words).toBe('every hour later in the day');
  });
});
