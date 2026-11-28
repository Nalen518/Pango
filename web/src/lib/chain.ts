// Base Sepolia reads for one account (API-CONTRACT §5, F2): one multicall per refresh, so every number on a page
// comes from the same block. Addresses from contracts/deployments/84532.json (public). Testnet only.
import { createPublicClient, http, keccak256, toHex, type Address, type Hex } from "viem";
import { baseSepolia } from "viem/chains";

export const ADDR = {
  guard: (process.env.NEXT_PUBLIC_GUARD_ADDRESS ?? "0x0000000000000000000000000000000000000000") as Address,
  usdc: "0x0000000000000000000000000000000000000000" as Address,
  swap: "0x0000000000000000000000000000000000000000" as Address,
  spm: "0xf85210B21cC50302F477BA56686d2019dC9b67Ad" as Address,
  agent: "0x0000000000000000000000000000000000000000" as Address,
};
export const STOCKS = [
  { symbol: "tNVDA", ticker: "NVDA", token: "0x0000000000000000000000000000000000000000" as Address, feed: "0x0000000000000000000000000000000000000000" as Address },
  { symbol: "tAAPL", ticker: "AAPL", token: "0x0000000000000000000000000000000000000000" as Address, feed: "0x0000000000000000000000000000000000000000" as Address },
] as const;

// The demo owner's spend permissions (D34): fixed values, so their status can be read without the SDK.
export const PERMISSION = { period: 86400, start: 0, end: 2 ** 48 - 1, salt: BigInt(keccak256(toHex("pango-metamask-owner"))), extraData: "0x" as Hex };
export const ALLOWANCE = { usdc: 300_000_000n, stock: 500_000_000_000_000_000n };
export const permissionFor = (account: Address, token: Address, allowance: bigint) => ({
  account, spender: ADDR.guard, token, allowance, period: PERMISSION.period, start: PERMISSION.start, end: PERMISSION.end, salt: PERMISSION.salt, extraData: PERMISSION.extraData,
});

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

const QUOTE_IN = 100_000_000n; // the pool price is quoted for 100 tUSDC

export async function readAccount(account: Address) {
  const g = (functionName: string, args: unknown[] = [account]) => ({ address: ADDR.guard, abi: guardAbi, functionName, args }) as const;
  const perms = [permissionFor(account, ADDR.usdc, ALLOWANCE.usdc), ...STOCKS.map((s) => permissionFor(account, s.token, ALLOWANCE.stock))];
  const calls = [
    g("paused"), g("agentOf"), g("mandate"), g("spentToday"), g("soldToday"), g("portfolioValue"), g("tolerance"), g("researchHash"), g("targetsCooldown"),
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
  const [block, res] = await Promise.all([client.getBlock(), client.multicall({ contracts: calls as never, allowFailure: true }) as Promise<{ status: string; result?: unknown }[]>]);
  const r = res.map((x) => (x.status === "success" ? x.result : undefined)) as unknown[];
  let i = 0;
  const next = <T,>() => r[i++] as T;
  const snap = {
    block: block.number,
    now: block.timestamp,
    paused: next<boolean>(),
    agent: next<Address>(),
    mandate: next<readonly [bigint, bigint, bigint]>(),
    spentToday: next<bigint>(),
    soldToday: next<bigint>(),
    portfolioValue: next<bigint>(),
    tolerance: next<readonly [number, number]>(),
    researchHash: next<Hex>(),
    targetsCooldown: next<number>(),
    usdc: next<bigint>(),
    guardUsdc: next<bigint>(),
    stocks: STOCKS.map((s) => {
      const cfg = next<{ allowed: boolean; bandBps: number; staleBandBps: number; maxStaleness: number; hardStaleLimit: number; maxShares: bigint; corporateActionWindow: number }>();
      const [weight, target, bounds, shares, uiMult, effectiveAt, newUIMultiplier, round, quote] = [next<number>(), next<number>(), next<readonly [number, number]>(), next<bigint>(), next<bigint>(), next<bigint>(), next<bigint>(), next<readonly [bigint, bigint, bigint, bigint, bigint]>(), next<bigint>()];
      // Feed answers have 8 decimals (D32); prices on screen are 18-decimal per UI share, like the receipts.
      const price = round ? round[1] * 10n ** 10n : undefined;
      const quoteUI = quote && uiMult ? (quote * uiMult) / 10n ** 18n : undefined;
      const poolPrice = quoteUI ? (QUOTE_IN * 10n ** 12n * 10n ** 18n) / quoteUI : undefined;
      return { ...s, cfg, weight, target, bounds, shares, uiMultiplier: uiMult, effectiveAt, newUIMultiplier, price, updatedAt: round?.[3], poolPrice };
    }),
    permissions: perms.map((p) => ({ token: p.token, allowance: p.allowance, valid: next<boolean>(), revoked: next<boolean>(), period: next<{ spend: bigint } | undefined>() })),
  };
  return snap;
}
export type Snapshot = Awaited<ReturnType<typeof readAccount>>;
