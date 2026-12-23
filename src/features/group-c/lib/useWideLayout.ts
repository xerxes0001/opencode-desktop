import { useEffect, useState } from 'react';

const QUERY = '(min-width: 1000px)';

function read(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
  return window.matchMedia(QUERY).matches;
}

/** True when the window is wide enough for the two-pane review layout. */
export function useWideLayout(): boolean {
  const [wide, setWide] = useState(read);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia(QUERY);
    const onChange = () => setWide(media.matches);
    onChange();
    if (typeof media.addEventListener === 'function') media.addEventListener('change', onChange);
    else if (typeof media.addListener === 'function') media.addListener(onChange);
    return () => {
      if (typeof media.removeEventListener === 'function') media.removeEventListener('change', onChange);
      else if (typeof media.removeListener === 'function') media.removeListener(onChange);
    };
  }, []);

  return wide;
}
