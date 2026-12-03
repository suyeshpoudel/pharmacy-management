import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

/** Keeps wide tables usable with touch, mouse, and keyboard at narrow widths. */
export function TableViewport({ label, children }: { label: string; children: ReactNode }) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [overflowing, setOverflowing] = useState(false);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const update = () => setOverflowing(viewport.scrollWidth > viewport.clientWidth + 1);
    update();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    observer?.observe(viewport);
    if (viewport.firstElementChild) observer?.observe(viewport.firstElementChild);
    window.addEventListener('resize', update);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [children]);

  return (
    <>
      {overflowing ? <p className="no-print border-b border-slate-100 px-5 py-2 text-xs text-slate-600">Scroll horizontally to see all columns.</p> : null}
      <div ref={viewportRef} role="region" aria-label={`${label} table`} tabIndex={overflowing ? 0 : undefined} className="overflow-x-auto focus-visible:outline-offset-[-2px] print:overflow-visible">
        {children}
      </div>
    </>
  );
}
