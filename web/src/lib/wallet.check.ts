// Simulates every owner call as the demo owner's real signer (eth_call: no wallet, no gas) and checks the wallet
// derivation. The account comes from the DEMO_ACCOUNT environment variable. Prints verdicts only, never an address.
// node web/src/lib/wallet.check.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isAddress } from "viem";
import { ADDR, ALLOWANCE, client, saltAt } from "./chain.ts";
import { FACTORY, approveCalls, batchData, ceilingCalls, createData, pauseCall, permission, permissionSlots, revokeCalls, send, setupCalls, WalletError, walletAddress, walletStatus } from "./wallet.ts";

const ok = async (label: string, f: () => Promise<unknown> | unknown) => {
  try {
    await f();
    console.log(`ok   ${label}`);
  } catch (e) {
    console.log(`FAIL ${label}: ${String((e as Error).message).split("\n")[0]}`);
    process.exitCode = 1;
  }
};
const here = new URL(".", import.meta.url);
await ok("web guard ABI equals the agent's", () =>
  assert.deepEqual(JSON.parse(readFileSync(new URL("abi/PangoGuard.json", here), "utf8")), JSON.parse(readFileSync(new URL("../../../agent/src/agent/abi/PangoGuard.json", here), "utf8"))));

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
const ownerAt = [{ type: "function", name: "ownerAtIndex", stateMutability: "view", inputs: [{ name: "i", type: "uint256" }], outputs: [{ type: "bytes" }] }] as const;
const signer = `0x${(await client.readContract({ address: account, abi: ownerAt, functionName: "ownerAtIndex", args: [0n] })).slice(-40)}` as `0x${string}`;

await ok("factory address(MetaMask, manager; nonce 0) is the demo account", async () => assert.equal((await walletAddress(signer)).toLowerCase(), account.toLowerCase()));
await ok("deployed and owned by the signer", async () => assert.deepEqual(await walletStatus(account, signer), { deployed: true, owner: true }));
const slots = await permissionSlots(account);
await ok("live permission at salt 0 for all three tokens, next free is 1", () => assert.deepEqual(slots.map((s) => [s.live.map((p) => p.salt === saltAt(0)), s.next]), [[[true], 1], [[true], 1], [[true], 1]]));
const sim = (data: `0x${string}`, to: `0x${string}` = account) => client.call({ account: signer, to, data });
await ok("simulate setup batch (setAgent ... setTargetsCooldown)", () => sim(batchData(setupCalls())));
await ok("a live cap is never approved twice", () => assert.equal(approveCalls(account, slots).length, 0));
const none = slots.map((s) => ({ ...s, live: [] }));
await ok("simulate approve batch at the next salts", () => sim(batchData(approveCalls(account, none))));
await ok("revoke covers every live cap, not just the first", () => assert.equal(revokeCalls(slots.map((s) => ({ ...s, live: [s.live[0], permission(account, s.token, 1)] }))).length, 6));
await ok("no salt left is an error, not a silent re-approve", () => assert.throws(() => approveCalls(account, none.map((s) => ({ ...s, next: undefined })))));
await ok("simulate pause", () => sim(batchData(pauseCall(true))));
await ok("simulate revoke batch of the live permissions", () => sim(batchData(revokeCalls(slots))));
// D39: a new tUSDC ceiling, revoke the live one and approve 500 tUSDC on the next free salt for that amount.
const five = 500_000_000n;
const at500 = await permissionSlots(account, five);
await ok("ceiling change: a free salt is found for 500", () => assert.notEqual(at500[0].next, undefined));
const change = ceilingCalls(account, at500, five);
await ok("ceiling change: revokes the live tUSDC permission and approves one at 500", () => {
  assert.equal(change.calls.length, at500[0].live.length + 1);
  assert.equal(change.fresh.allowance, five);
});
await ok("simulate the ceiling change batch", () => sim(batchData(change.calls)));
await ok("revoke covers a live permission at a non default allowance", () =>
  assert.equal(revokeCalls([{ token: ADDR.usdc, live: [permission(account, ADDR.usdc, 0, five)] }]).length, 1));
await ok("default ceiling still 300 tUSDC", () => assert.equal(ALLOWANCE.usdc, 300_000_000n));
await ok("simulate creating a throwaway wallet (nonce 1)", () => sim(createData(signer, 1n), FACTORY));
await ok("a stranger cannot run the wallet's batch", async () => {
  await assert.rejects(() => client.call({ account: "0x000000000000000000000000000000000000dEaD", to: account, data: batchData(pauseCall(true)) }));
});

// Every way a send can fail must be told apart: the owner decides what to do next from this. No key, so nothing is sent.
const fake = (who: string, onSend: () => never, chain = "0x14a34") =>
  ({ request: async ({ method }: { method: string }) => (method === "eth_chainId" ? chain : method === "eth_requestAccounts" ? [who] : onSend()) }) as never;
const no = (): never => {
  throw Object.assign(new Error("User rejected"), { code: 4001 });
};
const fails = async (f: () => Promise<unknown>) => {
  try {
    await f();
  } catch (e) {
    return e as WalletError;
  }
  throw new Error("expected a failure");
};
const stranger = "0x00000000000000000000000000000000000c0ffe" as const;
const pause = batchData(pauseCall(true));
await ok("saying no in MetaMask is a rejection", async () => assert.equal((await fails(() => send(fake(signer, no), signer, account, pause))).code, "rejected"));
await ok("a refusal is decoded (Unauthorized) and never reaches MetaMask", async () => {
  let asked = false;
  const e = await fails(() => send(fake(stranger, () => ((asked = true), no())), stranger, account, pause));
  assert.deepEqual([e.code, e.errorName, asked], ["reverted", "Unauthorized", false]);
});
await ok("a throttled RPC is a network problem, not a refusal", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = (async () => new Response("{}", { status: 429 })) as never;
  try {
    const e = await fails(() => send(fake(signer, no), signer, account, pause));
    assert.deepEqual([e.code, e.errorName], ["failed", undefined]);
  } finally {
    globalThis.fetch = real;
  }
});
await ok("another account in MetaMask stops the send", async () => assert.equal((await fails(() => send(fake(stranger, no), signer, account, pause))).code, "wrong_account"));
await ok("never sends off Base Sepolia", async () => {
  let sent = false;
  const p = { request: async ({ method }: { method: string }) => (method === "eth_chainId" ? "0x1" : method === "eth_requestAccounts" ? [signer] : method.includes("send") ? ((sent = true), no()) : null) } as never;
  assert.equal((await fails(() => send(p, signer, account, pause))).code, "wrong_chain");
  assert.equal(sent, false);
});
await ok("sent but unconfirmed is pending, with its hash", async () => {
  const real = globalThis.fetch;
  const hash = `0x${"ab".repeat(32)}`;
  const p = fake(signer, (() => {
    globalThis.fetch = (async () => new Response("{}", { status: 429 })) as never; // the RPC dies right after the send
    return hash;
  }) as never);
  try {
    const e = await fails(() => send(p, signer, account, pause));
    assert.deepEqual([e.code, e.hash], ["pending", hash]);
  } finally {
    globalThis.fetch = real;
  }
});
