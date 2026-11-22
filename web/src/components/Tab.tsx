import Link from "next/link";
import { TabUnderline } from "./motion/TabUnderline";

// Figma Tab 13:139. The brand underline marks where you are, not a status.
export function Tab({ href, selected, children }: { href: string; selected?: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={selected ? "page" : undefined}
      className={`type-body-strong flex flex-col items-center gap-(--space-1) px-(--space-4) py-(--space-2) whitespace-nowrap ${selected ? "text-text-primary" : "text-text-secondary"}`}
    >
      {children}
      <TabUnderline selected={selected} />
    </Link>
  );
}
