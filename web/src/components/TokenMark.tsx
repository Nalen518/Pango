import Image from "next/image";

// Coin marks for Pango's test stocks (Dec 9), in the Mark set's style. Original art: not the NVIDIA or Apple logos.
const files: Record<string, string> = { tNVDA: "/marks/token-tnvda.svg", tAAPL: "/marks/token-taapl.svg" };

/** The coin beside a stock's name. Decorative (the name beside it carries the meaning); nothing for other tokens. */
export function TokenMark({ symbol, size = 20 }: { symbol: string; size?: number }) {
  const src = files[symbol];
  return src ? <Image src={src} width={size} height={size} alt="" aria-hidden className="shrink-0" /> : null;
}
