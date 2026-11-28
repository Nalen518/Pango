"use client";
import { useShownAccount, useSnapshot } from "@/lib/useAccount";
import { LimitsView } from "./LimitsView";

// Limits read from Base Sepolia every 4 s (F2), read only: changing them is the owner flow (F3).
export function LiveLimits({ account }: { account?: string }) {
  const snap = useSnapshot(useShownAccount(account)).data;
  return <LimitsView state="visitor" live={snap} unlinked={!snap} />;
}
