import Link from "next/link";
import { Mascot, type MascotPose } from "./Mascot";

// Pango capsule (DD42, DD43): every app page except the Console. Pose plus two words of state.
// shortcut: it opens the Console, whose side panel holds the wallet and receipts; the drawer it should open is phase 5.
export function PangoCapsule({ pose = "Walking", words }: { pose?: MascotPose; words: string }) {
  return (
    <Link
      href="/console"
      className="flex gap-(--space-2) items-center pl-[6px] pr-[14px] py-(--space-1) bg-bg-glass border border-border-default rounded-full whitespace-nowrap"
    >
      <Mascot pose={pose} size={40} />
      <span className="type-body-strong text-text-primary">{words}</span>
      <span className="type-label text-text-secondary">wallet and receipts</span>
    </Link>
  );
}
