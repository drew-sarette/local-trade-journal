import { describe, expect, it } from 'vitest';
import { packSyncFile, SYNC_FILE_TYPE, unpackSyncFile } from './syncFileCodec';

describe('sync file compression', () => {
  const json = JSON.stringify({ notes: 'ünïcode ✓ '.repeat(500) });

  it('round-trips, smaller', async () => {
    const packed = await packSyncFile(json);
    expect(packed.type).toBe(SYNC_FILE_TYPE);
    expect(packed.size).toBeLessThan(json.length / 10);
    expect(await unpackSyncFile(packed)).toBe(json);
  });

  it('reads plain JSON as it is', async () => expect(await unpackSyncFile(new Blob([json]))).toBe(json));

  it('a damaged compressed file gives a readable error', async () => {
    const packed = new Uint8Array(await (await packSyncFile(json)).arrayBuffer());
    const damaged = new Blob([packed.slice(0, packed.length / 2)]);
    await expect(unpackSyncFile(damaged)).rejects.toThrow('damaged');
  });
});
