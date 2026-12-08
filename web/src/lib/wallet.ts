// The demo owner's wallet path (D34): a Coinbase Smart Wallet whose signer is MetaMask. MetaMask sends plain
// transactions to the wallet's execute / executeBatch and pays the gas. Testnet only: every send checks chain 84532.
import {
  BaseError, ExecutionRevertedError, createWalletClient, custom, decodeErrorResult, encodeFunctionData, pad,
  type Address, type EIP1193Provider, type Hex,
} from "viem";
import { baseSepolia } from "viem/chains";
import guardJson from "./abi/PangoGuard.json" with { type: "json" };
import { ADDR, ALLOWANCE, SALTS, STOCKS, client, permissionFor, usdcAllowances } from "./chain.ts";

export const FACTORY = "0x0BA5ED0c6AA8c49038F819E587E2633c4A9F428a" as const;
const CHAIN_HEX = "0x14a34"; // 84532
const guardAbi = guardJson as readonly unknown[] as import("viem").Abi;

const callTuple = { name: "calls", type: "tuple[]", components: [{ name: "target", type: "address" }, { name: "value", type: "uint256" }, { name: "data", type: "bytes" }] } as const;
const walletAbi = [
  { type: "function", name: "execute", stateMutability: "payable", inputs: [{ name: "target", type: "address" }, { name: "value", type: "uint256" }, { name: "data", type: "bytes" }], outputs: [] },
  { type: "function", name: "executeBatch", stateMutability: "payable", inputs: [callTuple], outputs: [] },
  { type: "function", name: "isOwnerAddress", stateMutability: "view", inputs: [{ name: "account", type: "address" }], outputs: [{ type: "bool" }] },
] as const;
const factoryAbi = [
  { type: "function", name: "createAccount", stateMutability: "payable", inputs: [{ name: "owners", type: "bytes[]" }, { name: "nonce", type: "uint256" }], outputs: [{ name: "account", type: "address" }] },
  { type: "function", name: "getAddress", stateMutability: "view", inputs: [{ name: "owners", type: "bytes[]" }, { name: "nonce", type: "uint256" }], outputs: [{ type: "address" }] },
] as const;
const permComponents = [
  { name: "account", type: "address" }, { name: "spender", type: "address" }, { name: "token", type: "address" }, { name: "allowance", type: "uint160" },
  { name: "period", type: "uint48" }, { name: "start", type: "uint48" }, { name: "end", type: "uint48" }, { name: "salt", type: "uint256" }, { name: "extraData", type: "bytes" },
] as const;
const spmAbi = [
  { type: "function", name: "approve", stateMutability: "nonpayable", inputs: [{ name: "p", type: "tuple", components: permComponents }], outputs: [{ type: "bool" }] },
  { type: "function", name: "revoke", stateMutability: "nonpayable", inputs: [{ name: "p", type: "tuple", components: permComponents }], outputs: [] },
  { type: "function", name: "isValid", stateMutability: "view", inputs: [{ name: "p", type: "tuple", components: permComponents }], outputs: [{ type: "bool" }] },
  { type: "function", name: "isRevoked", stateMutability: "view", inputs: [{ name: "p", type: "tuple", components: permComponents }], outputs: [{ type: "bool" }] },
  // Errors that bubble up from the manager (API-CONTRACT §6.5), for decoding.
  { type: "error", name: "InvalidSender", inputs: [{ name: "sender", type: "address" }, { name: "expected", type: "address" }] },
  { type: "error", name: "UnauthorizedSpendPermission", inputs: [] },
  { type: "error", name: "ZeroValue", inputs: [] },
  { type: "error", name: "BeforeSpendPermissionStart", inputs: [{ name: "currentTimestamp", type: "uint48" }, { name: "start", type: "uint48" }] },
  { type: "error", name: "AfterSpendPermissionEnd", inputs: [{ name: "currentTimestamp", type: "uint48" }, { name: "end", type: "uint48" }] },
] as const;

// ---- MetaMask through EIP-6963 (rdns io.metamask), never whatever window.ethereum happens to be ----
type Announce = { info: { rdns: string; name: string }; provider: EIP1193Provider };
/** Calls `found` when MetaMask announces itself, however late it loads. Returns the unsubscribe. */
export function watchMetaMask(found: (p: EIP1193Provider) => void): () => void {
  let seen: EIP1193Provider | undefined;
  const onAnnounce = (e: Event) => {
    const d = (e as CustomEvent<Announce>).detail;
    if (d?.info?.rdns !== "io.metamask" || d.provider === seen) return; // it answers every request: take it once
    seen = d.provider;
    found(d.provider);
  };
  window.addEventListener("eip6963:announceProvider", onAnnounce);
  window.dispatchEvent(new Event("eip6963:requestProvider"));
  return () => window.removeEventListener("eip6963:announceProvider", onAnnounce);
}

export async function ensureSepolia(p: EIP1193Provider) {
  if ((await p.request({ method: "eth_chainId" })) === CHAIN_HEX) return;
  try {
    await p.request({ method: "wallet_switchEthereumChain", params: [{ chainId: CHAIN_HEX }] });
  } catch (e) {
    if ((e as { code?: number }).code !== 4902) throw e;
    await p.request({
      method: "wallet_addEthereumChain",
      params: [{ chainId: CHAIN_HEX, chainName: "Base Sepolia", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: ["https://sepolia.base.org"], blockExplorerUrls: ["https://sepolia.basescan.org"] }],
    });
  }
  if ((await p.request({ method: "eth_chainId" })) !== CHAIN_HEX) throw new WalletError("wrong_chain", "MetaMask is not on Base Sepolia.");
}

// ---- the smart wallet: owners = [MetaMask, SpendPermissionManager], nonce 0 for the demo (D34) ----
export const ownersOf = (signer: Address) => [pad(signer), pad(ADDR.spm)];
export const walletAddress = (signer: Address, nonce = 0n) =>
  client.readContract({ address: FACTORY, abi: factoryAbi, functionName: "getAddress", args: [ownersOf(signer), nonce] });
/** Deployed and owned by this signer. Code alone says nothing: MetaMask accounts with EIP-7702 have code too. */
export async function walletStatus(wallet: Address, signer: Address) {
  const code = await client.getCode({ address: wallet });
  if (!code || code === "0x") return { deployed: false, owner: false };
  const isOwner = (who: Address) => client.readContract({ address: wallet, abi: walletAbi, functionName: "isOwnerAddress", args: [who] });
  // The manager must still be an owner too, or it cannot pull and every trade fails.
  const [signerOwns, managerOwns] = await Promise.all([isOwner(signer), isOwner(ADDR.spm)]);
  return { deployed: true, owner: signerOwns && managerOwns };
}

// ---- permissions: re-granting after a revoke uses the next salt, so any browser can find the live one on chain ----
export const permission = (account: Address, token: Address, n: number, allowance = token === ADDR.usdc ? ALLOWANCE.usdc : ALLOWANCE.stock) =>
  permissionFor(account, token, allowance, n);
export type Permission = ReturnType<typeof permission>;
export const TOKENS = [ADDR.usdc, ...STOCKS.map((s) => s.token)];
export type Slot = { token: Address; live: Permission[]; next?: number };
/** For each token: every live permission (normally one), at any tUSDC allowance we know of (D39), and the next unused
 *  salt for a new grant at `ceiling` (tUSDC; default 300). A revoked salt can never be used again: the manager's
 *  approve() then succeeds but changes nothing (simulated on Base Sepolia, Nov 29). */
export async function permissionSlots(account: Address, ceiling = ALLOWANCE.usdc): Promise<Slot[]> {
  const known = await usdcAllowances(account);
  const salts = Array.from({ length: SALTS }, (_, n) => n);
  const plan = TOKENS.map((token) => {
    const fresh = token === ADDR.usdc ? ceiling : ALLOWANCE.stock;
    const als = token === ADDR.usdc ? [...new Set([fresh, ...known])] : [fresh]; // fresh first: its salts are 0..SALTS-1
    return { token, perms: als.flatMap((al) => salts.map((n) => permission(account, token, n, al))) };
  });
  const contracts = plan.flatMap((x) =>
    x.perms.flatMap((p) => (["isValid", "isRevoked"] as const).map((functionName) => ({ address: ADDR.spm, abi: spmAbi, functionName, args: [p] }) as const)),
  );
  const r = (await client.multicall({ contracts, allowFailure: false, batchSize: 0 })) as boolean[];
  let k = 0;
  return plan.map(({ token, perms }) => {
    const at = perms.map((p) => ({ p, valid: r[k++], revoked: r[k++] }));
    return { token, live: at.filter((x) => x.valid).map((x) => x.p), next: salts.find((n) => !at[n].valid && !at[n].revoked) };
  });
}

// ---- the owner's calls (brief: the demo owner's setup values) ----
type Call = { target: Address; value: bigint; data: Hex };
const g = (functionName: string, args: unknown[]): Call => ({ target: ADDR.guard, value: 0n, data: encodeFunctionData({ abi: guardAbi, functionName, args }) });
export const guardCall = g;
export const setupCalls = (): Call[] => [
  g("setAgent", [ADDR.agent]),
  g("setMandate", [100_000_000n, 250_000_000n, 150_000_000n]),
  ...STOCKS.flatMap((s) => [
    g("configureStock", [s.token, { allowed: true, feed: s.feed, bandBps: 100, staleBandBps: 25, maxStaleness: 93600, hardStaleLimit: 259200, maxShares: 1_500_000_000_000_000_000n, corporateActionWindow: 3600 }]),
    g("setWeightBounds", [s.token, 1000, 4000]),
  ]),
  g("setTolerance", [200, 500]),
  g("setTargetsCooldown", [60]),
];
const spm = (functionName: "approve" | "revoke", p: Permission): Call => ({ target: ADDR.spm, value: 0n, data: encodeFunctionData({ abi: spmAbi, functionName, args: [p] }) });
/** Only tokens with no live permission: a second live one would double that token's daily ceiling. */
export const approveCalls = (account: Address, slots: Slot[]) =>
  slots.filter((x) => !x.live.length).map((x) => {
    if (x.next === undefined) throw new WalletError("failed", "This wallet has used every re-grant this app knows.");
    return spm("approve", permission(account, x.token, x.next));
  });
/** Every live permission, so nothing is left that Pango could still pull from. */
export const revokeCalls = (slots: Slot[]) => slots.flatMap((x) => x.live.map((p) => spm("revoke", p)));
/** D39: a new tUSDC ceiling in one batch. Revoke every live tUSDC permission, then approve one at `allowance` on the
 *  next salt for that amount. `slots` must come from permissionSlots(account, allowance). Returns the new struct too,
 *  for POST /permissions once the batch is confirmed. */
export function ceilingCalls(account: Address, slots: Slot[], allowance: bigint) {
  const x = slots.find((s) => s.token === ADDR.usdc)!;
  if (x.next === undefined) throw new WalletError("failed", "This wallet has used every re-grant this app knows.");
  const fresh = permission(account, ADDR.usdc, x.next, allowance);
  return { calls: [...x.live.map((p) => spm("revoke", p)), spm("approve", fresh)], fresh };
}
export const pauseCall = (paused: boolean) => [g("setPaused", [paused])];

export const batchData = (calls: Call[]) => encodeFunctionData({ abi: walletAbi, functionName: "executeBatch", args: [calls] });
export const createData = (signer: Address, nonce = 0n) => encodeFunctionData({ abi: factoryAbi, functionName: "createAccount", args: [ownersOf(signer), nonce] });

// ---- sending: simulate first (a revert costs nothing), then MetaMask signs, then wait for the receipt ----
export class WalletError extends Error {
  /** pending: MetaMask sent it but its outcome is unknown, so never say "nothing changed" (see `hash`). */
  code: "rejected" | "reverted" | "failed" | "wrong_chain" | "wrong_account" | "pending";
  hash?: Hex;
  errorName?: string;
  constructor(code: WalletError["code"], message: string, errorName?: string) {
    super(message);
    this.code = code;
    this.errorName = errorName;
  }
}
// The smart wallet's own refusals (Coinbase Smart Wallet), next to the guard's and the manager's.
const walletErrors = [{ type: "error", name: "Unauthorized", inputs: [] }, { type: "error", name: "Initialized", inputs: [] }] as const;
const decodeAbis = [guardAbi, spmAbi, walletErrors] as readonly import("viem").Abi[];
/** The revert data the node sent back, from its own error only: the error text also quotes our outgoing call. */
function revertData(e: unknown): Hex | undefined {
  for (let x = e as { cause?: unknown; data?: unknown } | undefined; x; x = x.cause as typeof x) {
    if (typeof x.data === "string" && /^0x[0-9a-fA-F]{8,}$/.test(x.data)) return x.data as Hex;
  }
}
export function revertName(e: unknown): string | undefined {
  const data = revertData(e);
  if (!data) return undefined;
  for (const abi of decodeAbis) {
    try {
      return decodeErrorResult({ abi, data }).errorName;
    } catch {
      /* try the next ABI */
    }
  }
  return `unknown error ${data.slice(0, 10)}`;
}

const rejected = (e: unknown): boolean => {
  const x = e as { code?: number; cause?: unknown } | undefined;
  return !!x && (x.code === 4001 || rejected(x.cause));
};
/** MetaMask's own "no" (code 4001), wherever it happened, as a WalletError; anything else unchanged. */
export const asRejected = (e: unknown) => (rejected(e) ? new WalletError("rejected", "You said no in MetaMask.") : e);

/** One transaction from MetaMask. `to` is the smart wallet (executeBatch) or the factory (createAccount).
 *  `onSent` runs once MetaMask has sent it, before it is confirmed. */
export async function send(p: EIP1193Provider, signer: Address, to: Address, data: Hex, onSent?: (hash: Hex) => void): Promise<Hex> {
  try {
    await ensureSepolia(p);
    const [now] = (await p.request({ method: "eth_requestAccounts" })) as Address[]; // re-request right before each send
    if (!now || now.toLowerCase() !== signer.toLowerCase()) throw new WalletError("wrong_account", "MetaMask switched to another account. Nothing was sent.");
  } catch (e) {
    throw asRejected(e);
  }
  try {
    await client.call({ account: signer, to, data });
  } catch (e) {
    const name = revertName(e);
    // A network error is not a refusal: say which one it was.
    if (!name && !(e instanceof BaseError && e.walk((x) => x instanceof ExecutionRevertedError))) {
      throw new WalletError("failed", "Can’t reach Base Sepolia to check this first. Nothing was sent.");
    }
    throw new WalletError("reverted", "This would fail on chain, so nothing was sent.", name);
  }
  let hash: Hex;
  try {
    hash = await createWalletClient({ chain: baseSepolia, transport: custom(p) }).sendTransaction({ account: signer, to, data, chain: baseSepolia });
  } catch (e) {
    throw rejected(e) ? asRejected(e) : new WalletError("failed", "MetaMask could not send it. Nothing was sent.");
  }
  onSent?.(hash);
  let cancelled = false;
  let rc;
  try {
    rc = await client.waitForTransactionReceipt({
      hash,
      onReplaced: (r) => {
        // Sped up is the same call; cancelled or replaced is not, yet its receipt also says "success".
        if (r.reason !== "repriced") cancelled = true;
      },
    });
  } catch {
    const err = new WalletError("pending", "MetaMask sent it, but Base Sepolia has not confirmed it yet. Check the transaction before trying again.");
    err.hash = hash;
    throw err;
  }
  if (cancelled) throw new WalletError("rejected", "The transaction was cancelled in MetaMask.");
  if (rc.status !== "success") throw new WalletError("reverted", "The transaction failed on chain. It used test gas, and nothing else changed.");
  return rc.transactionHash;
}
