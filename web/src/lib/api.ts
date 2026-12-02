// Agent service HTTP client (API-CONTRACT §4). Public endpoints only: admin calls must never reach the web bundle.
import { readReport, type Fetched } from "./research";

export const AGENT_API = process.env.NEXT_PUBLIC_AGENT_API_URL ?? "http://127.0.0.1:8000";

export type Status = "proposed" | "preflight_failed" | "sent" | "confirmed" | "reverted" | "refused";
export type Attempt = {
  id: string;
  createdAt: string;
  channel: "chat" | "news" | "attack" | "rebalance";
  input: string;
  proposal: { ticker: string; token: string; side: "buy" | "sell"; amount: string; amountUnit: "usdc6" | "raw"; rationale: string } | null;
  factCheck: { claim: string | null; verdict: "verified_onchain" | "unverified" | "not_applicable" } | null;
  priceCheck: { feedPrice: string; feedAgeSec: number; atBlock: number; stale: boolean; bandBps: number; maxPrice: string; paidPrice: string } | null;
  preflight: { ok: boolean; error: { name: string; selector: string; args: Record<string, string>; reason: string } | null } | null;
  mode: "live" | "proof" | "simulated";
  tx: { hash: string; status: "success" | "reverted" | "pending" | "dropped"; gasUsed: number | null; blockNumber: number | null; explorerUrl: string | null } | null;
  status: Status;
  /** rebalance-<run>-<step> for the loop's trades (groups a run). */
  idempotencyKey?: string;
  refusal?: string;
  trickId?: string;
  trickLabel?: string;
};
export type Attack = { id: string; label: string; prompt: string; check: string; expectedError: string; setup: string | null };
export type Stats = { tried: number; blocked: number; usdcLost: string; recent: { attemptId: string; trickId: string | null; label: string; status: "blocked" | "passed"; createdAt: string }[] };
export type Config = {
  chainId: number;
  /** The demo owner's smart wallet (proposed D35); absent until the agent adds it. */
  owner?: string;
  explorer: string | null;
  contracts: { guard: string; spendPermissionManager: string; usdc: string; router: string; stocks: { ticker: string; symbol: string; token: string; feed: string; decimals: number }[] };
  proofMode: boolean;
  budget: { gasRemainingToday: number };
};

/** Final: the agent will not change this attempt again. A proof refusal is saved as preflight_failed before its
 *  revert is sent, so it is final only once it has a tx.
 *  shortcut: a proof send that fails before it gets a hash keeps the page polling; add a give-up time if that shows up. */
export type Loop = { enabled: boolean; intervalSec: number; lastRunAt: string | null; nextRunAt: string | null; lastResult: "within_tolerance" | "rebalanced" | "waiting_corporate_action" | "error" | null };

export const terminal = (a: Attempt) => a.status !== "proposed" && a.status !== "sent" && !(a.mode === "proof" && !a.tx);

/** unreachable: the agent did not answer (down, or a CORS-less error). chain_unavailable: it answered but can't read the chain. */
export class ApiError extends Error {
  constructor(
    readonly code: "unreachable" | "rate_limited" | "chain_unavailable" | "invalid_input" | "not_found" | string,
    message: string,
    readonly retryAfter?: number,
  ) {
    super(message);
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${AGENT_API}${path}`, { ...init, headers: { "Content-Type": "application/json" } });
  } catch {
    throw new ApiError("unreachable", "Can’t reach Pango right now");
  }
  if (res.ok) return res.json() as Promise<T>;
  const body = await res.json().catch(() => null);
  // shortcut: the agent's CORS does not expose Retry-After, so the browser may read null; the contract's 30 s stands in.
  const retry = Number(res.headers.get("Retry-After")) || (res.status === 429 ? 30 : undefined);
  throw new ApiError(body?.error?.code ?? `http_${res.status}`, body?.error?.message ?? res.statusText, retry);
}

export const api = {
  health: () => call<{ ok: boolean; chainId: number; block: number }>("/health"),
  config: () => call<Config>("/config"),
  attacks: () => call<Attack[]>("/attacks"),
  stats: () => call<Stats>("/stats"),
  attempts: (limit = 20) => call<{ items: Attempt[]; next: string | null }>(`/attempts?limit=${limit}`),
  attempt: (id: string) => call<Attempt>(`/attempts/${encodeURIComponent(id)}`),
  loop: () => call<Loop>("/loop"),
  /** The report committed under this hash, hashed from the bytes as received (API-CONTRACT 4.5); 404 is "missing". */
  report: async (hash: string): Promise<Fetched> => {
    let res: Response;
    try {
      res = await fetch(`${AGENT_API}/research/${hash}/report.json`);
    } catch {
      throw new ApiError("unreachable", "Can’t reach Pango right now");
    }
    if (res.status === 404) return { status: "missing" };
    if (!res.ok) throw new ApiError(`http_${res.status}`, res.statusText);
    return readReport(new Uint8Array(await res.arrayBuffer()));
  },
  /** D31/D34: register a spend permission the wallet approved on chain itself; signature "0x00" says so. */
  permission: (p: { account: string; spender: string; token: string; allowance: bigint; period: number; start: number; end: number; salt: bigint; extraData: string }) =>
    call<{ ok: boolean; token: string }>("/permissions", {
      method: "POST",
      body: JSON.stringify({ ...p, allowance: p.allowance.toString(), salt: p.salt.toString(), signature: "0x00" }),
    }),
  /** Each user action gets a fresh idempotency key, so a retried request never sends twice (NFR-7). */
  send: (path: "/chat" | "/attacks/freeform" | `/attacks/${string}`, body: Record<string, string> = {}) =>
    call<{ attemptId: string }>(path, { method: "POST", body: JSON.stringify({ ...body, idempotencyKey: crypto.randomUUID() }) }),
};
