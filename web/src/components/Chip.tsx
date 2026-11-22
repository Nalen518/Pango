import Image from "next/image";
import { Mark, type MarkKind } from "./Mark";

// Figma Chip 13:79. Colour says what happened, the mark says it again for grayscale readers.
const kinds = {
  network: { look: "bg-bg-glass border border-border-default text-text-primary", mark: "dot", text: "Base Sepolia test network" },
  "test-money": { look: "bg-bg-glass border border-border-default text-text-primary", mark: null, text: "Test money: tUSDC" },
  sample: { look: "bg-bg-sunken text-text-secondary", mark: null, text: "Sample data" },
  moved: { look: "bg-status-moved-bg text-status-moved-text", mark: "moved", text: "Executed" },
  blocked: { look: "bg-status-blocked-bg text-status-blocked", mark: "blocked", text: "Blocked by the guard" },
  waiting: { look: "bg-status-waiting-bg text-status-waiting-text", mark: "waiting", text: "Waiting for the split" },
  proof: { look: "bg-proof-bg text-proof-link", mark: "proof", text: "View on Basescan" },
  // Figma binds border/default here; its black render is a broken variable binding (fallback "black"), so the token wins.
  simulated: { look: "bg-bg-sunken border border-border-default text-text-primary", mark: "checked", text: "Checked, not sent" },
  visitor: { look: "bg-bg-glass border border-border-default text-text-primary", mark: "pango", text: "Visitor" },
  owner: { look: "bg-bg-glass border border-border-strong text-text-primary", mark: "owner", text: "Owner" },
  brand: { look: "bg-brand-pango text-text-on-ink", mark: null, text: "Agent" },
} as const;
export type ChipKind = keyof typeof kinds;
export const chipKinds = Object.keys(kinds) as ChipKind[];

export function Chip({ kind, children, className = "" }: { kind: ChipKind; children?: React.ReactNode; className?: string }) {
  const k = kinds[kind];
  return (
    <span className={`type-label inline-flex items-center gap-(--space-1) px-(--space-3) py-(--space-1) rounded-full whitespace-nowrap ${k.look} ${className}`}>
      {k.mark === "dot" ? (
        <Image src="/icons/dot.svg" width={14} height={14} alt="" aria-hidden />
      ) : (
        k.mark && <Mark kind={k.mark as MarkKind} size={16} />
      )}
      {children ?? k.text}
    </span>
  );
}
