"use client";
import { useShownAccount, useSnapshot } from "@/lib/useAccount";
import { useIsOwner } from "@/lib/useWallet";
import { LimitsView } from "./LimitsView";

// Limits read from Base Sepolia every 4 s (F2), read only: changing them is the owner flow (F3).
export function LiveLimits({ account }: { account?: string }) {
  const shown = useShownAccount(account);
  const snap = useSnapshot(shown).data;
  return <LimitsView state="visitor" live={snap} unlinked={!snap} owner={useIsOwner(shown)} />;
}
