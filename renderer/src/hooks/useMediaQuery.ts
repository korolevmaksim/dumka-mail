import { useEffect, useState } from 'react';

function matches(query: string): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches;
}

/** Live `window.matchMedia(query).matches`. */
export function useMediaQuery(query: string): boolean {
  const [value, setValue] = useState(() => matches(query));
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const list = window.matchMedia(query);
    const update = () => setValue(list.matches);
    update();
    list.addEventListener('change', update);
    return () => list.removeEventListener('change', update);
  }, [query]);
  return value;
}

/** Below 1000 px the reading area replaces the list while a thread is open. */
export const NARROW_MAIL_LAYOUT_QUERY = '(max-width: 999px)';
/** Below 1180 px the sidebar shows icons only, unless the person expands it. */
export const COMPACT_SIDEBAR_QUERY = '(max-width: 1179px)';
