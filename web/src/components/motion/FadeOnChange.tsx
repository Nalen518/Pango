"use client";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

const fade = { duration: 240, easing: "cubic-bezier(0.23, 1, 0.32, 1)" };

/** Crossfades its block (240 ms) each time `on` changes: the old content fades out on top while the new fades in
 *  (Figma 108:702). The live children are never remounted, so Replay rows inside still pop. Not on first mount,
 *  not with reduced motion. */
export function FadeOnChange({ on, className, children }: { on: unknown; className?: string; children: ReactNode }) {
  const live = useRef<HTMLDivElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const last = useRef({ on, children });
  const [ghost, setGhost] = useState<ReactNode>(null);

  useLayoutEffect(() => {
    const was = last.current;
    last.current = { on, children };
    if (on === was.on || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // A step change: keep the old step on screen for its fade out.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setGhost(was.children);
    live.current?.animate([{ opacity: 0 }, { opacity: 1 }], fade);
  }, [on, children]);

  useLayoutEffect(() => {
    if (!ghost || !ghostRef.current) return;
    const a = ghostRef.current.animate([{ opacity: 1 }, { opacity: 0 }], { ...fade, fill: "forwards" });
    a.onfinish = () => setGhost(null);
    return () => a.cancel();
  }, [ghost]);

  return (
    <div className="grid">
      <div ref={live} className={`col-start-1 row-start-1 ${className ?? ""}`}>
        {children}
      </div>
      {ghost && (
        <div ref={ghostRef} aria-hidden inert className={`col-start-1 row-start-1 bg-bg-page pointer-events-none ${className ?? ""}`}>
          {ghost}
        </div>
      )}
    </div>
  );
}
