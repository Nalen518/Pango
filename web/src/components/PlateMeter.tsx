import { m } from "@/lib/motion";

// Scale plate meter (Figma Limits hero, 77:3). `plates` leaves fan over 174° around (130, 130),
// one per 25 tUSDC of the limit; the first `filled` are brand plates, the rest dashed empties.
// Motion (Figma 101:1656): on load the used plates pop over their dashed outlines from the left, 60 ms apart.
// The base plate is the Figma export of the 5th plate of the 10 plate meter, which sits at 98.7°.
const plate = "M99.37 14.406C107.304 9.09949 115.864 7.74373 125.05 10.3387C127.037 19.4737 124.165 29.0408 116.434 39.0399C105.991 31.9192 100.303 23.7079 99.37 14.406Z";
const shine = "M106.078 18.4058C110.375 15.7004 114.984 14.9704 119.906 16.2158";
const popOrigin = { transformBox: "fill-box", transformOrigin: "center" } as const;

export function PlateMeter({ plates, filled }: { plates: number; filled: number }) {
  return (
    <svg width={260} height={150} viewBox="0 0 260 150" fill="none" aria-hidden className="absolute inset-0 overflow-visible">
      {Array.from({ length: plates }, (_, k) => {
        // Plate k sits at the middle of its 174/n sector, counted from the left (fitted to the Figma meters).
        const angle = 177 - ((k + 0.5) * 174) / plates;
        return (
          <g key={k} transform={`rotate(${98.7 - angle} 130 130)`}>
            <path d={plate} strokeWidth={1.8} strokeLinejoin="round" strokeDasharray="3 3" className="fill-bg-surface stroke-border-strong" />
            {k < filled && (
              <g className="m-in" style={{ ...popOrigin, ...m({ d: 300 + k * 60, f: 80, t: 450, s: 0.6, spring: true }) }}>
                <path d={plate} strokeWidth={2.5} strokeLinejoin="round" className="fill-brand-pango stroke-border-strong" />
                <path d={shine} strokeWidth={2} strokeLinecap="round" className="stroke-brand-pango-light" />
              </g>
            )}
          </g>
        );
      })}
    </svg>
  );
}
