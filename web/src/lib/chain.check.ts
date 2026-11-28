// Checks the chain reads against the demo owner's setup values (brief / D34) on Base Sepolia. Prints verdicts only:
// the account comes from the DEMO_ACCOUNT environment variable and is never printed.  node web/src/lib/chain.check.ts
import assert from "node:assert/strict";
import { isAddress } from "viem";
import { ADDR, readAccount } from "./chain.ts";

const account = (process.env.DEMO_ACCOUNT ?? "") as `0x${string}`;
if (!isAddress(account)) {
  console.error("Set DEMO_ACCOUNT to the demo owner's smart wallet address. It is missing or not a valid address.");
  process.exit(1);
}
// viem errors quote the account, so a crash prints only the error's name.
process.on("uncaughtException", (e) => {
  console.error(`FAIL stopped early: ${e.name}`);
  process.exitCode = 1;
});
const s = await readAccount(account);

const ok = (label: string, f: () => void) => {
  try {
    f();
    console.log(`ok   ${label}`);
  } catch (e) {
    console.log(`FAIL ${label}: ${(e as Error).message.split("\n")[0]}`);
    process.exitCode = 1;
  }
};
ok("agent is Pango's agent", () => assert.equal(s.agent.toLowerCase(), ADDR.agent.toLowerCase()));
ok("mandate 100 / 250 / 150 tUSDC", () => assert.deepEqual([...s.mandate], [100_000_000n, 250_000_000n, 150_000_000n]));
ok("tolerance 200 / 500 bps", () => assert.deepEqual([...s.tolerance], [200, 500]));
ok("targets cooldown 60 s", () => assert.equal(Number(s.targetsCooldown), 60));
ok("guard holds no tUSDC", () => assert.equal(s.guardUsdc, 0n));
for (const st of s.stocks) {
  ok(`${st.symbol} config`, () => {
    const c = st.cfg;
    assert.deepEqual([c.allowed, c.bandBps, c.staleBandBps, c.maxStaleness, c.hardStaleLimit, c.maxShares, c.corporateActionWindow], [true, 100, 25, 93600, 259200, 1_500_000_000_000_000_000n, 3600]);
  });
  ok(`${st.symbol} weight bounds 1000 to 4000`, () => assert.deepEqual([...st.bounds], [1000, 4000]));
  ok(`${st.symbol} has a feed price and a pool price`, () => assert.ok(st.price && st.price > 0n && st.poolPrice && st.poolPrice > 0n));
}
for (const p of s.permissions) ok(`permission ${p.token.slice(0, 6)} approved, not revoked`, () => assert.ok(p.valid && !p.revoked));
console.log(`read at block ${s.block}; researchHash ${/^0x0+$/.test(s.researchHash) ? "zero (no targets committed)" : "set"}`);

// The side panel and pose from the same snapshot (pose priority is §5).
const { sidePanel, pose } = await import("./account.ts");
const panel = sidePanel(s, false, []);
if (!("wallet" in panel)) throw new Error("no panel");
console.log(`pose ${panel.pose}: ${panel.caption}`);
for (const [k, v] of panel.wallet) console.log(`  ${k}: ${v}`);
ok("a refusal curls the mascot unless paused", () => assert.equal(pose(s, true).pose, s.paused ? "Sleeping" : "Curled"));
ok("paused always sleeps", () => assert.equal(pose({ ...s, paused: true }, true).pose, "Sleeping"));
ok("a stale feed peeks", () => assert.equal(pose({ ...s, stocks: s.stocks.map((x) => ({ ...x, updatedAt: s.now - 200_000n })) }, false).pose, "Peeking"));
