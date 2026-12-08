// Base Sepolia reads for one account (API-CONTRACT §5, F2): one multicall per refresh, so every number on a page
// comes from the same block. Addresses from contracts/deployments/84532.json (public). Testnet only.
import { createPublicClient, http, keccak256, toHex, type Address, type Hex } from "viem";
import { baseSepolia } from "viem/chains";

export const ADDR = {
  guard: (process.env.NEXT_PUBLIC_GUARD_ADDRESS ?? "0x5DE09b94f30138D6596904a5833b2Ad416121741") as Address,
  usdc: "0xA292306c73b4e99530895C7cEf4D016a7791c171" as Address,
  swap: "0x0F9Ae853dF57B1971aED38C6d4eF32dF8987D456" as Address,
  spm: "0xf85210B21cC50302F477BA56686d2019dC9b67Ad" as Address,
  agent: "0xA62C5C9935c8f08cf4f7c203E96C18E791315df4" as Address,
};
export const STOCKS = [
  { symbol: "tNVDA", ticker: "NVDA", token: "0xB200000000000000000000be626cA65F515a795c" as Address, feed: "0xA2048D59FbBdba0A02D9C73238c355fdCf831e54" as Address },
  { symbol: "tAAPL", ticker: "AAPL", token: "0xb200000000000000000000C129568D5Ff56fAaB0" as Address, feed: "0x172ad0Ec299Df399c6f899cac4f5D893591D0f93" as Address },
] as const;

// The demo owner's spend permissions (D34): fixed values, so their status can be read without the SDK.
export const PERMISSION = { period: 86400, start: 0, end: 2 ** 48 - 1, salt: BigInt(keccak256(toHex("pango-metamask-owner"))), extraData: "0x" as Hex };
export const ALLOWANCE = { usdc: 300_000_000n, stock: 500_000_000_000_000_000n };
/** Re-granting after a revoke uses the next salt in this sequence, so any browser finds the live permission on chain. */
export const SALTS = 8; // shortcut: 7 re-grants per account; raise this before the sequence runs out
export const saltAt = (n: number) => (n === 0 ? PERMISSION.salt : BigInt(keccak256(toHex(`pango-metamask-owner:${n}`))));
export const permissionFor = (account: Address, token: Address, allowance: bigint, n = 0) => ({
  account, spender: ADDR.guard, token, allowance, period: PERMISSION.period, start: PERMISSION.start, end: PERMISSION.end, salt: saltAt(n), extraData: PERMISSION.extraData,
});

export const AGENT_API = process.env.NEXT_PUBLIC_AGENT_API_URL ?? "http://127.0.0.1:8000";
const ceilingKey = (account: Address) => `pango:ceiling:${account.toLowerCase()}`;
/** After a ceiling change (D39), so this browser finds the new permission even before the agent has stored it. */
export const rememberCeiling = (account: Address, allowance: bigint) => {
  try {
    localStorage.setItem(ceilingKey(account), allowance.toString());
  } catch {
    /* no storage (private mode, Node): the agent's copy still finds it */
  }
};
// The agent's answer, kept a minute: readAccount polls every 4 s, and rememberCeiling covers the owner's own change.
let agentCache: { at: number; account: string; v: bigint[] } | undefined;
async function agentAllowances(account: Address): Promise<bigint[]> {
  if (agentCache && agentCache.account === account.toLowerCase() && Date.now() - agentCache.at < 60_000) return agentCache.v;
  const v: bigint[] = [];
  try {
    const res = await fetch(`${AGENT_API}/permissions`, { signal: AbortSignal.timeout(3000) });
    const { items } = (await res.json()) as { items: { account: string; spender: string; token: string; allowance: string }[] };
    const same = (x: string, y: string) => x.toLowerCase() === y.toLowerCase();
    for (const p of items) {
      if (same(p.account, account) && same(p.spender, ADDR.guard) && same(p.token, ADDR.usdc) && /^\d+$/.test(String(p.allowance))) v.push(BigInt(p.allowance));
    }
  } catch {
    return v; // agent unreachable: not cached, so the next read tries again; the default and the remembered one still count
  }
  agentCache = { at: Date.now(), account: account.toLowerCase(), v };
  return v;
}
/** D39: the tUSDC ceiling can be any amount, so look for the default, the one the agent trades with and the last one
 *  this browser chose. These are only hints: isValid / isRevoked on chain decide which one is live.
 *  shortcut: another browser with the agent down cannot see a changed ceiling (so Revoke there misses it); read the
 *  manager's SpendPermissionApproved events if that matters. */
export async function usdcAllowances(account: Address): Promise<bigint[]> {
  const out = [ALLOWANCE.usdc];
  try {
    const v = localStorage.getItem(ceilingKey(account));
    if (v && /^\d+$/.test(v)) out.push(BigInt(v));
  } catch {
    /* no storage */
  }
  out.push(...(await agentAllowances(account)));
  return [...new Set(out)].filter((x) => x > 0n && x < 2n ** 160n);
}

const a = (n: string) => ({ name: n, type: "address" }) as const;
const view = (name: string, inputs: readonly { name: string; type: string }[], outputs: readonly unknown[]) => ({ type: "function", name, stateMutability: "view", inputs, outputs }) as const;
const u = (name: string, type = "uint256") => ({ name, type }) as const;

export const guardAbi = [
  view("paused", [a("account")], [u("", "bool")]),
  view("agentOf", [a("account")], [a("")]),
  view("mandate", [a("account")], [u("perTradeCapUsd"), u("dailyCapUsd"), u("dailySellCapUsd")]),
  view("spentToday", [a("account")], [u("")]),
  view("soldToday", [a("account")], [u("")]),
  view("portfolioValue", [a("account")], [u("")]),
  view("tolerance", [a("account")], [u("toleranceBps", "uint16"), u("driftTriggerBps", "uint16")]),
  view("researchHash", [a("account")], [u("", "bytes32")]),
  view("targetsCooldown", [a("account")], [u("", "uint32")]),
  view("lastTargetsAt", [a("account")], [u("")]),
  view("stockConfig", [a("account"), a("token")], [
    { name: "", type: "tuple", components: [u("allowed", "bool"), a("feed"), u("bandBps", "uint16"), u("staleBandBps", "uint16"), u("maxStaleness", "uint32"), u("hardStaleLimit", "uint32"), u("maxShares"), u("corporateActionWindow", "uint32")] },
  ]),
  view("weightOf", [a("account"), a("token")], [u("", "uint16")]),
  view("targetBps", [a("account"), a("token")], [u("", "uint16")]),
  view("weightBounds", [a("account"), a("token")], [u("minBps", "uint16"), u("maxBps", "uint16")]),
] as const;
const erc20Abi = [view("balanceOf", [a("account")], [u("")])] as const;
// B20 stock reads (API-CONTRACT §6.1); names as the agent's chain.py uses them.
const b20Abi = [view("balanceOfUI", [a("account")], [u("")]), view("uiMultiplier", [], [u("")]), view("effectiveAt", [], [u("")]), view("newUIMultiplier", [], [u("")])] as const;
const feedAbi = [view("latestRoundData", [], [u("roundId", "uint80"), u("answer", "int256"), u("startedAt"), u("updatedAt"), u("answeredInRound", "uint80")])] as const;
const swapAbi = [view("quote", [a("tokenIn"), a("tokenOut"), u("amountIn")], [u("")])] as const;
const permTuple = { name: "p", type: "tuple", components: [a("account"), a("spender"), a("token"), u("allowance", "uint160"), u("period", "uint48"), u("start", "uint48"), u("end", "uint48"), u("salt"), u("extraData", "bytes")] } as const;
export const spmAbi = [
  view("isValid", [permTuple], [u("", "bool")]),
  view("isRevoked", [permTuple], [u("", "bool")]),
  view("getCurrentPeriod", [permTuple], [{ name: "", type: "tuple", components: [u("start", "uint48"), u("end", "uint48"), u("spend", "uint160")] }]),
] as const;

export const client = createPublicClient({ chain: baseSepolia, transport: http() }); // the public RPC; no keyed URL in the bundle

// Read inside the same call, so the block and its time belong to exactly these numbers.
const MULTICALL3 = baseSepolia.contracts.multicall3.address;
const blockAbi = [view("getBlockNumber", [], [u("")]), view("getCurrentBlockTimestamp", [], [u("")])] as const;

const QUOTE_IN = 100_000_000n; // the pool price is quoted for 100 tUSDC

export async function readAccount(account: Address) {
  const g = (functionName: string, args: unknown[] = [account]) => ({ address: ADDR.guard, abi: guardAbi, functionName, args }) as const;
  // Every salt slot of every permission, at every tUSDC allowance we know of: the live one is the first valid slot.
  const usdcAl = await usdcAllowances(account);
  const salts = Array.from({ length: SALTS }, (_, n) => n);
  const groups = [[ADDR.usdc, usdcAl] as const, ...STOCKS.map((s) => [s.token, [ALLOWANCE.stock]] as const)].map(([t, als]) =>
    als.flatMap((al) => salts.map((n) => permissionFor(account, t, al, n))),
  );
  const perms = groups.flat();
  const calls = [
    { address: MULTICALL3, abi: blockAbi, functionName: "getBlockNumber", args: [] },
    { address: MULTICALL3, abi: blockAbi, functionName: "getCurrentBlockTimestamp", args: [] },
    g("paused"), g("agentOf"), g("mandate"), g("spentToday"), g("soldToday"), g("portfolioValue"), g("tolerance"), g("researchHash"), g("targetsCooldown"), g("lastTargetsAt"),
    { address: ADDR.usdc, abi: erc20Abi, functionName: "balanceOf", args: [account] },
    { address: ADDR.usdc, abi: erc20Abi, functionName: "balanceOf", args: [ADDR.guard] },
    ...STOCKS.flatMap((s) => [
      g("stockConfig", [account, s.token]), g("weightOf", [account, s.token]), g("targetBps", [account, s.token]), g("weightBounds", [account, s.token]),
      { address: s.token, abi: b20Abi, functionName: "balanceOfUI", args: [account] },
      { address: s.token, abi: b20Abi, functionName: "uiMultiplier", args: [] },
      { address: s.token, abi: b20Abi, functionName: "effectiveAt", args: [] },
      { address: s.token, abi: b20Abi, functionName: "newUIMultiplier", args: [] },
      { address: s.feed, abi: feedAbi, functionName: "latestRoundData", args: [] },
      { address: ADDR.swap, abi: swapAbi, functionName: "quote", args: [ADDR.usdc, s.token, QUOTE_IN] },
    ]),
    ...perms.flatMap((p) => [
      { address: ADDR.spm, abi: spmAbi, functionName: "isValid", args: [p] },
      { address: ADDR.spm, abi: spmAbi, functionName: "isRevoked", args: [p] },
      { address: ADDR.spm, abi: spmAbi, functionName: "getCurrentPeriod", args: [p] },
    ]),
  ];
  // batchSize 0: viem would otherwise split this into ~20 requests, which throttles the public RPC and mixes blocks.
  const res = (await client.multicall({ contracts: calls as never, allowFailure: true, batchSize: 0 })) as { status: string; result?: unknown }[];
  // With allowFailure a throttled RPC comes back as "every call failed", not as an error. Only a pool quote and a
  // permission's period may fail on their own; anything else missing means there is no snapshot, so throw and let the
  // query keep the last one.
  res.forEach((x, k) => {
    const name = (calls[k] as { functionName: string }).functionName;
    if (x.status !== "success" && name !== "quote" && name !== "getCurrentPeriod") throw new Error(`Base Sepolia read failed: ${name}`);
  });
  const r = res.map((x) => (x.status === "success" ? x.result : undefined)) as unknown[];
  let i = 0;
  const next = <T,>() => r[i++] as T;
  const snap = {
    block: next<bigint>(),
    now: next<bigint>(),
    paused: next<boolean>(),
    agent: next<Address>(),
    mandate: next<readonly [bigint, bigint, bigint]>(),
    spentToday: next<bigint>(),
    soldToday: next<bigint>(),
    portfolioValue: next<bigint>(),
    tolerance: next<readonly [number, number]>(),
    researchHash: next<Hex>(),
    targetsCooldown: next<number>(),
    lastTargetsAt: next<bigint>(),
    usdc: next<bigint>(),
    guardUsdc: next<bigint>(),
    stocks: STOCKS.map((s) => {
      const cfg = next<{ allowed: boolean; feed: Address; bandBps: number; staleBandBps: number; maxStaleness: number; hardStaleLimit: number; maxShares: bigint; corporateActionWindow: number }>();
      const [weight, target, bounds, shares, uiMult, effectiveAt, newUIMultiplier, round, quote] = [next<number>(), next<number>(), next<readonly [number, number]>(), next<bigint>(), next<bigint>(), next<bigint>(), next<bigint>(), next<readonly [bigint, bigint, bigint, bigint, bigint]>(), next<bigint>()];
      // Feed answers have 8 decimals (D32); prices on screen are 18-decimal per UI share, like the receipts.
      const price = round ? round[1] * 10n ** 10n : undefined;
      const quoteUI = quote && uiMult ? (quote * uiMult) / 10n ** 18n : undefined;
      const poolPrice = quoteUI ? (QUOTE_IN * 10n ** 12n * 10n ** 18n) / quoteUI : undefined;
      return { ...s, cfg, weight, target, bounds, shares, uiMultiplier: uiMult, effectiveAt, newUIMultiplier, price, updatedAt: round?.[3], poolPrice };
    }),
    permissions: groups.map((g) => {
      const slots = g.map((p) => ({ token: p.token, allowance: p.allowance, valid: next<boolean>(), revoked: next<boolean>(), period: next<{ spend: bigint } | undefined>() }));
      // The live slot; with none live, the newest touched slot (so a revoke shows as revoked).
      return slots.find((x) => x.valid) ?? [...slots].reverse().find((x) => x.revoked) ?? slots[0];
    }),
  };
  return snap;
}
export type Snapshot = Awaited<ReturnType<typeof readAccount>>;
