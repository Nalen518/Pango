import Link from "next/link";
import type { ReactNode } from "react";
import { Mark } from "@/components/Mark";
import { Mascot } from "@/components/Mascot";
import { OwnerFlow, type OwnerFlowState } from "@/components/OwnerFlow";
import { TestnetBanner } from "@/components/TestnetBanner";
import { sampleAccount } from "@/components/AppShell";

// Owner setup layout (Figma page 78:2): the flow on the left, what Pango can and can't do on the right.
// `flow` replaces the static step with the live owner flow; `notice` sits above it.
const can = ["Buy and sell tNVDA and tAAPL inside your limits", "Pull only what one trade needs, then send the result straight back"];
const cannot = ["Withdraw or send your money anywhere else", "Change your limits or its own permission", "Trade at all once you pause or revoke"];

export function SetupView({ state, flow, notice, account }: { state: OwnerFlowState; flow?: ReactNode; notice?: ReactNode; account?: string }) {
  // Before an owner wallet is connected the visitor banner shows.
  const role = state === "connect" || state === "not-base-account" ? "visitor" : "owner";
  return (
    <div className="flex flex-col min-h-full bg-bg-page">
      <TestnetBanner role={role} account={account ?? sampleAccount} />
      <header className="flex items-center justify-between px-(--space-8) py-[14px] border-b border-border-default">
        <p className="flex gap-(--space-2) items-center">
          <Link href="/" aria-label="Pango, back to the home page" className="flex gap-(--space-2) items-center type-wordmark text-text-primary">
            <Mark kind="pango" size={28} />
            Pango
          </Link>
          <span className="type-body text-text-secondary">· Setting up your account</span>
        </p>
        <Link href="/console" className="type-body-strong text-text-primary px-(--space-6) py-[11px] rounded-full">
          Back to the app
        </Link>
      </header>
      <main className="flex gap-(--space-16) justify-center items-start pt-[72px] pb-(--space-16)">
        <div className="flex flex-col gap-(--space-6)">
          {notice}
          {flow ?? <OwnerFlow state={state} />}
        </div>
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

