"use client";
import { useEffect, useRef, type ReactNode } from "react";

/** Fades its block in (240 ms) each time `on` changes, without remounting the children, so the rows inside keep
 *  their own Replay. Never on first mount, never with reduced motion. */
export function FadeOnChange({ on, className, children }: { on: unknown; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const first = useRef(on);
  useEffect(() => {
    if (on === first.current || !ref.current || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    first.current = on;
    ref.current.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: "cubic-bezier(0.23, 1, 0.32, 1)" });
  }, [on]);
  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}
