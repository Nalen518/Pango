// Chain snapshot (lib/chain.ts) → the strings the screens show, and the mascot pose (API-CONTRACT §5).
// Money stays BigInt: tUSDC 6 dec, prices and portfolio value 18 dec, shares 18 dec (UI shares).
import type { MascotPose } from "@/components/Mascot";
import type { PanelRow, SidePanelData } from "@/components/SidePanel";
import type { StubData } from "@/components/ReceiptStub";
import { fixed } from "./attempt.ts";
import type { Snapshot } from "./chain";

const usdc = (v: bigint) => fixed(v.toString(), 6, 2);
const whole = (v: bigint) => fixed(v.toString(), 6, 0);
const pct = (bps: number) => `${Math.round(bps / 100)}%`;
const utc = (t: bigint) => new Date(Number(t) * 1000).toISOString().slice(11, 16);
export function age(sec: number) {
  return sec < 3600 ? `${Math.max(1, Math.round(sec / 60))} min` : `${Math.floor(sec / 3600)} h`;
}

/** Per stock: price age in seconds, whether it is past maxStaleness, and the split window if one is scheduled. */
export function stockState(s: Snapshot, i: number) {
  const st = s.stocks[i];
  const ageSec = st.updatedAt ? Number(s.now - st.updatedAt) : Infinity;
  const at = st.effectiveAt ?? 0n;
  const win = BigInt(st.cfg?.corporateActionWindow ?? 0);
  const scheduled = at > 0n && s.now < at + win;
  const ratio = st.newUIMultiplier && st.uiMultiplier ? Number((st.newUIMultiplier * 100n) / st.uiMultiplier) / 100 : null;
  return {
    ageSec,
    stale: ageSec > (st.cfg?.maxStaleness ?? Infinity),
    stopped: Number.isFinite(ageSec) && ageSec > (st.cfg?.hardStaleLimit ?? Infinity), // the guard reverts StaleOracle
    inWindow: at > 0n && (s.now > at ? s.now - at : at - s.now) < win,
    split: scheduled ? { at, from: at - win, to: at + win, ratio } : null,
  };
}

/** §5 priority: Sleeping > Curled > Half curled > Peeking > Walking. `lastBlocked` = the newest attempt that reached the guard was refused. */
export function pose(s: Snapshot, lastBlocked: boolean): { pose: MascotPose; caption: string } {
  const usdcPerm = s.permissions[0];
  if (s.paused) return { pose: "Sleeping", caption: "Paused by the owner. Pango cannot trade until it wakes up." };
  if (usdcPerm.revoked || !usdcPerm.valid) return { pose: "Sleeping", caption: "The owner revoked spending. Pango cannot move any money." };
  if (lastBlocked) return { pose: "Curled", caption: "Curled up after the last refusal. Ready for the next try." };
  const states = s.stocks.map((_, i) => stockState(s, i));
  const deadIdx = states.findIndex((x) => x.stopped);
  if (deadIdx >= 0)
    return { pose: "Curled", caption: `The price is ${age(states[deadIdx].ageSec)} old, past the ${s.stocks[deadIdx].cfg.hardStaleLimit / 3600} h stop. The guard refuses every trade until a fresh price arrives.` };
  const w = states.find((x) => x.inWindow)?.split;
  if (w)
    return { pose: "Half curled", caption: `A ${w.ratio ? `${w.ratio} for 1 ` : ""}split takes effect at ${utc(w.at)} UTC. Trading pauses from ${utc(w.from)} to ${utc(w.to)}.` };
  const staleIdx = states.findIndex((x) => x.stale);
  if (staleIdx >= 0)
    return { pose: "Peeking", caption: `The price is ${age(states[staleIdx].ageSec)} old. The guard uses a tighter ${s.stocks[staleIdx].cfg.staleBandBps / 100}% limit.` };
  return { pose: "Walking", caption: "All clear. The price is fresh and no split is close." };
}

export function sidePanel(s: Snapshot, lastBlocked: boolean, stubs: StubData[]): SidePanelData {
  const states = s.stocks.map((_, i) => stockState(s, i));
  const stockWeights = s.stocks.reduce((t, x) => t + (x.weight ?? 0), 0);
  const perm = s.permissions[0];
  const left = perm.period ? perm.allowance - perm.period.spend : perm.allowance;
  const oldest = Math.max(...states.map((x) => x.ageSec));
  const split = states.find((x) => x.split);
  const wallet: PanelRow[] = [
    ["Portfolio", `${fixed(s.portfolioValue.toString(), 18, 2)} tUSDC`],
    ...s.stocks.map((x): PanelRow => [x.symbol, `${fixed(x.shares.toString(), 18, 4)} shares · ${pct(x.weight)}`]),
    ["tUSDC", `${usdc(s.usdc)} · ${pct(10_000 - stockWeights)}`],
    ["Bought today", `${whole(s.spentToday)} of ${whole(s.mandate[1])} tUSDC`],
    ["Wallet ceiling left", perm.revoked ? "revoked" : `${whole(left)} of ${whole(perm.allowance)} tUSDC`],
    ["Price age", age(oldest), states.some((x) => x.stale) ? "waiting" : undefined],
    ["Split", split?.split ? `${split.split.ratio ? `${split.split.ratio} for 1 ` : ""}at ${utc(split.split.at)} UTC` : "none", split ? "waiting" : undefined],
  ];
  const daily = s.mandate[1];
  return { ...pose(s, lastBlocked), wallet, bought: daily ? Number((s.spentToday * 1000n) / daily) / 1000 : 0, stubs };
}
