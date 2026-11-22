import Link from "next/link";
import { Suspense } from "react";
import { Mark } from "@/components/Mark";
import { Mascot } from "@/components/Mascot";
import { OwnerFlow, type OwnerFlowState } from "@/components/OwnerFlow";
import { TestnetBanner } from "@/components/TestnetBanner";
import { sampleAccount } from "@/components/AppShell";

// Owner flows (Figma page 78:2): nine setup screens. Revoke and Pause confirms live on the owner Overview (?confirm=).
// shortcut: ?state= picks a static step until phase 5 drives it from the wallet.
const steps: OwnerFlowState[] = ["connect", "not-base-account", "set-limits", "allow-spending", "signing", "submitting", "active", "could-not-submit", "rejected"];
type Q = Promise<Record<string, string | string[] | undefined>>;

const can = ["Buy and sell tNVDA and tAAPL inside your limits", "Pull only what one trade needs, then send the result straight back"];
const cannot = ["Withdraw or send your money anywhere else", "Change your limits or its own permission", "Trade at all once you pause or revoke"];

function Setup({ state }: { state: OwnerFlowState }) {
  // Before a Base Account is connected the visitor banner shows.
  const role = state === "connect" || state === "not-base-account" ? "visitor" : "owner";
  return (
    <div className="flex flex-col min-h-full bg-bg-page">
      <TestnetBanner role={role} account={sampleAccount} />
      <header className="flex items-center justify-between px-(--space-8) py-[14px] border-b border-border-default">
        <p className="flex gap-(--space-2) items-center">
          <Mark kind="pango" size={28} />
          <span className="type-wordmark text-text-primary">Pango</span>
          <span className="type-body text-text-secondary">· Setting up your account</span>
        </p>
        <Link href="/console" className="type-body-strong text-text-primary px-(--space-6) py-[11px] rounded-full">
          Back to the app
        </Link>
      </header>
      <main className="flex gap-(--space-16) justify-center items-start pt-[72px] pb-(--space-16)">
        <OwnerFlow state={state} />
        <aside className="relative w-[380px] flex flex-col gap-(--space-3) px-(--space-6) py-[22px] bg-bg-surface rounded-[6px] drop-shadow-card inset-shadow-highlight" aria-label="What Pango can and can’t do">
          <p className="type-label-mono text-brand-pango">WHAT PANGO CAN AND CAN’T DO</p>
          {can.map((t) => (
            <p key={t} className="flex gap-(--space-3) items-start type-body text-text-primary">
              <Mark kind="passed" size={20} label="can" />
              <span className="flex-1">{t}</span>
            </p>
          ))}
          {cannot.map((t) => (
            <p key={t} className="flex gap-(--space-3) items-start type-body text-text-primary">
              <Mark kind="blocked" size={20} label="can’t" />
              <span className="flex-1">{t}</span>
            </p>
          ))}
          <Mascot pose="Walking" size={120} className="absolute left-[270px] top-[-104px]" />
        </aside>
      </main>
    </div>
  );
}

export default function SetupPage({ searchParams }: { searchParams: Q }) {
  return (
    <Suspense fallback={null}>
      <Resolved searchParams={searchParams} />
    </Suspense>
  );
}

async function Resolved({ searchParams }: { searchParams: Q }) {
  const q = await searchParams;
  const state = (steps as string[]).includes(String(q.state)) ? (q.state as OwnerFlowState) : "connect";
  return <Setup state={state} />;
}
