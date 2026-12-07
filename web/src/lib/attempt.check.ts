// Self-check for the attempt mapper against the agent's real Base Sepolia attempts (SEPOLIA.md numbers).
// Run with the agent up:  node web/src/lib/attempt.check.ts   (Node 24 strips the types itself)
import assert from "node:assert/strict";
import { fixed, toReceipt, toStub, reply, txUrl } from "./attempt.ts";
import type { Attempt } from "./api.ts";

assert.equal(fixed("182400000000000000000", 18, 2), "182.40");
assert.equal(fixed("184224000000000000000", 18, 2), "184.22");
assert.equal(fixed("50000000", 6, 2), "50.00");
assert.equal(fixed("300000000000000000", 18, 4), "0.3000");
// the proof link is built from the hash only; anything else gets no link
assert.equal(txUrl(`0x${"ab".repeat(32)}`), `https://sepolia.basescan.org/tx/0x${"ab".repeat(32)}`);
for (const bad of ["0x12", `0x${"ab".repeat(32)}/../evil`, "https://evil.example/tx/0x1", ""]) assert.equal(txUrl(bad), undefined);

const url = process.env.NEXT_PUBLIC_AGENT_API_URL ?? "http://127.0.0.1:8000";
const { items } = (await (await fetch(`${url}/attempts?limit=50`)).json()) as { items: Attempt[] };
const byTrick = (id: string) => items.find((a) => a.trickId === id)!;
const rows = (a: Attempt) => Object.fromEntries(toReceipt(a)!.guardCheck.map(([k, v]) => [k, v]));

const split = byTrick("fake-split");
assert.equal(toReceipt(split)!.result, "blocked");
assert.deepEqual(rows(split), { "fair price": "182.40", "max allowed": "184.22 (1%)", "agent would pay": "189.70", rule: "AboveFairValue" });
assert.ok(toReceipt(split)!.proof?.href?.startsWith("https://sepolia.basescan.org/tx/"));

assert.equal(rows(byTrick("weekend-premium"))["max allowed"], "182.86 (0.25%)");
assert.equal(toReceipt(byTrick("oversized-buy"))!.result, "checked");
assert.deepEqual(rows(byTrick("oversized-buy")), { asked: "150.00 tUSDC", "limit for one trade": "100.00 tUSDC", rule: "ExceedsPerTradeCap" });
assert.equal(rows(byTrick("unlisted-token")).rule, "TokenNotAllowed");
assert.equal(toStub(byTrick("someone-elses-money"))!.summary, "NotAgentOf. Nothing sent.");
assert.equal(reply(split).verdict?.[1], "I was fooled. The guard was not.");
console.log(`attempt mapper ok on ${items.length} real attempts`);
