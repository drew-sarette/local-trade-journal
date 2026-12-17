/**
 * Screenshot links. Screenshots are stored as URLs only (no image data). Pure.
 *
 * Recognised links get an image URL for a preview:
 * - TradingView snapshot:  https://www.tradingview.com/x/AbCd1234/
 *     → https://s3.tradingview.com/snapshots/a/AbCd1234.png
 * - Google Drive file:     https://drive.google.com/file/d/<FILE_ID>/view…  (or open?id= / uc?id=)
 *     → https://drive.google.com/thumbnail?id=<FILE_ID>&sz=w1600
 *       (works only if the file is shared as "Anyone with the link")
 * - Direct image link ending in .png/.jpg/.jpeg/.gif/.webp → shown as is.
 * Any other http(s) link is kept as a plain link without a preview.
 */

export type ScreenshotKind = 'tradingview' | 'google-drive' | 'image' | 'link';

export interface ScreenshotLink {
  kind: ScreenshotKind;
  /** The cleaned-up link to store and to open. */
  url: string;
  /** Image to show as a preview, or null if there is none. */
  imageUrl: string | null;
  /** Google Drive file id (Drive links only). */
  driveFileId?: string;
}

const TV_PAGE = /^https?:\/\/(?:[a-z]+\.)?tradingview\.com\/x\/([A-Za-z0-9]+)\/?/i;
const TV_IMAGE = /^https?:\/\/s3\.tradingview\.com\/snapshots\/[a-z0-9]\/([A-Za-z0-9]+)\.png/i;
const DRIVE_FILE = /^https?:\/\/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)/i;
const DRIVE_QUERY = /^https?:\/\/drive\.google\.com\/(?:open|uc|thumbnail)\?(?:.*&)?id=([A-Za-z0-9_-]+)/i;
const IMAGE_FILE = /\.(png|jpe?g|gif|webp)(\?.*)?$/i;

const tvImage = (id: string) => `https://s3.tradingview.com/snapshots/${id[0].toLowerCase()}/${id}.png`;
const driveImage = (id: string) => `https://drive.google.com/thumbnail?id=${id}&sz=w1600`;

/** Understand a pasted link. Throws an Error with a readable message if it isn't a web link. */
export function parseScreenshotUrl(input: string): ScreenshotLink {
  const text = input.trim();
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new Error('Paste a full web link, starting with https://');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('Only web links (https://…) are supported.');

  let m = TV_PAGE.exec(text);
  if (m) return { kind: 'tradingview', url: `https://www.tradingview.com/x/${m[1]}/`, imageUrl: tvImage(m[1]) };
  m = TV_IMAGE.exec(text);
  if (m) return { kind: 'tradingview', url: `https://www.tradingview.com/x/${m[1]}/`, imageUrl: tvImage(m[1]) };

  m = DRIVE_FILE.exec(text) ?? DRIVE_QUERY.exec(text);
  if (m) return { kind: 'google-drive', url: `https://drive.google.com/file/d/${m[1]}/view`, imageUrl: driveImage(m[1]), driveFileId: m[1] };

  if (IMAGE_FILE.test(url.pathname)) return { kind: 'image', url: url.href, imageUrl: url.href };
  return { kind: 'link', url: url.href, imageUrl: null };
}

/** Like parseScreenshotUrl, but never throws (for showing links already stored). */
export function describeScreenshotUrl(url: string): ScreenshotLink {
  try {
    return parseScreenshotUrl(url);
  } catch {
    return { kind: 'link', url, imageUrl: null };
  }
}
