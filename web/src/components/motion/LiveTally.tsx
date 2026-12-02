"use client";
import Image from "next/image";
import { useLayoutEffect, useRef, useState } from "react";
import { Mark } from "@/components/Mark";
import { m } from "@/lib/motion";

// Live tally ticker (MOTION.md; Figma 104:416): when a new attempt arrives the numbers tick up and the ticker slides
// one item left, 400 ms ease out. The Landing stage plays it inside its 8 s trick (delay 4.7 s and 4.8 s); phase 5
// renders it with a new key for each attempt from GET /attempts (delay 0). Reduced motion: the new values, no motion.

/** A number that ticks from `from` up to `value`: the old one lifts out 10 px, the new one rises in. */
export function TickUp({ from, value, delay = 0 }: { from?: number | string; value: number | string; delay?: number }) {
  if (from === undefined || from === value) return <span className="block">{value}</span>;
  return (
    <span className="relative block">
      <span aria-hidden className="block m-out" style={m({ d: delay, f: 200, y: -10 })}>
        {from}
      </span>
      <span className="absolute inset-0 m-in" style={m({ d: delay, f: 200, t: 400, y: 10 })}>
        {value}
      </span>
    </span>
  );
}

export type TickerItem = { title: string; when: string };

/** The LIVE row. `arriving` slides in at the end while the first item fades out and the row moves left by it. */
export function LiveTicker({ items, arriving, delay = 0 }: { items: TickerItem[]; arriving?: TickerItem; delay?: number }) {
  const first = useRef<HTMLParagraphElement>(null);
  const [shift, setShift] = useState(0);
  useLayoutEffect(() => {
    // The row moves by the first item plus the 24 px gap.
    if (arriving && first.current) setShift(first.current.offsetWidth + 24);
  }, [arriving]);
  return (
    <div className="flex gap-(--space-6) items-center py-[10px] border-y border-border-default whitespace-nowrap overflow-hidden" aria-label="Recent tries">
      <p className="relative z-10 flex gap-[6px] items-center type-label-mono text-text-primary bg-bg-page">
        <Image src="/hero/landing/live-dot.svg" width={8} height={8} alt="" />
        LIVE
      </p>
      <div className={`flex gap-(--space-6) items-center ${arriving ? "m-shift" : ""}`} style={arriving ? m({ d: delay, t: 400, x: -shift }) : undefined}>
        {items.map((t, i) =>
          // Live tries repeat names (two Weekend premiums), so the key adds the position.
          i === 0 && arriving ? <Row key={`${i}:${t.title}`} t={t} className="m-out" style={m({ d: delay, f: 200 })} ref={first} /> : <Row key={`${i}:${t.title}`} t={t} />,
        )}
        {arriving && <Row t={arriving} className="m-in" style={m({ d: delay, f: 400 })} />}
      </div>
    </div>
  );
}

function Row({ t, className = "", style, ref }: { t: TickerItem; className?: string; style?: React.CSSProperties; ref?: React.Ref<HTMLParagraphElement> }) {
  return (
    <p ref={ref} className={`flex gap-[6px] items-center type-label ${className}`} style={style}>
      <Mark kind="blocked" size={14} />
      <span className="text-text-primary">{t.title}</span>
      <span className="text-text-secondary">{t.when}</span>
    </p>
  );
}
