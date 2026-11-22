import Image from "next/image";

// Figma Mark set 19:119, in its order. Files in public/marks.
export const markKinds = [
  "passed",
  "open",
  "blocked",
  "waiting",
  "moved",
  "proof",
  "sending",
  "unknown",
  "checked",
  "pango",
  "owner",
  "paused",
  "revoked",
  "allowance",
] as const;
// sending-on-ink: Figma's override of "sending" inside the Primary button (paper outline on ink).
export type MarkKind = (typeof markKinds)[number] | "sending-on-ink";

/** A Pango mark. Decorative by default (the words beside it carry the meaning); pass `label` when it stands alone. */
export function Mark({ kind, size = 24, label, className }: { kind: MarkKind; size?: number; label?: string; className?: string }) {
  return (
    <Image
      src={`/marks/${kind}.svg`}
      width={size}
      height={size}
      alt={label ?? ""}
      aria-hidden={label ? undefined : true}
      className={className}
    />
  );
}
