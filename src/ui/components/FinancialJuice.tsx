/**
 * FinancialJuice widgets (free versions): TickStrike, the economic calendar and headlines.
 *
 * FinancialJuice's embed snippet loads their widgets.js, which only inserts an <iframe>
 * pointing at their site (https://www.financialjuice.com/widgets/get-widget.aspx).
 * We insert the same iframe ourselves instead of running their script on this page:
 * the widget then runs on FinancialJuice's own domain, where the browser keeps it away
 * from this app's data (your journal in IndexedDB, the Google Drive sign-in).
 * The free versions are delayed (15+ seconds) and need an internet connection.
 */
import { useEffect, useState } from 'react';
import { useWidth } from './charts';

type WidgetType = 'TS' | 'ECOCAL' | 'NEWS';

const PAGES: Record<WidgetType, string> = {
  TS: 'https://www.financialjuice.com/widgets/ts.aspx',
  ECOCAL: 'https://feed.financialjuice.com/widgets/ecocal.aspx',
  NEWS: 'https://feed.financialjuice.com/widgets/headlines.aspx',
};

/** The iframe address, with the same parameters widgets.js would send. */
export function widgetUrl(type: WidgetType, o: { mode: string; width: number; height: number | null; backColor: string; fontColor: string }): string {
  const qs = [
    `wtype=${type}`,
    `mode=${o.mode}`,
    `container=financialjuice-${type.toLowerCase()}`,
    `width=${o.width}px`,
    `height=${o.height ?? 'undefined'}px`,
    `backC=${o.backColor}`,
    `fontC=${o.fontColor}`,
    'affurl=',
  ].join('&');
  return `${PAGES[type]}?${qs}`;
}

/** true while the system is in dark mode (follows changes). */
export function useDarkMode(): boolean {
  const query = '(prefers-color-scheme: dark)';
  const [dark, setDark] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = () => setDark(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return dark;
}

/** The app's card and text colors (styles.css), without "#", as the widgets want them. */
/** The calendar page leaves an empty strip (white even in dark mode) at its bottom: hide it. */
const CLIP_BOTTOM: Record<WidgetType, number> = { TS: 0, ECOCAL: 36, NEWS: 0 };

const THEME = {
  light: { backColor: 'ffffff', fontColor: '1c2430' },
  dark: { backColor: '1c222a', fontColor: 'e4e8ee' },
};

interface Props {
  type: WidgetType;
  title: string;
  height: number;
  /** Fixed width in px; otherwise the widget fills its box. */
  width?: number;
}

export function FinancialJuiceWidget({ type, title, height, width }: Props) {
  const dark = useDarkMode();
  const [ref, boxWidth] = useWidth<HTMLDivElement>();
  // Round the width so resizing the window doesn't reload the widget at every pixel.
  const w = width ?? Math.floor(boxWidth / 40) * 40;
  const theme = THEME[dark ? 'dark' : 'light'];
  const mode = type === 'NEWS' ? (dark ? 'Dark' : 'Light') : type === 'ECOCAL' ? 'table' : 'standard';
  const src = widgetUrl(type, { mode, width: w, height: type === 'TS' ? null : height, ...theme });

  return (
    <div ref={ref} className="fj-widget" style={{ height: height - CLIP_BOTTOM[type], maxWidth: width }}>
      {w > 0 && (
        <iframe
          key={src}
          title={title}
          src={src}
          width={w}
          height={height}
          // Don't tell FinancialJuice which page embeds it.
          referrerPolicy="no-referrer"
          style={{ border: 0, width: w, height }}
        />
      )}
    </div>
  );
}
