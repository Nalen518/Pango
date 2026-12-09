"use client";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Role } from "@/components/AppShell";
import type { OwnerFlowCopy } from "@/components/OwnerFlow";
import { useShownAccount, useSnapshot } from "@/lib/useAccount";
import { useIsOwner, useWallet } from "@/lib/useWallet";
import { WalletError, asRejected, batchData, pauseCall, permissionSlots, revokeCalls, send } from "@/lib/wallet";
import { liveOverview } from "./overviewData";
import { OverviewView, type ConfirmKind } from "./OverviewView";

// The Overview read from Base Sepolia every 4 s (F2), with the owner's Pause, Resume and Revoke (F3). With no account
// known yet it shows the sample, labelled. The role comes from the connected wallet, never from the URL.
export function LiveOverview({ confirm, account }: { role?: Role; confirm?: ConfirmKind; account?: string }) {
  const router = useRouter();
  const w = useWallet();
  const shown = useShownAccount(account);
  const snap = useSnapshot(shown);
  const owner = useIsOwner(shown);
  // Tied to one dialog: a failed Pause must not show up inside Revoke.
  const [step, setStep] = useState<{ kind: ConfirmKind; busy?: string; failed?: string; hash?: string }>();
  const now = step?.kind === confirm ? step : undefined;
  const close = account ? `/overview?account=${account}` : "/overview";
  // Owner only: is any permission live? None means nothing to revoke, so Overview offers Setup instead (no dialog).
  const slots = useQuery({ queryKey: ["slots", shown], queryFn: () => permissionSlots(shown!), enabled: owner && !!shown, refetchInterval: 10_000 });
  const revoked = owner && !!slots.data && slots.data.every((x) => !x.live.length);

  const run = async (kind: ConfirmKind) => {
    setStep({ kind, busy: "Waiting for MetaMask" });
    try {
      let calls;
      if (kind === "revoke") {
        calls = revokeCalls(await permissionSlots(shown!));
        if (!calls.length) throw new WalletError("failed", "There is nothing to revoke. Pango has no live cap on this wallet.");
      } else calls = pauseCall(kind === "pause");
      await send(w.provider!, w.signer!, shown!, batchData(calls), () => setStep({ kind, busy: "Waiting for Base Sepolia" }));
      // Never claim a revoke from the receipt alone: read back that no cap is live.
      if (kind === "revoke" && (await permissionSlots(shown!)).some((x) => x.live.length)) {
        throw new WalletError("failed", "The transaction is confirmed, but Base Sepolia still shows a live cap. Check Overview in a few seconds, and revoke again if it is still there.");
      }
      await Promise.all([snap.refetch(), slots.refetch()]);
      setStep(undefined);
      router.push(close, { scroll: false });
    } catch (e) {
      const err = asRejected(e);
      const known = err instanceof WalletError ? err : new WalletError("failed", "Base Sepolia or MetaMask did not answer. Check the Overview before trying again.");
      setStep({ kind, failed: known.errorName ? `${known.message} Reason: ${known.errorName}.` : known.message, hash: known.hash });
    }
  };
  const copy: OwnerFlowCopy | undefined = !owner
    ? { lines: [["Only the owner", "Connect the MetaMask that owns this account on Setup."]], buttons: [["Close", "ghost"]] }
    : now?.busy
      ? { buttons: [[now.busy, "primary", true]] }
      : now?.failed
        ? { lines: [["What happened", now.failed], ...(now.hash ? [["Transaction", `${now.hash.slice(0, 6)}…${now.hash.slice(-4)}`, `https://sepolia.basescan.org/tx/${now.hash}`] as [string, string, string]] : [])] }
        : undefined;

  const s = snap.data;
  return (
    <OverviewView
      role={owner ? "owner" : "visitor"}
      state="normal"
      confirm={confirm}
      closeHref={close}
      data={s ? liveOverview(s) : undefined}
      unlinked={!s}
      paused={s?.paused}
      account={owner && shown ? `${shown.slice(0, 6)}…${shown.slice(-4)}` : undefined}
      revoked={revoked}
      action={confirm && { run: () => void run(confirm), copy }}
    />
  );
}
