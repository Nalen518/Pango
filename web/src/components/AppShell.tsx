import { Mark } from "./Mark";
import { Tab } from "./Tab";
import { Chip } from "./Chip";
import Link from "next/link";
import { buttonLook } from "./Button";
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

export function TopBar({ tab, role, capsule, paused, account, revoked }: { tab: AppTab; role: Role; capsule?: React.ReactNode; paused?: boolean; account?: string; revoked?: boolean }) {
  return (
    <header className="flex items-center justify-between px-(--space-8) py-(--space-3) border-b border-border-default">
      <Link href="/" aria-label="Pango, back to the home page" className="flex gap-(--space-2) items-center type-wordmark text-text-primary">
        <Mark kind="pango" size={28} />
        Pango
      </Link>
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
            <Chip kind="owner">{account ?? sampleAccount}</Chip>
            {/* Always visible for the owner (FR-W6); each opens its confirm on Overview. A paused account offers Resume. */}
            <Link href={`/overview?confirm=${paused ? "resume" : "pause"}`} scroll={false} className={buttonLook("secondary")}>
              {paused ? "Resume" : "Pause"}
            </Link>
            {/* Nothing live to revoke (Overview only): offer a new grant instead. Revoke never disconnects the wallet. */}
            {revoked ? (
              <Link href="/setup" className={buttonLook("secondary")}>
                Grant again
              </Link>
            ) : (
              <Link href="/overview?confirm=revoke" scroll={false} className={buttonLook("secondary")}>
                Revoke
              </Link>
            )}
          </>
        ) : (
          <>
            <Chip kind="visitor" />
            {/* The owner connects on Setup (D34: MetaMask controls the demo owner's smart wallet). */}
            <Link href="/setup" className={buttonLook("primary")}>
              Connect wallet
            </Link>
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
  paused,
  account,
  revoked,
  children,
}: {
  tab: AppTab;
  role: Role;
  /** Console only (DD42). */
  panel?: React.ReactNode;
  /** Every other app page: the Pango capsule in the top bar. */
  capsule?: React.ReactNode;
  /** Live: the owner's account is paused, so the top bar offers Resume. */
  paused?: boolean;
  /** Live: the owner's smart wallet, shortened, for the banner and the owner chip. */
  account?: string;
  /** Live owner on Overview: no permission is live, so the top bar offers Grant again instead of Revoke. */
  revoked?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col min-h-full bg-bg-page">
      <TestnetBanner role={role} account={account ?? sampleAccount} />
      <TopBar tab={tab} role={role} capsule={capsule} paused={paused} account={account} revoked={revoked} />
      <div className="flex flex-1">
        <main className="flex-1 min-w-0">{children}</main>
        {panel}
      </div>
    </div>
  );
}
