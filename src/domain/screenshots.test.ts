import { describe, expect, it } from 'vitest';
import { describeScreenshotUrl, parseScreenshotUrl } from './screenshots';

describe('parseScreenshotUrl', () => {
  it('TradingView snapshot page', () => {
    expect(parseScreenshotUrl('  https://www.tradingview.com/x/AbCd1234/  ')).toEqual({
      kind: 'tradingview',
      url: 'https://www.tradingview.com/x/AbCd1234/',
      imageUrl: 'https://s3.tradingview.com/snapshots/a/AbCd1234.png',
    });
    expect(parseScreenshotUrl('https://tradingview.com/x/XyZ98765').imageUrl).toBe('https://s3.tradingview.com/snapshots/x/XyZ98765.png');
  });

  it('TradingView snapshot image link', () => {
    expect(parseScreenshotUrl('https://s3.tradingview.com/snapshots/a/AbCd1234.png')).toMatchObject({
      kind: 'tradingview',
      url: 'https://www.tradingview.com/x/AbCd1234/',
    });
  });

  it.each([
    'https://drive.google.com/file/d/1aB-c_D2e3/view?usp=sharing',
    'https://drive.google.com/file/d/1aB-c_D2e3/view',
    'https://drive.google.com/open?id=1aB-c_D2e3',
    'https://drive.google.com/uc?export=view&id=1aB-c_D2e3',
  ])('Google Drive: %s', (link) => {
    expect(parseScreenshotUrl(link)).toEqual({
      kind: 'google-drive',
      url: 'https://drive.google.com/file/d/1aB-c_D2e3/view',
      imageUrl: 'https://drive.google.com/thumbnail?id=1aB-c_D2e3&sz=w1600',
      driveFileId: '1aB-c_D2e3',
    });
  });

  it('direct image links and other links', () => {
    expect(parseScreenshotUrl('https://example.com/shots/entry.PNG?x=1')).toMatchObject({ kind: 'image', imageUrl: 'https://example.com/shots/entry.PNG?x=1' });
    expect(parseScreenshotUrl('https://example.com/page')).toMatchObject({ kind: 'link', imageUrl: null });
  });

  it('rejects things that are not web links', () => {
    expect(() => parseScreenshotUrl('entry.png')).toThrow('https://');
    expect(() => parseScreenshotUrl('file:///Users/me/entry.png')).toThrow('Only web links');
    expect(() => parseScreenshotUrl('javascript:alert(1)')).toThrow();
  });

  it('describeScreenshotUrl never throws', () => {
    expect(describeScreenshotUrl('nonsense')).toEqual({ kind: 'link', url: 'nonsense', imageUrl: null });
  });
});
