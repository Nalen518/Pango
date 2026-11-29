"use client";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { Address, Hex } from "viem";
import { Notice } from "@/components/Notice";
import { OwnerFlow, type OwnerFlowCopy, type OwnerFlowState } from "@/components/OwnerFlow";
import { api, ApiError } from "@/lib/api";
import { fixed } from "@/lib/attempt";
import { ADDR } from "@/lib/chain";
import { useSnapshot } from "@/lib/useAccount";
import { useWallet } from "@/lib/useWallet";
import { FACTORY, WalletError, approveCalls, asRejected, batchData, createData, permission, permissionSlots, send, setupCalls } from "@/lib/wallet";
import { SetupView } from "./SetupView";

// The live owner flow (F3, D34). The step comes from chain state, never from a wizard, so a wallet that is already
// set up (the demo owner) lands on "active" and nothing is sent twice. What each step does is on screen before
// MetaMask opens, every send is simulated first, and the result is read back from the chain.
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const txUrl = (h: Hex) => `https://sepolia.basescan.org/tx/${h}`;
const gasOnly = "One MetaMask transaction, test gas only.";

type Busy = { phase: "signing" | "submitting" | "registering"; what: string };
/** `lines` say exactly what did and did not happen: a sent transaction or an approved cap is never "nothing changed". */
type Failure = { rejected?: boolean; title: string; lines: NonNullable<OwnerFlowCopy["lines"]> };

function explain(e: unknown): Failure {
  const err = asRejected(e);
  if (!(err instanceof WalletError)) return { title: "That didn’t go through", lines: [["What happened", "Base Sepolia or MetaMask did not answer."], ["What to do", "Try again."]] };
  if (err.code === "rejected") return { rejected: true, title: "You said no in your wallet", lines: [["Money moved", "None. Nothing changed."], ["What to do", "Try again when you are ready."]] };
  if (err.code === "pending" && err.hash)
    return { title: "Sent, not confirmed yet", lines: [["What happened", err.message], ["Transaction", short(err.hash), txUrl(err.hash)], ["What to do", "Wait for it to finish, then read the wallet again."]] };
  return { title: "That didn’t go through", lines: [["What happened", err.errorName ? `${err.message} Reason: ${err.errorName}.` : err.message], ["What to do", "Try again."]] };
}

export function LiveSetup() {
  const w = useWallet();
  const mine = w.deployed && w.owned ? w.account : undefined;
  const snap = useSnapshot(mine);
  const slots = useQuery({ queryKey: ["slots", mine], queryFn: () => permissionSlots(mine!), enabled: !!mine });
  const { data: cfg } = useQuery({ queryKey: ["config"], queryFn: api.config, staleTime: Infinity });
  const [busy, setBusy] = useState<Busy | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [agent, setAgent] = useState<"registered" | "not-demo" | null>(null);
  const [proof, setProof] = useState<Hex>();

  const s = snap.data;
  const configured = !!s && s.agent.toLowerCase() === ADDR.agent.toLowerCase() && s.mandate[1] > 0n && s.stocks.every((x) => x.cfg.allowed);
  const live = !!slots.data?.every((x) => x.live.length > 0);
  const reread = () => Promise.all([w.refresh(), snap.refetch(), slots.refetch()]);

  const guard = async (work: () => Promise<void>) => {
    setFailure(null);
    try {
      await work();
    } catch (e) {
      setFailure(explain(e));
    } finally {
      setBusy(null);
    }
  };

  /** One wallet action. `build` runs on the click, so it uses the chain as it is now, not the last poll. */
  const run = (what: string, build: () => Promise<{ to: Address; data: Hex }>, after?: () => Promise<void>) =>
    guard(async () => {
      setBusy({ phase: "signing", what });
      const { to, data } = await build();
      setProof(await send(w.provider!, w.signer!, to, data, () => setBusy({ phase: "submitting", what })));
      await after?.();
      await reread().catch(() => {}); // the transaction is confirmed; a failed re-read must not say otherwise
    });

  /** Tell the agent about the live caps (D31). Safe to repeat: it only stores permissions that are already on chain. */
  const register = async () => {
    setBusy({ phase: "registering", what: "" });
    const now = await permissionSlots(mine!);
    // A confirmed transaction is not proof: the manager accepts an approve() that changes nothing. Read it back.
    if (now.some((x) => !x.live.length)) throw new WalletError("failed", "The transaction is confirmed, but Base Sepolia does not show all three caps yet. Wait a few seconds and read the wallet again.");
    for (const x of now) {
      try {
        await api.permission(permission(mine!, x.token, x.live[0]));
      } catch (e) {
        // The spender and token are ours, so this refusal can only be about the account: not the demo owner.
        if (e instanceof ApiError && e.message.startsWith("That permission is not for this account")) return setAgent("not-demo");
        const why = e instanceof ApiError && e.code === "rate_limited" ? `Pango takes one request at a time. Try again in ${e.retryAfter} s.` : "Pango’s agent could not store them.";
        throw new WalletError("failed", `Your caps are approved on chain, and you can revoke them on Overview. ${why}`);
      }
    }
    setAgent("registered");
  };

  let state: OwnerFlowState;
  let copy: OwnerFlowCopy = {};
  let action: (() => void) | undefined;
  type Mark3 = NonNullable<OwnerFlowCopy["perms"]>[number];
  const all3 = (x: Mark3) => [x, x, x];

  if (failure) {
    state = failure.rejected ? "rejected" : "could-not-submit";
    copy = { title: failure.title, lines: failure.lines, buttons: [["Read the wallet again", "primary"]] };
    action = () => void reread().catch(() => {}).then(() => setFailure(null));
  } else if (busy) {
    state = busy.phase === "signing" ? "signing" : "submitting";
    copy =
      busy.phase === "signing"
        ? { title: "Confirm in MetaMask", perms: undefined, lines: [["You are", busy.what], ["Waiting for", "Your MetaMask window."]], buttons: [["Waiting for MetaMask", "primary", true]] }
        : busy.phase === "submitting"
          ? { title: "Waiting for Base Sepolia", perms: undefined, lines: [["You are", busy.what], ["What happens", "MetaMask sent it. Now it needs a block, about 2 s."]] }
          : { title: "Registering with Pango", perms: all3(["sending", "registering", "waiting"]), lines: [["What happens", "Pango’s agent checks your three caps on chain and stores them."], ["Money moves", "No."]] };
  } else if (w.provider === undefined) {
    state = "connect";
    copy = { title: "Looking for MetaMask", lines: [["What happens", "This page asks your browser for MetaMask. Nothing connects yet."]], buttons: [["Looking for MetaMask", "primary", true]] };
  } else if (w.provider === null) {
    state = "not-base-account";
    copy = { title: "MetaMask is not installed", lines: [["What happened", "This browser has no MetaMask."], ["What to do", "Install MetaMask to set up an account, or watch the demo account as a visitor."]], buttons: [] };
  } else if (!w.signer) {
    state = "connect";
    copy = {
      title: "Connect MetaMask",
      lines: [
        ["Why MetaMask", "New Base Accounts can’t send on Base Sepolia yet. MetaMask controls a Coinbase Smart Wallet that can give Pango caps you can revoke."],
        ["It costs", "Nothing. Connecting is free."],
      ],
      buttons: [["Connect MetaMask", "primary"]],
    };
    action = () => void guard(w.connect);
  } else if (!w.account || (mine && (!s || !slots.data))) {
    state = "connect";
    copy = { title: "Reading your wallet", lines: [["What happens", "Reading your smart wallet from Base Sepolia. If this takes long, read it again."]], buttons: [["Read again", "secondary"]] };
    action = () => void guard(async () => void (await reread()));
  } else if (w.deployed && !w.owned) {
    state = "not-base-account";
    copy = {
      title: "This smart wallet can’t be set up here",
      lines: [["What happened", `${short(w.account)} must be owned by your MetaMask and by Coinbase’s spend permission contract. One of them is not an owner.`], ["What to do", "Use another MetaMask account."]],
      buttons: [],
    };
  } else if (!w.deployed) {
    state = "set-limits";
    copy = {
      title: "Create your smart wallet",
      lines: [
        ["What it is", `A Coinbase Smart Wallet at ${short(w.account)}. Your MetaMask owns it, with Coinbase’s spend permission contract, which can only pull inside caps you approve.`],
        ["It costs", gasOnly],
        ["Money moves", "No."],
      ],
      buttons: [["Create in MetaMask", "primary"]],
    };
    action = () => void run("creating your smart wallet", async () => ({ to: FACTORY, data: createData(w.signer!, w.nonce) }));
  } else if (!configured) {
    state = "set-limits";
    copy = {
      lines: [
        ["Agent", `Pango agent ${short(ADDR.agent)}`],
        ["Limits", "100 tUSDC per trade. 250 a day for buys, 150 a day for sells."],
        ["Each stock", "At most 1.5 shares, 10 to 40% of the mix. Price within 1%, or 0.25% when it is old."],
        ["It costs", gasOnly],
        ["Money moves", "No."],
      ],
      buttons: [["Save in MetaMask", "primary"]],
    };
    action = () => void run("saving your agent and limits", async () => ({ to: mine!, data: batchData(setupCalls()) }));
  } else if (!live) {
    state = "allow-spending";
    copy = {
      perms: slots.data!.map((x): Mark3 => (x.live.length ? ["allowance", "active"] : ["allowance", "to approve"])),
      lines: [
        ["Your money", "Stays in your wallet. PangoGuard pulls only what one trade needs and sends the result straight back."],
        ["How long", "Each cap resets every day and has no end date. It lasts until you revoke it."],
        ["It costs", gasOnly],
        ["Money moves", "No, not now."],
        ["Change your mind", "Revoke any time on Overview."],
      ],
      buttons: [["Approve in MetaMask", "primary"]],
    };
    action = () => void run("approving your caps", async () => ({ to: mine!, data: batchData(approveCalls(mine!, await permissionSlots(mine!))) }), register);
  } else {
    state = "active";
    const usd = (v: bigint) => fixed(v.toString(), 6, 0);
    copy = {
      title: agent === "not-demo" ? "Your wallet is set up" : "Pango can trade within your limits",
      perms: all3(["allowance", "active"]),
      lines: [
        ["Main limits", `${usd(s!.mandate[0])} per trade, ${usd(s!.mandate[1])} a day buys, ${usd(s!.mandate[2])} a day sells`],
        ["Wallet ceiling", `${usd(s!.permissions[0].allowance)} tUSDC a day`],
        ...(proof ? [["Proof", short(proof), txUrl(proof)] as [string, string, string]] : []),
      ],
      // The agent has no "is this registered?" endpoint, so registering stays available and is safe to repeat.
      buttons: agent ? [] : [["Register with Pango again", "secondary"]],
    };
    action = () => void guard(register);
  }

  const notDemo = agent === "not-demo" || (!!mine && !!cfg?.owner && mine.toLowerCase() !== cfg.owner.toLowerCase());
  return (
    <SetupView
      state={state}
      account={w.account && short(w.account)}
      notice={
        notDemo && (
          <Notice
            mark="unknown"
            title="Pango trades for the demo account only"
            happened="You can set up and read your own wallet here, but Pango’s agent will not trade for it."
            next="Watch the demo account, or revoke any caps you approved on Overview."
            money="Safe in your wallet. Pango moves none of it."
          />
        )
      }
      flow={<OwnerFlow state={state} copy={copy} onPrimary={action} />}
    />
  );
}
