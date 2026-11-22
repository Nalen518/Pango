"use client";
import { useEffect, useRef, useState, type CSSProperties, type ElementType, type ReactNode } from "react";

/** Plays an .m-* animation (`motion` plus its `style` vars) each time `on` changes, never on first mount:
 *  the event driven rows in MOTION.md (a signature returns, a new attempt lands). */
export function Replay({
  on,
  as,
  className = "",
  motion,
  style,
  children,
}: {
  on: unknown;
  as?: ElementType;
  className?: string;
  motion: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  const Tag: ElementType = as ?? "span";
  const first = useRef(on);
  const [n, setN] = useState(0);
  useEffect(() => {
    // A change of `on` is the trigger; the key remount restarts the CSS animation.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (on !== first.current) setN((k) => k + 1);
  }, [on]);
  return (
    <Tag key={n} className={n ? `${className} ${motion}` : className} style={n ? style : undefined}>
      {children}
    </Tag>
  );
}
