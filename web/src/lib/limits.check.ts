// node web/src/lib/limits.check.ts : the Limits form turns edits into exactly the guard calls it should.
import assert from "node:assert/strict";
import { decodeFunctionData, getAddress, type Abi } from "viem";
import guardJson from "./abi/PangoGuard.json" with { type: "json" };
import type { Snapshot } from "./chain.ts";
import { ceilingValue, limitCalls, plateFor } from "./limits.ts";

const abi = guardJson as unknown as Abi;
const cfg = { allowed: true, feed: "0x0000000000000000000000000000000000000001", bandBps: 100, staleBandBps: 25, maxStaleness: 93600, hardStaleLimit: 259200, maxShares: 1_550_000_000_000_000_000n, corporateActionWindow: 3600 };
const s = {
  mandate: [100_400_000n, 250_000_000n, 150_000_000n], tolerance: [200, 500],
  stocks: [{ token: "0x00000000000000000000000000000000000000a1", cfg }, { token: "0x00000000000000000000000000000000000000a2", cfg }],
} as unknown as Snapshot;
const shown = { "Most for one trade": "100", "Buys a day": "250", "Sells a day": "150", "Band when the price is fresh": "1", "Band when the price is old": "0.25", "Price counts as old after": "26", "Stop trading after": "72", "Share limit": "1.6", "Weight range": "10 to 40", "Split pause": "1", "Close enough": "2", "Rebalance when off by": "5", "Wait between new targets": "60" };
const dec = (r: ReturnType<typeof limitCalls>) => r.calls.map((c) => decodeFunctionData({ abi, data: c.data }));

// nothing typed, or the same value typed back: nothing to send
assert.deepEqual(limitCalls(s, shown, {}).calls, []);
assert.deepEqual(limitCalls(s, shown, { "Buys a day": "250" }).calls, []);

// daily cap only; the per trade cap keeps its exact chain value (100.4), not the rounded "100"
let d = dec(limitCalls(s, shown, { "Buys a day": "300" }));
assert.deepEqual(d.map((x) => [x.functionName, x.args]), [["setMandate", [100_400_000n, 300_000_000n, 150_000_000n]]]);

// a stock field goes to both stocks; the share limit stays 1.55 on chain though the page shows 1.6
d = dec(limitCalls(s, shown, { "Stop trading after": "48.5" }));
assert.equal(d.length, 2);
const c0 = (d[0].args as readonly unknown[])[1] as typeof cfg;
assert.equal(c0.hardStaleLimit, 174600);
assert.equal(c0.maxShares, 1_550_000_000_000_000_000n);
assert.equal(c0.feed, cfg.feed);

// weight range, tolerance, cooldown
d = dec(limitCalls(s, shown, { "Weight range": "5 to 45", "Rebalance when off by": "4", "Wait between new targets": "90" }));
assert.deepEqual(d.map((x) => [x.functionName, x.args]), [
  ["setWeightBounds", [getAddress(s.stocks[0].token), 500, 4500]],
  ["setWeightBounds", [getAddress(s.stocks[1].token), 500, 4500]],
  ["setTolerance", [200, 400]],
  ["setTargetsCooldown", [90]],
]);

// errors block the save
const bad = limitCalls(s, shown, { "Most for one trade": "400", "Weight range": "45 to 40", "Sells a day": "1e3", "Share limit": "-1" });
assert.deepEqual(bad.calls, []);
assert.equal(bad.errors["Most for one trade"], "Must be 250 or less, what Pango can buy in a whole day.");
assert.equal(bad.errors["Weight range"], "The low end must be below the high end, 40.");
assert.equal(bad.errors["Sells a day"], "Enter a number.");
assert.equal(bad.errors["Share limit"], "Enter a number.");
assert.equal(limitCalls(s, shown, { "Wait between new targets": "1.5" }).errors["Wait between new targets"], "Enter a number.");
// out of range for the guard's uint16 / uint32: a field error, never a throw
for (const [l, v, msg] of [
  ["Band when the price is fresh", "700", "Must be 100 or less."],
  ["Weight range", "5 to 700", "Must be 100 or less."],
  ["Stop trading after", "99999999", "Must be 1193046 or less."],
  ["Wait between new targets", "99999999999", "Must be 4294967295 or less."],
]) {
  const r = limitCalls(s, shown, { [l]: v });
  assert.deepEqual([r.calls, r.errors[l]], [[], msg]);
}
// D39 wallet ceiling input
assert.deepEqual(ceilingValue("500"), { value: 500_000_000n });
assert.deepEqual(ceilingValue("12.5"), { value: 12_500_000n });
assert.deepEqual(ceilingValue("0"), { error: "Must be more than 0." });
assert.deepEqual(ceilingValue("1.0000001"), { error: "Enter a number." });
assert.deepEqual(ceilingValue("-5"), { error: "Enter a number." });
assert.match(ceilingValue("9".repeat(60)).error!, /^Must be \d+\.\d+ or less\.$/);
// meter plates: 25 each until there would be more than 24, then bigger
assert.deepEqual([150, 300, 600, 601, 100000].map(plateFor), [25, 25, 25, 50, 5000]);
assert.ok(Math.ceil(1e40 / plateFor(1e40)) <= 24);
console.log("limits ok: 7 groups, ceiling, plates");
