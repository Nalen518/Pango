"use client";
import { AppShell, type Role } from "@/components/AppShell";
import { Notice } from "@/components/Notice";
import { PangoCapsule } from "@/components/PangoCapsule";
import { pose } from "@/lib/account";
import type { Snapshot } from "@/lib/chain";
import { useShownAccount, useSnapshot } from "@/lib/useAccount";
import { useIsOwner } from "@/lib/useWallet";
import { WeightsSection, type Rail } from "./PortfolioView";

// Portfolio read from Base Sepolia (F2): the real weights against the owner's bounds, and the targets once research
// has committed them. shortcut: the seesaw hero, the trade plan and the rebalance history need GET /loop and the
// rebalance attempts; they come back with F4. Until targets exist the screen says so (decided Nov 29 by Nalen518).
const names: Record<string, string> = { tNVDA: "Pango Test NVDA, not NVIDIA stock", tAAPL: "Pango Test AAPL, not Apple stock" };
const noTargets = (s: Snapshot) => /^0x0+$/.test(s.researchHash);

function rails(s: Snapshot): Rail[] {
  const targets = !noTargets(s);
  const one = (n: number) => Math.round(n * 10) / 10;
  const stocks = s.stocks.map((x): Rail => {
    const now = (x.weight ?? 0) / 100;
    const target = targets ? x.target / 100 : undefined;
    const diff = target === undefined ? null : one(now - target);
    return {
      sym: x.symbol,
      name: names[x.symbol] ?? x.symbol,
      bounds: [x.bounds[0] / 100, x.bounds[1] / 100],
      target,
      now,
      label: diff === null || diff === 0 ? `now ${one(now)}%` : `now ${one(now)}%, ${Math.abs(diff)} ${diff > 0 ? "over" : "under"}`,
      labelDx: 20,
    };
  });
  const rest = one(100 - stocks.reduce((t, r) => t + r.now, 0));
  return [...stocks, { sym: "tUSDC", name: "the rest, kept in test dollars", now: rest, label: `now ${rest}%`, labelDx: 20 }];
}

export function LivePortfolio({ account }: { role?: Role; account?: string }) {
  const shown = useShownAccount(account);
  const snap = useSnapshot(shown).data;
  const role: Role = useIsOwner(shown) ? "owner" : "visitor";
  const p = snap && pose(snap, false);
  return (
    <AppShell tab="portfolio" role={role} paused={snap?.paused} capsule={<PangoCapsule pose={p?.pose} words={snap && noTargets(snap) ? "No targets yet" : "All clear"} />}>
      <div className="flex flex-col gap-(--space-12) px-[120px] pt-(--space-12) pb-[72px]">
        <header className="flex flex-col gap-(--space-2)">
          <h1 className="type-h1 text-text-primary">Pango keeps the mix on target.</h1>
          <p className="type-body-lg text-text-secondary">
            Targets come from the research. Your bounds are the hard edges. When a stock drifts more than 5 points, Pango trades it back.
          </p>
          {!snap && <p className="type-label text-text-secondary">Reading the account from Base Sepolia.</p>}
        </header>
        {snap && noTargets(snap) && (
          <Notice
            mark="open"
            title="No targets yet"
            happened="Research has not set targets on chain, so Pango does not rebalance."
            next="Targets appear here once research runs."
            money="Safe in your wallet. The guard still checks every trade."
          />
        )}
        {snap && <WeightsSection role={role} rails={rails(snap)} />}
      </div>
    </AppShell>
  );
}
