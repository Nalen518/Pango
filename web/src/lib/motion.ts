import type { CSSProperties } from "react";

/** CSS variables for the .m-in / .m-out / .m-shift classes in globals.css. Times in ms, offsets in px. */
export function m({
  d = 0,
  f = 160,
  t,
  x = 0,
  y = 0,
  s = 1,
  spring,
}: { d?: number; f?: number; t?: number; x?: number; y?: number; s?: number; spring?: boolean }): CSSProperties {
  return {
    "--md": `${d}ms`,
    "--mf": `${f}ms`,
    "--mt": `${t ?? f}ms`,
    "--mx": `${x}px`,
    "--my": `${y}px`,
    "--ms": `${s}`,
    ...(spring ? { "--me": "var(--ease-spring)" } : {}),
  } as CSSProperties;
}
