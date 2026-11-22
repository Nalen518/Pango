import { Mark } from "./Mark";
import { Tab } from "./Tab";
import { Chip } from "./Chip";
import Link from "next/link";
import { Button, buttonLook } from "./Button";
import { TestnetBanner } from "./TestnetBanner";

// App shell shared by every app page (SCREENS.md): testnet banner, top bar, main. Only the Console passes a side panel.
export type AppTab = "console" | "overview" | "portfolio" | "research" | "limits";
export type Role = "visitor" | "owner";

const tabs: [AppTab, string][] = [
  ["console", "Console"],
  ["overview", "Overview"],
  ["portfolio", "Portfolio"],
  ["research", "Research"],
  ["limits", "Limits"],
];

export const sampleAccount = "0x2b9e…44c1";

export function TopBar({ tab, role, capsule }: { tab: AppTab; role: Role; capsule?: React.ReactNode }) {
  return (
    <header className="flex items-center justify-between px-(--space-8) py-(--space-3) border-b border-border-default">
      <p className="flex gap-(--space-2) items-center type-wordmark text-text-primary">
        <Mark kind="pango" size={28} />
        Pango
      </p>
      <nav className="flex gap-(--space-2) items-end" aria-label="App">
        {tabs.map(([id, label]) => (
          <Tab key={id} href={`/${id}`} selected={id === tab}>
            {label}
          </Tab>
        ))}
      </nav>
      <div className="flex gap-(--space-3) items-center">
        {capsule}
        {role === "owner" ? (
          <>
            <Chip kind="owner">{sampleAccount}</Chip>
            {/* Always visible for the owner (FR-W6); each opens its confirm on Overview. */}
            <Link href="/overview?confirm=pause" scroll={false} className={buttonLook("secondary")}>
              Pause
            </Link>
            <Link href="/overview?confirm=revoke" scroll={false} className={buttonLook("secondary")}>
              Revoke
            </Link>
          </>
        ) : (
          <>
            <Chip kind="visitor" />
            <Button>Connect Base Account</Button>
          </>
        )}
      </div>
    </header>
  );
}

export function AppShell({
  tab,
  role,
  panel,
  capsule,
  children,
}: {
  tab: AppTab;
  role: Role;
  /** Console only (DD42). */
  panel?: React.ReactNode;
  /** Every other app page: the Pango capsule in the top bar. */
  capsule?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col min-h-full bg-bg-page">
      <TestnetBanner role={role} account={sampleAccount} />
      <TopBar tab={tab} role={role} capsule={capsule} />
      <div className="flex flex-1">
        <main className="flex-1 min-w-0">{children}</main>
        {panel}
      </div>
    </div>
  );
}
