/**
 * The sync file in Drive is gzip-compressed JSON: the journal's JSON shrinks to about a tenth,
 * so each sync moves that much less. Uses the browser's built-in CompressionStream (no library).
 * Reading also accepts a plain (uncompressed) JSON file, as older versions of the app wrote.
 */

/** The first two bytes of every gzip file. */
const GZIP_MAGIC = [0x1f, 0x8b];

export const SYNC_FILE_TYPE = 'application/gzip';

/** JSON text → gzip-compressed bytes. */
export async function packSyncFile(json: string): Promise<Blob> {
  const stream = new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Blob([await new Response(stream).arrayBuffer()], { type: SYNC_FILE_TYPE });
}

/** The sync file's bytes → JSON text, whether they are compressed or not. Throws a readable Error if they can't be read. */
export async function unpackSyncFile(bytes: Blob): Promise<string> {
  const head = new Uint8Array(await bytes.slice(0, 2).arrayBuffer());
  if (head[0] !== GZIP_MAGIC[0] || head[1] !== GZIP_MAGIC[1]) return bytes.text(); // plain JSON
  try {
    return await new Response(bytes.stream().pipeThrough(new DecompressionStream('gzip'))).text();
  } catch {
    throw new Error('The sync file in Google Drive is damaged (it can’t be decompressed).');
  }
}
