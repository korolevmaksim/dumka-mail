// Title of the open conversation. It scrolls with the mail; `ReaderToolbar`
// repeats it once it is out of view. Who wrote is said by each message, so a
// conversation between several people is never labelled with just one of them.
import { useEffect, useRef } from 'react';

interface ThreadHeaderProps {
  subject: string;
  onVisibleChange?: (visible: boolean) => void;
}

export function threadTitle(subject: string): string {
  return subject.trim() || '(no subject)';
}

export function ThreadHeader({ subject, onVisibleChange }: ThreadHeaderProps) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element || !onVisibleChange || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => onVisibleChange(entry.isIntersecting));
    observer.observe(element);
    return () => observer.disconnect();
  }, [onVisibleChange]);
  return (
    <header ref={ref} className="dm-reader-header" data-reader-header>
      <h1 data-reader-subject>{threadTitle(subject)}</h1>
    </header>
  );
}
