"use client";
import type { Role } from "@/components/AppShell";
import { useShownAccount, useSnapshot } from "@/lib/useAccount";
import { liveOverview } from "./overviewData";
import { OverviewView } from "./OverviewView";

// The Overview read from Base Sepolia every 4 s (F2). With no account known yet it shows the sample, labelled.
export function LiveOverview({ role, confirm, account }: { role: Role; confirm?: "revoke" | "pause"; account?: string }) {
  const snap = useSnapshot(useShownAccount(account)).data;
  return <OverviewView role={role} state="normal" confirm={confirm} data={snap ? liveOverview(snap) : undefined} unlinked={!snap} />;
}
