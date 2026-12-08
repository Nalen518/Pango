// Live Limits form (owner only) → the guard calls that save it in one executeBatch. Only what changed is sent.
// No floats: every value is parsed from its decimal text with parseUnits. Per stock fields apply to every stock.
import { formatUnits, parseUnits } from "viem";
import type { Snapshot } from "./chain.ts";
import { guardCall } from "./wallet.ts";

const NUM = "Enter a number.";
/** Text → integer scaled by 10^dec, or undefined unless it is a plain number with at most `dec` decimals. */
function num(v: string | undefined, dec: number): bigint | undefined {
  const x = (v ?? "").trim();
  const m = /^\d+(?:\.(\d+))?$/.exec(x);
  return m && (m[1]?.length ?? 0) <= dec ? parseUnits(x, dec) : undefined;
}
/** D39: the typed wallet ceiling (tUSDC a day) → its 6 decimal amount, or the error to show. Must fit the uint160 allowance. */
export function ceilingValue(v: string): { value?: bigint; error?: string } {
  const x = num(v, 6);
  if (x === undefined) return { error: NUM };
  if (x === 0n) return { error: "Must be more than 0." }; // the manager reverts ZeroValue
  const max = 2n ** 160n - 1n;
  return x > max ? { error: `Must be ${formatUnits(max, 6)} or less.` } : { value: x };
}

/** Plate size: 25 tUSDC, stepping up to 50, 100, 250, 500, 1000… so a meter never draws more than 24 plates (Dec 8). */
export const plateFor = (limit: number) => {
  let p = 25;
  for (let k = 0; Math.ceil(limit / p) > 24; k++) p *= k % 3 === 2 ? 2.5 : 2;
  return p;
};

// label → [decimals typed, multiplier to the guard's unit, most allowed as typed]. Hours are typed to 0.01 h, so ×36
// gives whole seconds. The caps keep each value inside its uint16 / uint32 (percent and points at most 100).
const spec: Record<string, [number, bigint, string?]> = {
  "Most for one trade": [6, 1n],
  "Buys a day": [6, 1n],
  "Sells a day": [6, 1n],
  "Band when the price is fresh": [2, 1n, "100"],
  "Band when the price is old": [2, 1n, "100"],
  "Price counts as old after": [2, 36n, "1193046"],
  "Stop trading after": [2, 36n, "1193046"],
  "Share limit": [18, 1n],
  "Split pause": [2, 36n, "1193046"],
  "Close enough": [2, 1n, "100"],
  "Rebalance when off by": [2, 1n, "100"],
  "Wait between new targets": [0, 1n, "4294967295"],
};
const MONEY = ["Most for one trade", "Buys a day", "Sells a day"];
const STOCK = ["Band when the price is fresh", "Band when the price is old", "Price counts as old after", "Stop trading after", "Share limit", "Split pause"];

/** shown: the saved values as the page prints them; edits: what the owner typed. */
export function limitCalls(s: Snapshot, shown: Record<string, string>, edits: Record<string, string>) {
  const val = (l: string) => edits[l] ?? shown[l];
  const changed = Object.keys(edits).filter((l) => edits[l] !== shown[l]);
  const errors: Record<string, string> = {};
  const n: Record<string, bigint> = {};
  for (const [l, [dec, mul, max]] of Object.entries(spec)) {
    const x = num(val(l), dec);
    if (x === undefined) errors[l] = NUM;
    else if (max && x > num(max, dec)!) errors[l] = `Must be ${max} or less.`;
    else n[l] = x * mul;
  }
  const range = /^\s*(\S+)\s+to\s+(\S+)\s*$/.exec(val("Weight range") ?? "");
  const lo = num(range?.[1], 2);
  const hi = num(range?.[2], 2);
  if (lo === undefined || hi === undefined) errors["Weight range"] = NUM;
  else if (hi > 10_000n) errors["Weight range"] = "Must be 100 or less.";
  else if (lo >= hi) errors["Weight range"] = `The low end must be below the high end, ${range![2]}.`;
  if (!errors["Most for one trade"] && !errors["Buys a day"] && n["Most for one trade"] > n["Buys a day"])
    errors["Most for one trade"] = `Must be ${val("Buys a day")} or less, what Pango can buy in a whole day.`;

  const calls: ReturnType<typeof guardCall>[] = [];
  if (Object.keys(errors).length) return { changed, errors, calls };
  const any = (ls: string[]) => ls.some((l) => changed.includes(l));
  // An untouched field keeps its exact value on chain: the page rounds some of them for display.
  const pick = <T,>(l: string, chain: T, edited: (x: bigint) => T) => (changed.includes(l) ? edited(n[l]) : chain);
  const big = (x: bigint) => x;
  const small = (x: bigint) => Number(x); // uint16 / uint32 fields
  const [most, buys, sells] = s.mandate;
  if (any(MONEY)) calls.push(guardCall("setMandate", [pick(MONEY[0], most, big), pick(MONEY[1], buys, big), pick(MONEY[2], sells, big)]));
  for (const x of s.stocks) {
    const c = x.cfg;
    if (any(STOCK))
      calls.push(guardCall("configureStock", [x.token, {
        ...c,
        bandBps: pick(STOCK[0], c.bandBps, small),
        staleBandBps: pick(STOCK[1], c.staleBandBps, small),
        maxStaleness: pick(STOCK[2], c.maxStaleness, small),
        hardStaleLimit: pick(STOCK[3], c.hardStaleLimit, small),
        maxShares: pick(STOCK[4], c.maxShares, big),
        corporateActionWindow: pick(STOCK[5], c.corporateActionWindow, small),
      }]));
    if (any(["Weight range"])) calls.push(guardCall("setWeightBounds", [x.token, Number(lo), Number(hi)]));
  }
  const [close, drift] = s.tolerance;
  if (any(["Close enough", "Rebalance when off by"])) calls.push(guardCall("setTolerance", [pick("Close enough", close, small), pick("Rebalance when off by", drift, small)]));
  if (any(["Wait between new targets"])) calls.push(guardCall("setTargetsCooldown", [small(n["Wait between new targets"])]));
  return { changed, errors, calls };
}
