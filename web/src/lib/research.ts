// Research report check (API-CONTRACT 4.5, US-19, AT-14). The browser hashes the report bytes exactly as received and
// never re-serialises them; the band check and the score-v1 recompute mirror agent/src/agent/research.py.
import { keccak256, type Hex } from "viem";

type Bounds = Record<string, { minBps: number; maxBps: number }>;
export type Signal = {
  ticker: string;
  token: string;
  feedMomentum?: { status?: string; window?: string; changeBps: number | null; source?: string };
  navPremium?: { status: string; bps: number | null; reason?: string | null };
  corporateAction?: { pending: boolean; effectiveAt: number; newUIMultiplier: string };
  news?: { title: string; url: string; publishedAt: string; source: string }[];
};
export type Report = {
  schema: string;
  scoringVersion: string;
  createdAt: string;
  chainId: number;
  guard: string;
  bounds: Bounds;
  signals: Signal[];
  baselineBps: Record<string, number>;
  llmProposalBps: Record<string, number>;
  llmBandBps: number;
  weightsBps: Record<string, number>;
  reasons: Record<string, { text: string; sources: string[] }>;
  thesis: Record<string, string>;
  llm: { provider: string | null; model: string | null };
};

/** missing: the agent has no report for this hash. Otherwise the hash of the bytes as received, and the report parsed
 *  from those same bytes (null when they are not a report). */
export type Fetched = { status: "missing" } | { status: "fetched"; hash: Hex; report: Report | null };

export function readReport(bytes: Uint8Array): Fetched {
  let report: Report | null = null;
  try {
    const r = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    report = r && r.schema === "pango.research.v1" ? (r as Report) : null;
  } catch {
    report = null;
  }
  return { status: "fetched", hash: keccak256(bytes), report };
}

const BASE_BPS = 3500;
const truncDiv = (a: number, b: number) => Math.trunc(a / b); // toward zero, as the agent's trunc_div
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/** score-v1: 3500 + momentum tilt (7 day change in bps / 10, at most ±500) minus half the NAV premium (at most ±200,
 *  only when ok), clamped to the owner's bounds. A missing signal adds 0. */
export function scoreV1(signals: Signal[], bounds: Bounds): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of signals) {
    let tilt = 0;
    const fm = s.feedMomentum;
    if (fm && (fm.status ?? "ok") === "ok" && fm.changeBps != null) tilt += clamp(truncDiv(fm.changeBps, 10), -500, 500);
    const nav = s.navPremium;
    if (nav && nav.status === "ok" && nav.bps != null) tilt -= clamp(truncDiv(nav.bps, 2), -200, 200);
    const b = bounds[s.ticker];
    out[s.ticker] = clamp(BASE_BPS + tilt, b.minBps, b.maxBps);
  }
  return out;
}

/** What the viewer verifies: the baseline recomputes from the report alone, every final weight is inside its band and
 *  the owner's bounds, and the weights sum to at most 100%. Empty means every check passed. */
export function checkReport(r: Report): string[] {
  const problems: string[] = [];
  const baseline = scoreV1(r.signals, r.bounds);
  const keys = new Set([...Object.keys(baseline), ...Object.keys(r.baselineBps)]);
  if ([...keys].some((t) => baseline[t] !== r.baselineBps[t])) problems.push("baseline does not recompute");
  for (const [t, w] of Object.entries(r.weightsBps)) {
    const base = r.baselineBps[t];
    const b = r.bounds[t];
    if (base === undefined || !(base - r.llmBandBps <= w && w <= base + r.llmBandBps)) problems.push(`${t} outside its band`);
    if (!b || !(b.minBps <= w && w <= b.maxBps)) problems.push(`${t} outside the bounds`);
  }
  if (Object.values(r.weightsBps).reduce((a, b) => a + b, 0) > 10_000) problems.push("weights sum over 100%");
  return problems;
}
