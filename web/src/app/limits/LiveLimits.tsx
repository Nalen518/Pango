"use client";
import { useState } from "react";
import { formatUnits } from "viem";
import { api } from "@/lib/api";
import { ADDR, rememberCeiling } from "@/lib/chain";
import { ceilingValue, limitCalls } from "@/lib/limits";
import { useShownAccount, useSnapshot } from "@/lib/useAccount";
import { useIsOwner, useWallet } from "@/lib/useWallet";
import { WalletError, asRejected, batchData, ceilingCalls, permissionSlots, send } from "@/lib/wallet";
import { LimitsView, liveValues, type CeilingForm, type LimitsForm } from "./LimitsView";

/** A failed save as the sentence to show. */
function explain(e: unknown) {
  const err = asRejected(e);
  const known = err instanceof WalletError ? err : new WalletError("failed", "Base Sepolia or MetaMask did not answer. Check the Overview before trying again.");
  return known.errorName ? `${known.message} Reason: ${known.errorName}.` : known.message;
}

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
      setNote(explain(e));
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

  // D39: the wallet ceiling. One batch revokes the live tUSDC permission and approves the new amount, then the agent
  // is told through POST /permissions (it stores only a permission that is already live, so this comes second).
  const [cOpen, setCOpen] = useState(false);
  const [cText, setCText] = useState("");
  const [cBusy, setCBusy] = useState<string>();
  const [cNote, setCNote] = useState<string>();
  const [unsent, setUnsent] = useState(false);
  const cv = ceilingValue(cText);
  /** Post the live tUSDC permission as the chain has it now, so a retry after a pending send or a reload still works. */
  const tell = async () => {
    setCBusy("Registering with Pango");
    try {
      const live = (await permissionSlots(shown!)).find((x) => x.token === ADDR.usdc)?.live ?? [];
      if (live.length !== 1) throw new Error("no single live tUSDC permission");
      await api.permission(live[0]);
      setUnsent(false);
      setCNote("New ceiling saved. Pango uses it from the next trade.");
    } catch {
      // shortcut: the retry shows on this page only; after a reload the owner can save the change again or re-run Setup
      setUnsent(true);
      setCNote("Your new ceiling is on chain, but Pango’s agent has not stored it yet. Trades are refused until it does.");
    } finally {
      setCBusy(undefined);
    }
  };
  const saveCeiling = async () => {
    if (cv.value === undefined || !shown) return;
    const allowance = cv.value;
    setCNote(undefined);
    setCBusy("Waiting for MetaMask");
    try {
      const { calls } = ceilingCalls(shown, await permissionSlots(shown, allowance), allowance);
      await send(w.provider!, w.signer!, shown, batchData(calls), () => {
        rememberCeiling(shown, allowance); // once sent, even if unconfirmed: this browser can still find and revoke it
        setCBusy("Waiting for Base Sepolia");
      });
    } catch (e) {
      setCBusy(undefined);
      return setCNote(explain(e));
    }
    setCOpen(false);
    await tell();
    await snap.refetch().catch(() => {});
  };
  const ceiling: CeilingForm | undefined = s && owner
    ? {
        open: cOpen,
        value: cText,
        error: cOpen ? cv.error : undefined,
        changed: cv.value !== undefined && cv.value !== s.permissions[0].allowance,
        busy: cBusy,
        note: cNote,
        unsent,
        start: () => {
          setCText(formatUnits(s.permissions[0].allowance, 6));
          setCNote(undefined);
          setCOpen(true);
        },
        set: setCText,
        cancel: () => setCOpen(false),
        save: () => void saveCeiling(),
        resend: () => void tell(),
      }
    : undefined;
  return <LimitsView state="visitor" live={s} unlinked={!s} owner={owner} form={form} ceiling={ceiling} />;
}
