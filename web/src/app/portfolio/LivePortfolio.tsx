"use client";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { AppShell, type Role } from "@/components/AppShell";
import { Chip } from "@/components/Chip";
import { Mark, type MarkKind } from "@/components/Mark";
import { Notice } from "@/components/Notice";
import { PangoCapsule } from "@/components/PangoCapsule";
import { pose } from "@/lib/account";
import { api, terminal, type Attempt, type Loop } from "@/lib/api";
import { tradeText } from "@/lib/attempt";
import type { Snapshot } from "@/lib/chain";
import { useShownAccount, useSnapshot } from "@/lib/useAccount";
import { useResearch, type ResearchCheck } from "@/lib/useResearch";
import { useIsOwner } from "@/lib/useWallet";
import { WeightsSection, type Rail } from "./PortfolioView";

// Portfolio read from Base Sepolia (F2, F4): the real weights against the owner's bounds, where the targets came from
// (checked in the browser), the rebalance in progress, and the history from the agent's rebalance attempts and GET
// /loop. Until targets exist the screen says so (decided Nov 29 by Nalen518). The seesaw hero is left out (Dec 2).
const names: Record<string, string> = { tNVDA: "Pango Test NVDA, not NVIDIA stock", tAAPL: "Pango Test AAPL, not Apple stock" };
const noTargets = (s: Snapshot) => /^0x0+$/.test(s.researchHash);

function rails(s: Snapshot): Rail[] {
  const targets = !noTargets(s);
  const one = (n: number) => Math.round(n * 10) / 10;
  const stocks = s.stocks.map((x): Rail => {
    const now = (x.weight ?? 0) / 100;
    const target = targets ? x.target / 100 : undefined;
    const diff = target === undefined ? null : one(now - target);
    return {
      sym: x.symbol,
      name: names[x.symbol] ?? x.symbol,
      bounds: [x.bounds[0] / 100, x.bounds[1] / 100],
      target,
      now,
      label: diff === null || diff === 0 ? `now ${one(now)}%` : `now ${one(now)}%, ${Math.abs(diff)} ${diff > 0 ? "over" : "under"}`,
      labelDx: 20,
    };
  });
  const rest = one(100 - stocks.reduce((t, r) => t + r.now, 0));
  return [...stocks, { sym: "tUSDC", name: "the rest, kept in test dollars", now: rest, label: `now ${rest}%`, labelDx: 20 }];
}

const hhmm = (iso: string) => iso.slice(11, 16);
const stamp = (iso: string) => `${new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })} · ${hhmm(iso)}`;
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const pctOf = (bps: number) => Math.round(bps) / 100;

/** The rebalance runs, newest first: the attempts of one run share the idempotency key "rebalance-<run>-<step>".
 *  shortcut: reads the newest 50 attempts only; a busy Console can push older runs off. Page with `after` if needed. */
function runsOf(items: Attempt[]): Attempt[][] {
  const runs = new Map<string, Attempt[]>();
  for (const a of items) {
    if (a.channel !== "rebalance") continue;
    const run = (a.idempotencyKey ?? a.id).replace(/-\d+$/, "");
    runs.set(run, [...(runs.get(run) ?? []), a]);
  }
  return [...runs.values()].map((r) => r.sort((x, y) => x.createdAt.localeCompare(y.createdAt)));
}
const done = (a: Attempt) => a.status === "confirmed";
const refused = (a: Attempt) => terminal(a) && !done(a);

function Targets({ snap, check }: { snap: Snapshot; check: ResearchCheck }) {
  const parts = snap.stocks.map((s) => `${pctOf(s.target)}% ${s.symbol}`);
  const rest = pctOf(10_000 - snap.stocks.reduce((t, s) => t + s.target, 0));
  const at = new Date(Number(snap.lastTargetsAt) * 1000).toISOString();
  const h = snap.researchHash;
  return (
    <section className="flex gap-(--space-3) items-center pt-[20px] border-t border-border-default" aria-label="Where the targets came from">
      <Mark kind="pango" size={24} />
      <p className="flex-1 type-body text-text-primary">
        Targets {parts.join(", ")}, {rest}% tUSDC were set on {stamp(at).replace(" · ", " at ")} UTC from research {h.slice(0, 6)}…{h.slice(-4)}.
      </p>
      {check.state === "verified" && <Chip kind="proof">Hash matches on chain</Chip>}
      {(check.state === "mismatch" || check.state === "missing") && (
        <span className="type-label inline-flex items-center gap-(--space-1) px-(--space-3) py-(--space-1) rounded-full bg-bg-sunken border border-border-default text-text-primary whitespace-nowrap">
          <Mark kind="unknown" size={16} />
          {check.state === "mismatch" ? "Hash does not match" : "No report"}
        </span>
      )}
      <Link href="/research" className="type-body-strong text-proof-link whitespace-nowrap">
        Read the research →
      </Link>
    </section>
  );
}

/** The run in progress, step by step. Shown only while one of its trades is not final. */
function Plan({ snap, run }: { snap: Snapshot; run: Attempt[] }) {
  const heavy = [...snap.stocks].sort((a, b) => Math.abs((b.weight ?? 0) - b.target) - Math.abs((a.weight ?? 0) - a.target))[0];
  const d = pctOf((heavy.weight ?? 0) - heavy.target);
  const tol = pctOf(snap.tolerance[0]);
  const steps: [MarkKind, string, string, string][] = run.map((a, i) => [
    done(a) ? "moved" : refused(a) ? "blocked" : "sending",
    `${i + 1}. ${upper(tradeText(a) ?? a.input)}`,
    done(a) ? "done" : refused(a) ? "refused" : "sending",
    done(a) ? "text-status-moved-text" : refused(a) ? "text-status-blocked" : "text-status-waiting-text",
  ]);
  steps.push(["open", `${run.length + 1}. Check again: every stock within ${tol} points of its target`, "next", "text-text-secondary"]);
  return (
    <section className="flex flex-col gap-(--space-4) px-(--space-6) py-[20px] bg-bg-surface border-[1.5px] border-border-strong rounded-[20px]" aria-label="Drift now">
      <h2 className="flex gap-(--space-3) items-center type-h3 text-text-primary">
        <Mark kind="sending" size={26} />
        {heavy.symbol} drifted {Math.abs(d)} points {d >= 0 ? "over" : "under"} its target. Pango is trading it back.
      </h2>
      <ol>
        {steps.map(([mark, text, status, tone]) => (
          <li key={text} className="flex gap-(--space-3) items-center py-[10px] border-t border-border-default">
            <Mark kind={mark} size={20} />
            <span className="flex-1 type-body text-text-primary">{text}</span>
            <span className={`type-num-sm ${tone}`}>{status}</span>
          </li>
        ))}
      </ol>
      <p className="type-label text-text-secondary">Every trade still passes the guard: fair price, limits and the split window.</p>
    </section>
  );
}

function History({ runs, loop, tol }: { runs: Attempt[][]; loop: Loop | undefined; tol: number }) {
  const rows: [MarkKind, string, string, string, string, string][] = runs.map((run) => {
    const what = run.map((a) => tradeText(a) ?? a.input).join(", ");
    const [mark, result, tone]: [MarkKind, string, string] = run.some((a) => !terminal(a))
      ? ["sending", "trading back now", "text-status-waiting-text"]
      : run.some(refused)
        ? ["blocked", "a trade was refused", "text-status-blocked"]
        : ["moved", "traded back", "text-status-moved-text"];
    return [mark, stamp(run[0].createdAt), upper(what), result, tone, run[0].createdAt];
  });
  // /loop keeps only its last result. A run that traded is already a row above; the other results get one row.
  if (loop?.lastRunAt && loop.lastResult && loop.lastResult !== "rebalanced") {
    const last: Record<string, [MarkKind, string, string, string]> = {
      within_tolerance: ["passed", `all within ${tol} points`, "no trade needed", "text-text-secondary"],
      waiting_corporate_action: ["waiting", "a split is close", "waiting for the split window", "text-status-waiting-text"],
      error: ["unknown", "the check did not finish", "will try again", "text-text-secondary"],
    };
    const [m, what, result, tone] = last[loop.lastResult];
    rows.push([m, stamp(loop.lastRunAt), upper(what), result, tone, loop.lastRunAt]);
    rows.sort((a, b) => b[5].localeCompare(a[5])); // ISO times, newest first
  }
  return (
    <section className="flex flex-col gap-(--space-3)" aria-label="Rebalance history">
      <div className="flex items-center justify-between whitespace-nowrap">
        <h2 className="type-h3 text-text-primary">Rebalance history</h2>
        <p className="type-label text-text-secondary">
          {loop?.enabled
            ? `Pango checks every ${Math.round(loop.intervalSec / 60)} min.${loop.nextRunAt ? ` Next check ${hhmm(loop.nextRunAt)} UTC.` : ""}`
            : "Automatic checks are off."}
        </p>
      </div>
      {rows.length === 0 && <p className="type-body text-text-secondary py-[10px]">No rebalances yet.</p>}
      {rows.map(([mark, when, what, result, tone]) => (
        <p key={when + what} className="flex gap-(--space-4) items-center py-[10px] border-b border-border-default">
          <Mark kind={mark} size={20} />
          <span className="type-num-sm text-text-secondary w-[130px]">{when}</span>
          <span className="flex-1 type-body text-text-primary">{what}</span>
          <span className={`type-num-sm whitespace-nowrap ${tone}`}>{result}</span>
        </p>
      ))}
    </section>
  );
}

export function LivePortfolio({ account }: { role?: Role; account?: string }) {
  const shown = useShownAccount(account);
  const snap = useSnapshot(shown).data;
  const role: Role = useIsOwner(shown) ? "owner" : "visitor";
  const check = useResearch(snap);
  const { data: loop } = useQuery({ queryKey: ["loop"], queryFn: api.loop, refetchInterval: 15_000 });
  const list = useQuery({ queryKey: ["attempts"], queryFn: () => api.attempts(20), refetchInterval: 4000 }); // shared with the Console poll
  const wide = useQuery({ queryKey: ["attempts-50"], queryFn: () => api.attempts(50), refetchInterval: 15_000 });
  const runs = runsOf([...(list.data?.items ?? []), ...(wide.data?.items ?? []).filter((a) => !list.data?.items.some((b) => b.id === a.id))]);
  const live = runs.find((r) => r.some((a) => !terminal(a)));
  const p = snap && pose(snap, false);
  return (
    <AppShell tab="portfolio" role={role} paused={snap?.paused} capsule={<PangoCapsule pose={p?.pose} words={snap && noTargets(snap) ? "No targets yet" : "All clear"} />}>
      <div className="flex flex-col gap-(--space-12) px-[120px] pt-(--space-12) pb-[72px]">
        <header className="flex flex-col gap-(--space-2)">
          <h1 className="type-h1 text-text-primary">Pango keeps the mix on target.</h1>
          <p className="type-body-lg text-text-secondary">
            Targets come from the research. Your bounds are the hard edges. When a stock drifts more than 5 points, Pango trades it back.
          </p>
          {!snap && <p className="type-label text-text-secondary">Reading the account from Base Sepolia.</p>}
        </header>
        {snap && noTargets(snap) && (
          <Notice
            mark="open"
            title="No targets yet"
            happened="Research has not set targets on chain, so Pango does not rebalance."
            next="Targets appear here once research runs."
            money="Safe in your wallet. The guard still checks every trade."
          />
        )}
        {snap && live && <Plan snap={snap} run={live} />}
        {snap && <WeightsSection role={role} rails={rails(snap)} />}
        {snap && !noTargets(snap) && <Targets snap={snap} check={check} />}
        {snap && <History runs={runs} loop={loop} tol={pctOf(snap.tolerance[0])} />}
      </div>
    </AppShell>
  );
}
