// What the Overview draws, from two sources: the Figma sample frames (?state=) and the chain snapshot (F2).
import type { MarkKind } from "@/components/Mark";
import type { MascotPose } from "@/components/Mascot";
import { fixed } from "@/lib/attempt";
import { age, pose, stockState } from "@/lib/account";
import type { Snapshot } from "@/lib/chain";

export const overviewStates = ["normal", "used-up", "expired"] as const;
export type OverviewState = (typeof overviewStates)[number];

type Cell = string | readonly string[];
export type OverviewData = {
  capsule: string;
  /** Live only: the mascot pose from the chain (API-CONTRACT §5). The sample frames walk. */
  pose?: MascotPose;
  total: string;
  stacks: { label: string; value: string; sub: string; coins: number }[];
  guardHolds: string;
  pull: [MarkKind, string];
  holdings: readonly (readonly [string, string, ...Cell[]])[];
  meters: [label: string, value: string, used: number][];
  limitsNote: string;
  permsIntro: string;
  perms: [string, string, string][];
  notice: "used-up" | "expired" | null;
  usedUp?: { pulled: string; allowance: string };
  sample: boolean;
};

const sampleVariants: Record<OverviewState, { capsule: string; ceiling: number; ceilingText: string; usdcPerm: [string, string]; pull: [MarkKind, string] }> = {
  normal: { capsule: "All clear", ceiling: 0.5, ceilingText: "150 of 300 tUSDC", usdcPerm: ["tUSDC, up to 300 tUSDC a day", "active"], pull: ["allowance", "150 of 300 tUSDC it may pull today"] },
  "used-up": { capsule: "Allowance used up", ceiling: 1, ceilingText: "150 of 150 tUSDC", usdcPerm: ["tUSDC, up to 150 tUSDC a day", "used up today"], pull: ["allowance", "0 of 150 tUSDC it may pull today"] },
  expired: { capsule: "Permission expired", ceiling: 0.5, ceilingText: "150 of 300 tUSDC", usdcPerm: ["tUSDC, up to 300 tUSDC a day", "expired"], pull: ["allowance", "Nothing it may pull, the permission expired"] },
};

export function sampleOverview(state: OverviewState): OverviewData {
  const v = sampleVariants[state];
  return {
    capsule: v.capsule,
    total: "500.00",
    stacks: [
      { label: "tNVDA", value: "175.00", sub: "0.9594 sh", coins: 7 },
      { label: "tAAPL", value: "175.00", sub: "0.7572 sh", coins: 7 },
      { label: "tUSDC", value: "150.00", sub: "test dollars", coins: 6 },
    ],
    guardHolds: "0.00",
    pull: v.pull,
    holdings: [
      ["tNVDA", "Pango Test NVDA, not NVIDIA stock", ["0.9594", "shares"], "182.40", "182.40", ["±1%", "buy up to 184.22"], "4 min", "none", ["175.00", "35%"]],
      ["tAAPL", "Pango Test AAPL, not Apple stock", ["0.7572", "shares"], "231.10", "231.10", ["±1%", "buy up to 233.41"], "4 min", "none", ["175.00", "35%"]],
      ["tUSDC", "test dollars", ["150.00"], "1.00", "n/a", ["n/a"], "n/a", "n/a", ["150.00", "30%"]],
    ],
    meters: [["Bought today", "150 of 250 tUSDC", 0.6], ["Sold today", "0 of 150 tUSDC", 0], ["Wallet ceiling used", v.ceilingText, v.ceiling]],
    limitsNote: "Per trade: at most 100 tUSDC. Share limit: 1.5 shares per stock.",
    permsIntro: "Granted in the wallet on Nov 19. Pango can pull only what one trade needs, within these.",
    perms: [[v.usdcPerm[0], "for buys", v.usdcPerm[1]], ["tNVDA, up to 0.5 shares a day", "for sells", "active"], ["tAAPL, up to 0.5 shares a day", "for sells", "active"]],
    notice: state === "normal" ? null : state,
    usedUp: { pulled: "150", allowance: "150" },
    sample: true,
  };
}

const usdc = (v: bigint) => fixed(v.toString(), 6, 2);
const whole = (v: bigint) => fixed(v.toString(), 6, 0);
const names: Record<string, string> = { tNVDA: "Pango Test NVDA, not NVIDIA stock", tAAPL: "Pango Test AAPL, not Apple stock" };
const ratio = (a: bigint, b: bigint) => (b ? Math.min(Number((a * 1000n) / b) / 1000, 1) : 0);

export function liveOverview(s: Snapshot): OverviewData {
  const value18 = (shares: bigint, price?: bigint) => (price ? (shares * price) / 10n ** 18n : 0n);
  const usdcPerm = s.permissions[0];
  const spend = usdcPerm.period?.spend ?? 0n;
  const left = usdcPerm.allowance - spend;
  const usedUp = !usdcPerm.revoked && usdcPerm.valid && left <= 0n;
  const status = (p: Snapshot["permissions"][number]) => (p.revoked ? "revoked" : !p.valid ? "not active" : (p.period?.spend ?? 0n) >= p.allowance ? "used up today" : "active");
  const stockWeights = s.stocks.reduce((t, x) => t + (x.weight ?? 0), 0);
  const stopped = s.stocks.some((_, i) => stockState(s, i).stopped); // past the 72 h stop: the guard refuses every trade
  const coins = (v18: bigint) => Math.max(1, Math.round(Number(v18 / 10n ** 16n) / 2500)); // one coin per 25 tUSDC
  return {
    pose: pose(s, false).pose,
    capsule: s.paused ? "Paused" : usdcPerm.revoked ? "Spending revoked" : stopped ? "Price too old" : usedUp ? "Allowance used up" : "All clear",
    total: fixed(s.portfolioValue.toString(), 18, 2),
    stacks: [
      ...s.stocks.map((x) => {
        const v = value18(x.shares, x.price);
        return { label: x.symbol, value: fixed(v.toString(), 18, 2), sub: `${fixed(x.shares.toString(), 18, 4)} sh`, coins: coins(v) };
      }),
      { label: "tUSDC", value: usdc(s.usdc), sub: "test dollars", coins: coins(s.usdc * 10n ** 12n) },
    ],
    guardHolds: usdc(s.guardUsdc),
    pull: ["allowance", usdcPerm.revoked ? "Nothing it may pull, spending was revoked" : `${whole(left)} of ${whole(usdcPerm.allowance)} tUSDC it may pull today`],
    holdings: [
      ...s.stocks.map((x, i) => {
        const st = stockState(s, i);
        const band = st.stale ? x.cfg.staleBandBps : x.cfg.bandBps;
        const max = x.price ? (x.price * BigInt(10_000 + band)) / 10_000n : undefined;
        const v = value18(x.shares, x.price);
        return [
          x.symbol, names[x.symbol] ?? x.symbol, [fixed(x.shares.toString(), 18, 4), "shares"],
          x.price ? fixed(x.price.toString(), 18, 2) : "n/a", x.poolPrice ? fixed(x.poolPrice.toString(), 18, 2) : "n/a",
          st.stopped ? ["stopped", "no trades until a fresh price"] : [`±${band / 100}%`, max ? `buy up to ${fixed(max.toString(), 18, 2)}` : "n/a"],
          Number.isFinite(st.ageSec) ? age(st.ageSec) : "n/a", st.split ? "scheduled" : "none",
          [fixed(v.toString(), 18, 2), `${Math.round((x.weight ?? 0) / 100)}%`],
        ] as const;
      }),
      ["tUSDC", "test dollars", [usdc(s.usdc)], "1.00", "n/a", ["n/a"], "n/a", "n/a", [usdc(s.usdc), `${Math.round((10_000 - stockWeights) / 100)}%`]] as const,
    ],
    meters: [
      ["Bought today", `${whole(s.spentToday)} of ${whole(s.mandate[1])} tUSDC`, ratio(s.spentToday, s.mandate[1])],
      ["Sold today", `${whole(s.soldToday)} of ${whole(s.mandate[2])} tUSDC`, ratio(s.soldToday, s.mandate[2])],
      ["Wallet ceiling used", `${whole(spend)} of ${whole(usdcPerm.allowance)} tUSDC`, ratio(spend, usdcPerm.allowance)],
    ],
    limitsNote: `Per trade: at most ${whole(s.mandate[0])} tUSDC. Share limit: ${fixed((s.stocks[0]?.cfg.maxShares ?? 0n).toString(), 18, 1)} shares per stock.`,
    permsIntro: "Granted in the wallet. Pango can pull only what one trade needs, within these.",
    perms: [
      [`tUSDC, up to ${whole(usdcPerm.allowance)} tUSDC a day`, "for buys", status(usdcPerm)],
      ...s.stocks.map((x, i): [string, string, string] => [`${x.symbol}, up to ${fixed(s.permissions[i + 1].allowance.toString(), 18, 1)} shares a day`, "for sells", status(s.permissions[i + 1])]),
    ],
    notice: usedUp ? "used-up" : null,
    usedUp: { pulled: whole(spend), allowance: whole(usdcPerm.allowance) },
    sample: false,
  };
}
