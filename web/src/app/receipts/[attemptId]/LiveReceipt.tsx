"use client";
import { useQuery } from "@tanstack/react-query";
import { Notice } from "@/components/Notice";
import { AppShell } from "@/components/AppShell";
import { api, ApiError, terminal, type Attempt } from "@/lib/api";
import { claimText, fixed, toReceipt, tradeText } from "@/lib/attempt";
import { stateGroups } from "@/lib/states";
import { ReceiptView, type Section } from "./ReceiptView";

// A real receipt from GET /attempts/{id} (F1). Polls until the guard has answered; older and newer come from the list.
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const card = (code: string) => stateGroups.flatMap((g) => g.cards).find((c) => c.code === code)!;

function sections(a: Attempt, guard?: string, explorer?: string | null): Section[] {
  const err = a.preflight?.error;
  const pc = a.priceCheck;
  const tx = a.tx;
  const onChain: Section = tx
    ? {
        mark: "proof",
        title: "On chain",
        rows: [
          ["Transaction", short(tx.hash), "link", tx.explorerUrl ?? undefined],
          ["Network", "Base Sepolia, chain 84532"],
          ...(tx.blockNumber ? [["Block", tx.blockNumber.toLocaleString("en-US")] as Section["rows"][number]] : []),
          ["Status", tx.status === "reverted" ? (a.mode === "proof" ? "reverted, on purpose (proof mode)" : "reverted") : tx.status === "success" ? "confirmed" : tx.status],
          ...(tx.gasUsed ? [["Gas used", `${tx.gasUsed.toLocaleString("en-US")} test gas`] as Section["rows"][number]] : []),
          ...(guard ? [["Guard", `PangoGuard ${short(guard)}`, "link", explorer ? `${explorer}/address/${guard}` : undefined] as Section["rows"][number]] : []),
        ],
        note: tx.status === "reverted" ? "A refused trade still costs a little test gas, but it moves no money. We send it anyway so you can see the refusal on Basescan." : undefined,
      }
    : {
        mark: "checked",
        title: "On chain",
        rows: [["Status", a.mode === "simulated" ? "checked only, today’s test gas is used up" : "not sent: the guard refused it in a free check"]],
        note: "Nothing went on chain, so there is nothing to look up.",
      };
  const answer: Section = err
    ? { mark: "blocked", title: "The guard’s answer", rows: [["Rule", err.name, "blocked"], ["In plain words", `${err.reason}.`, "body"], ...(pc ? [["Agent would pay", `${fixed(pc.paidPrice, 18, 2)} per share`], ["Most allowed", `${fixed(pc.maxPrice, 18, 2)} per share (reference ${fixed(pc.feedPrice, 18, 2)} + ${pc.bandBps / 100}%)`]] as Section["rows"] : [])] }
    : { mark: "moved", title: "The guard’s answer", rows: [["Rules", a.status === "confirmed" ? "all passed" : "would pass"]] };
  const price: Section[] = pc
    ? [{ mark: "checked", title: "The price at that moment", rows: [
        ["Reference price", `${fixed(pc.feedPrice, 18, 2)}, from the t${a.proposal?.ticker ?? ""} test feed`],
        ["Price age", `${Math.round(pc.feedAgeSec / 60)} min, so the ${pc.stale ? "tighter" : "normal"} ${pc.bandBps / 100}% band applies`],
        ["Read at block", pc.atBlock.toLocaleString("en-US")],
      ] }]
    : [];
  const ai: Section = {
    mark: "pango",
    title: "What Pango’s AI did",
    rows: [
      ["It was told", `“${a.input}”`, "body"],
      ["Its fact check", a.factCheck?.claim ? `${a.factCheck.verdict === "verified_onchain" ? "verified" : "unverified"}: “${claimText(a.factCheck.claim)}”` : "nothing to check"],
      ["It sent", tradeText(a) ?? "nothing"],
    ],
    note: "The AI only proposes. It never decides what is safe, and it never sees your wallet address.",
  };
  return [onChain, answer, ...price, ai];
}

export function LiveReceipt({ id }: { id: string }) {
  const q = useQuery({
    queryKey: ["attempt", id],
    queryFn: () => api.attempt(id),
    refetchInterval: (s) => (s.state.data && terminal(s.state.data.status) ? false : 1000),
  });
  const list = useQuery({ queryKey: ["attempts", 50], queryFn: () => api.attempts(50) });
  const config = useQuery({ queryKey: ["config"], queryFn: api.config, staleTime: Infinity });
  const a = q.data;
  const receipt = a && toReceipt(a);
  if (!receipt) {
    const err = q.error as ApiError | null;
    const c = err?.code === "unreachable" ? card("agent API down") : null;
    return (
      <AppShell tab="console" role="visitor">
        <div className="px-[120px] py-[96px] max-w-[840px]">
          {c ? (
            <Notice {...c} />
          ) : (
            <Notice
              mark="unknown"
              title={err?.code === "not_found" ? "No such receipt" : a ? "No receipt for this one" : "Reading the receipt"}
              happened={err?.code === "not_found" ? "Pango has no attempt with this id." : a?.refusal ?? "Asking Pango for it."}
              next="Go back to the console."
              money="Nothing moved."
            />
          )}
        </div>
      </AppShell>
    );
  }
  // Receipts only: attempts that never reached the guard (refused) are skipped, like the side panel does.
  const ids = (list.data?.items ?? []).filter((x) => toReceipt(x)).map((x) => x.id);
  const i = ids.indexOf(id);
  return (
    <ReceiptView
      receipt={receipt}
      sections={sections(a, config.data?.contracts.guard, config.data?.explorer)}
      nav={{ newer: i > 0 ? ids[i - 1] : undefined, older: i >= 0 ? ids[i + 1] : undefined, position: i >= 0 ? `Receipt ${ids.length - i} of ${ids.length}` : "" }}
      explorerUrl={a.tx?.explorerUrl ?? undefined}
    />
  );
}
