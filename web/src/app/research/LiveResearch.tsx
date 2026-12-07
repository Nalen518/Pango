"use client";
import type { Role } from "@/components/AppShell";
import { Notice } from "@/components/Notice";
import { AGENT_API } from "@/lib/api";
import { ADDR } from "@/lib/chain";
import type { Report } from "@/lib/research";
import { stateGroups } from "@/lib/states";
import { useShownAccount, useSnapshot } from "@/lib/useAccount";
import { useResearch } from "@/lib/useResearch";
import { useIsOwner } from "@/lib/useWallet";
import { ResearchShell, ResearchView, researchSteps, type ResearchData } from "./ResearchView";

// Research read live (F4): the report committed under the account's research hash, hashed in the browser from the
// bytes as received and compared with the hash on chain (API-CONTRACT 4.5). Only what the report holds is shown: an
// empty thesis, news or source list stays hidden (no AI model is attached yet, so those are empty for now).
const card = (code: string) => stateGroups.flatMap((g) => g.cards).find((c) => c.code === code)!;
const names: Record<string, string> = { NVDA: "Pango Test NVDA, not NVIDIA stock", AAPL: "Pango Test AAPL, not Apple stock" };
const short = (h: string) => `${h.slice(0, 6)}…${h.slice(-4)}`;
const pct = (bps: number) => Math.round(bps) / 100; // bps are integers, so this is exact to 0.01%
const signed = (bps: number) => `${bps > 0 ? "+" : bps < 0 ? "−" : ""}${Math.abs(bps / 100).toFixed(1)}%`; // a real minus sign, never a hyphen
const day = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const when = (sec: bigint) => {
  const d = new Date(Number(sec) * 1000);
  return `${day(d.toISOString())}, ${d.toISOString().slice(11, 16)} UTC`;
};
const host = (url: string) => {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
};

/** The page's data from a report. Note slots 0 to 2 thread to the first stock, 3 and 4 to the second. */
function toData(r: Report, onChain: string, fetched: string, problems: string[], setAt: bigint | undefined, verified: boolean): ResearchData {
  const tickers = r.signals.map((s) => s.ticker).slice(0, 2);
  const notes: ResearchData["notes"] = [null, null, null, null, null];
  r.signals.slice(0, 2).forEach((s, k) => {
    const fm = s.feedMomentum;
    notes[k * 3] = [`${s.ticker} feed`, fm && fm.changeBps != null ? `7 day trend ${signed(fm.changeBps)}` : "price trend unavailable"];
    (s.news ?? []).slice(0, k ? 1 : 2).forEach((n, j) => (notes[k * 3 + 1 + j] = [`News: ${n.title}`, day(n.publishedAt)]));
  });
  const band = r.llmBandBps;
  const weights = tickers.map((t) => {
    const base = r.baselineBps[t];
    const b = r.bounds[t];
    return {
      sym: `t${t}`,
      name: names[t] ?? `t${t}`,
      start: pct(base),
      ai: pct(r.llmProposalBps[t]),
      final: pct(r.weightsBps[t]),
      band: [Math.max(0, pct(base - band)), Math.min(50, pct(base + band))] as [number, number],
      bounds: [pct(b.minBps), pct(b.maxBps)] as [number, number],
      reason: r.reasons[t]?.text ?? "",
      // An unverified report may have been swapped: show where its sources point, but never link to them.
      sources: (r.reasons[t]?.sources ?? []).map((u): [string, string] => [host(u), verified && /^https:\/\//.test(u) ? u : "#"]),
    };
  });
  const sig = (t: string) => r.signals.find((s) => s.ticker === t);
  const row = (label: string, f: (t: string) => string): [string, string, string] => [label, f(tickers[0]), f(tickers[1])];
  const thesis = Object.values(r.thesis ?? {}).filter((x) => x.trim()).join(" ");
  return {
    onChain: short(onChain),
    fetched: short(fetched),
    notes,
    targets: tickers.map((t) => [`t${t}`, pct(r.weightsBps[t])]),
    thesis: thesis ? `“${thesis}”` : null,
    weights,
    rest: pct(10_000 - tickers.reduce((a, t) => a + r.weightsBps[t], 0)),
    columns: [`t${tickers[0]}`, `t${tickers[1]}`],
    signals: [
      row("Price trend, 7 days", (t) => (sig(t)?.feedMomentum?.changeBps != null ? signed(sig(t)!.feedMomentum!.changeBps!) : "unavailable")),
      // Hidden while no stock has a premium: the agent does not read one for test tokens (Dec 5).
      ...(tickers.some((t) => sig(t)?.navPremium?.status === "ok" && sig(t)!.navPremium!.bps != null)
        ? [row("Premium over NAV", (t) => (sig(t)?.navPremium?.status === "ok" && sig(t)!.navPremium!.bps != null ? `${pct(sig(t)!.navPremium!.bps!)}%` : "unavailable"))]
        : []),
      row("Split or dividend soon", (t) => (sig(t)?.corporateAction?.pending ? "scheduled" : "none")),
      row("News items read", (t) => String(sig(t)?.news?.length ?? 0)),
    ],
    scoreLine: `Score rule ${r.scoringVersion.replace(/^score-/, "")} · set ${setAt ? when(setAt) : day(r.createdAt)} · AI band ±${pct(band)} points`,
    steps: researchSteps(`${pct(r.baselineBps[tickers[0]])}% and ${pct(r.baselineBps[tickers[1]])}%`, String(pct(band))),
    bandOk: problems.length === 0,
    reportUrl: `${AGENT_API}/research/${onChain}/report.json`,
    eventsUrl: `https://sepolia.basescan.org/address/${ADDR.guard}#events`,
  };
}

export function LiveResearch({ account }: { role?: Role; account?: string }) {
  const shown = useShownAccount(account);
  const snap = useSnapshot(shown).data;
  const role: Role = useIsOwner(shown) ? "owner" : "visitor";
  const c = useResearch(snap);
  if ((c.state === "verified" || c.state === "mismatch") && c.report)
    return <ResearchView role={role} verified={c.state === "verified"} data={toData(c.report, c.onChain, c.fetched, c.problems, snap?.lastTargetsAt, c.state === "verified")} />;
  if (c.state === "mismatch") {
    const m = card("research hash mismatch");
    return (
      <ResearchShell role={role} words="Report not verified">
        <Notice {...m} happened={`The report we fetched hashes to ${short(c.fetched)}. The hash on chain is ${short(c.onChain)}. Someone or something changed the report after the targets were set.`} />
      </ResearchShell>
    );
  }
  if (c.state === "unreachable") return <ResearchShell role={role} words="Can’t reach Pango"><Notice {...card("agent API down")} /></ResearchShell>;
  if (c.state === "missing")
    return (
      <ResearchShell role={role} words="No report">
        <Notice
          mark="unknown"
          title="No report for these targets"
          happened={`The targets on chain point to research ${short(snap!.researchHash)}. Pango has no report stored for it.`}
          next="Wait for the next research run. The targets on chain still hold."
          money="Nothing changes. The guard enforces your bounds whatever the report says."
        />
      </ResearchShell>
    );
  if (c.state === "none")
    return (
      <ResearchShell role={role} words="No targets yet">
        <Notice mark="open" title="No targets yet" happened="Research has not set targets on chain, so Pango does not rebalance." next="Targets appear here once research runs." money="Safe in your wallet. The guard still checks every trade." />
      </ResearchShell>
    );
  return (
    <ResearchShell role={role} words="Reading">
      <p className="type-label text-text-secondary">Reading the account from Base Sepolia.</p>
    </ResearchShell>
  );
}
