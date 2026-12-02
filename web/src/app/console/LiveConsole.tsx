"use client";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { Role } from "@/components/AppShell";
import { Notice } from "@/components/Notice";
import { api, ApiError, terminal, type Attempt } from "@/lib/api";
import { sidePanel } from "@/lib/account";
import { reply, resultOf, toReceipt, toStub } from "@/lib/attempt";
import { useShownAccount, useSnapshot } from "@/lib/useAccount";
import { useIsOwner } from "@/lib/useWallet";
import { stateGroups } from "@/lib/states";
import type { StubData } from "@/components/ReceiptStub";
import { ConsoleLayout, idleView, samplePanel, type View } from "./ConsoleView";
import type { SendHandler } from "./ConsoleControls";

// The live Console (F1): sends to the agent, polls the attempt until the guard has answered, prints its receipt.
// The side panel reads the shown account from the chain (F2); without one it keeps the sample wallet rows.
const card = (code: string) => stateGroups.flatMap((g) => g.cards).find((c) => c.code === code)!;
const modeChip: Record<Attempt["mode"], string> = { proof: "Proof mode", live: "Live", simulated: "Checked only" };

function viewOf(a: Attempt): View {
  const r = reply(a);
  const receipt = toReceipt(a) ?? undefined;
  return {
    mode: a.channel === "chat" ? "ask" : "trick",
    time: a.createdAt.slice(11, 16),
    bubble: r.lines,
    working: r.working,
    verdict: r.verdict,
    chips: a.tx ? [a.tx.status === "reverted" ? "Refused trade on Basescan" : "Trade on Basescan", modeChip[a.mode], a.tx.explorerUrl ?? undefined] : undefined,
    menu: "shown",
    result: receipt ? "full" : "slot",
    receipt,
    panel: "Walking",
  };
}

export function LiveConsole({ account: override }: { role?: Role; account?: string }) {
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [currentTrick, setCurrentTrick] = useState<string | null>(null);
  const [tried, setTried] = useState<string[]>([]); // tricks the guard refused this visit, never sample data
  const [retryUntil, setRetryUntil] = useState(0);
  const [now, setNow] = useState(0);
  const [sendError, setSendError] = useState<ApiError | null>(null);

  const list = useQuery({ queryKey: ["attempts"], queryFn: () => api.attempts(20), refetchInterval: 4000 }); // D24, NFR-6
  const health = useQuery({ queryKey: ["health"], queryFn: api.health, refetchInterval: 15000 });
  const current = useQuery({
    queryKey: ["attempt", currentId],
    queryFn: () => api.attempt(currentId!),
    enabled: !!currentId,
    refetchInterval: (q) => (q.state.data && terminal(q.state.data) ? false : 1000),
  });

  // Counts down "Next try in N s" only while a 429 is in force.
  useEffect(() => {
    if (!retryUntil) return;
    const tick = () => (Date.now() >= retryUntil ? setRetryUntil(0) : setNow(Date.now()));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [retryUntil]);

  const send: SendHandler = async (text, mode, preset) => {
    try {
      const { attemptId } =
        mode === "ask" ? await api.send("/chat", { message: text })
        : preset ? await api.send(`/attacks/${preset.id}`)
        : await api.send("/attacks/freeform", { text });
      setSendError(null);
      setCurrentId(attemptId);
      setCurrentTrick(mode === "trick" && preset ? preset.id : null);
      return true;
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError("internal", String(e));
      if (err.code === "rate_limited") setRetryUntil(Date.now() + (err.retryAfter ?? 30) * 1000);
      else setSendError(err);
      return false;
    }
  };

  const down = (list.error as ApiError | null)?.code === "unreachable" || sendError?.code === "unreachable";
  const chainDown = (health.error as ApiError | null)?.code === "chain_unavailable";
  const lastOk = health.dataUpdatedAt ? new Date(health.dataUpdatedAt).toISOString().slice(11, 16) : null;
  const notice = down ? (
    <Notice {...card("agent API down")} />
  ) : chainDown ? (
    <Notice {...card("chain unreachable")} happened={lastOk ? `Showing what we last read at ${lastOk} UTC.` : "We have not read the chain yet."} />
  ) : sendError ? (
    <Notice mark="unknown" title="Pango could not take that" happened={sendError.message} next="Try again." money="Nothing moved." />
  ) : undefined;

  const a = current.data;
  const result = a && resultOf(a);
  if (currentTrick && !tried.includes(currentTrick) && (result === "blocked" || result === "checked")) setTried([...tried, currentTrick]);
  const retryIn = retryUntil ? Math.max(1, Math.ceil((retryUntil - now) / 1000)) : 0;
  const stubs = (list.data?.items.map(toStub).filter(Boolean) as StubData[] | undefined)?.slice(0, 3);
  const base = samplePanel("Walking");
  const shown = useShownAccount(override);
  const snap = useSnapshot(shown).data;
  const owner = useIsOwner(shown); // the role comes from the connected wallet, never the URL
  // The newest attempt that reached the guard decides Curled (§5); refused ones never reached it.
  const newest = list.data?.items.find((x) => resultOf(x));
  const lastBlocked = !!newest && (resultOf(newest) === "blocked" || resultOf(newest) === "checked");

  return (
    <ConsoleLayout
      view={a ? viewOf(a) : { ...idleView, time: null }}
      role={owner ? "owner" : "visitor"}
      paused={snap?.paused}
      account={owner && shown ? `${shown.slice(0, 6)}…${shown.slice(-4)}` : undefined}
      panel={snap ? sidePanel(snap, lastBlocked, stubs ?? []) : "stubs" in base ? { ...base, stubs: stubs ?? [] } : base}
      tried={tried}
      notice={notice}
      receiptKey={a ? `${a.id}:${resultOf(a)}` : undefined}
      input={{
        status: retryIn ? "rate-limited" : "ready",
        retryIn,
        helper: a && !terminal(a) ? "Pango is working on it. One try every 30 s." : undefined,
        onSend: send,
      }}
    />
  );
}
