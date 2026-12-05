"use client";
import { useState } from "react";
import { limitCalls } from "@/lib/limits";
import { useShownAccount, useSnapshot } from "@/lib/useAccount";
import { useIsOwner, useWallet } from "@/lib/useWallet";
import { WalletError, asRejected, batchData, send } from "@/lib/wallet";
import { LimitsView, liveValues, type LimitsForm } from "./LimitsView";

// Limits read from Base Sepolia every 4 s (F2). The owner edits them here and saves in one MetaMask transaction:
// simulated first, then only the changed guard settings are sent (lib/limits.ts).
export function LiveLimits({ account }: { account?: string }) {
  const w = useWallet();
  const shown = useShownAccount(account);
  const snap = useSnapshot(shown);
  const owner = useIsOwner(shown);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string>();
  const [note, setNote] = useState<string>();
  const s = snap.data;
  const r = s && owner ? limitCalls(s, liveValues(s).values, edits) : undefined;

  const save = async () => {
    if (!r?.calls.length || !shown) return;
    setNote(undefined);
    setBusy("Waiting for MetaMask");
    try {
      await send(w.provider!, w.signer!, shown, batchData(r.calls), () => setBusy("Waiting for Base Sepolia"));
      await snap.refetch();
      setEdits({});
      setNote("Saved on chain. PangoGuard uses the new limits from the next trade.");
    } catch (e) {
      const err = asRejected(e);
      const known = err instanceof WalletError ? err : new WalletError("failed", "Base Sepolia or MetaMask did not answer. Check the Overview before trying again.");
      setNote(known.errorName ? `${known.message} Reason: ${known.errorName}.` : known.message);
    } finally {
      setBusy(undefined);
    }
  };
  const form: LimitsForm | undefined = r && {
    edits,
    errors: r.errors,
    changed: r.changed,
    set: (label, value) => {
      setNote(undefined);
      setEdits((x) => ({ ...x, [label]: value }));
    },
    discard: () => {
      setEdits({});
      setNote(undefined);
    },
    save: () => void save(),
    busy,
    note,
  };
  return <LimitsView state="visitor" live={s} unlinked={!s} owner={owner} form={form} />;
}
