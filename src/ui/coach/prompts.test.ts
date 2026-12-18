import { describe, expect, it } from 'vitest';
import { COACH_INSTRUCTIONS, DEFAULT_COACH_PROMPTS } from './prompts';

describe('DEFAULT_COACH_PROMPTS', () => {
  it('starts with the coach review and has unique ids and names', () => {
    expect(DEFAULT_COACH_PROMPTS[0].text).toBe(COACH_INSTRUCTIONS);
    expect(new Set(DEFAULT_COACH_PROMPTS.map((p) => p.id)).size).toBe(DEFAULT_COACH_PROMPTS.length);
    expect(new Set(DEFAULT_COACH_PROMPTS.map((p) => p.name)).size).toBe(DEFAULT_COACH_PROMPTS.length);
    for (const p of DEFAULT_COACH_PROMPTS) expect(p.text.trim().length).toBeGreaterThan(50);
  });
});
