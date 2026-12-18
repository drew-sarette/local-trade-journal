/**
 * The real Tradovate and TradingView exports in samples/, for tests. The folder is kept out
 * of git (it holds real account data), so it exists only on the machine it was put on: on
 * GitHub the tests that need it are skipped.
 */
import { existsSync, readFileSync } from 'node:fs';
import { describe, it } from 'vitest';

const dir = new URL('../../samples/', import.meta.url);

/** Whether samples/ is here. */
export const HAS_SAMPLES = existsSync(dir);

/** A sample file's text, or '' when samples/ is missing (its tests are skipped then). */
export function readSample(name: string): string {
  return HAS_SAMPLES ? readFileSync(new URL(name, dir), 'utf8') : '';
}

/** describe / it that run only when samples/ is here. */
export const describeWithSamples = describe.skipIf(!HAS_SAMPLES);
export const itWithSamples = it.skipIf(!HAS_SAMPLES);
