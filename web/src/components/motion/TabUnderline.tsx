"use client";
import { useLayoutEffect, useRef } from "react";

/** Tab switch (MOTION.md, Figma 108:1102): the brand underline slides from the last tab to this one, 240 ms.
 *  Each page mounts its own top bar, so the last position is kept in sessionStorage. Reduced motion: it jumps. */
export function TabUnderline({ selected }: { selected?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!selected || !el) return;
    const x = el.getBoundingClientRect().left;
    let from: number | null = null;
    try {
      const saved = sessionStorage.getItem("pango-tab-x");
      from = saved === null ? null : Number(saved);
      sessionStorage.setItem("pango-tab-x", String(x));
    } catch {
      return; // no storage, no slide
    }
    if (from === null || from === x || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    el.animate([{ translate: `${from - x}px 0` }, { translate: "0 0" }], { duration: 240, easing: "cubic-bezier(0.23, 1, 0.32, 1)" });
  }, [selected]);
  return <span ref={ref} className={`h-[3px] w-[24px] rounded-full ${selected ? "bg-brand-pango" : ""}`} />;
}
