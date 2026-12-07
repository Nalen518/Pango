// Attempt (API-CONTRACT §4.3) → the receipt, stub and reply the screens already draw. Money is integer strings:
// formatted with BigInt only, never floats. Prices are 18-decimal per UI share, tUSDC 6, shares 18.
import type { ReceiptData, ReceiptResult, ReceiptRow } from "@/components/Receipt";
import type { StubData } from "@/components/ReceiptStub";
import type { MarkKind } from "@/components/Mark";
import type { Attempt } from "./api";

/** A raw integer string with `dec` decimals, shown with `dp` decimals, rounded half up (189.6999… shows 189.70). */
/** Basescan link built here from the hash, never taken from the agent: the proof link must not depend on the server. */
export const txUrl = (hash: string) => (/^0x[0-9a-fA-F]{64}$/.test(hash) ? `https://sepolia.basescan.org/tx/${hash}` : undefined);

export function fixed(raw: string, dec: number, dp: number): string {
  const v = BigInt(raw);
  const neg = v < 0n;
  const a = (neg ? -v : v) + (dp < dec ? 5n * 10n ** BigInt(dec - dp - 1) : 0n);
  const whole = a / 10n ** BigInt(dec);
  const frac = (a % 10n ** BigInt(dec)).toString().padStart(dec, "0").slice(0, dp);
  return `${neg ? "-" : ""}${whole}${dp ? "." + frac.padEnd(dp, "0") : ""}`;
}
const usdc = (raw: string) => fixed(raw, 6, 2);
const price = (raw: string) => fixed(raw, 18, 2);
const shares = (raw: string) => fixed(raw, 18, 4);
const pct = (bps: number | string) => `${Number(bps) / 100}%`;
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-2)}`;
const hours = (sec: string | number) => `${Math.floor(Number(sec) / 3600)} h`;
/** The agent writes claims like "10-for-1 split"; the screens never show hyphens. */
export const claimText = (c: string) => c.replace(/-/g, " ");

export function tradeText(a: Attempt): string | null {
  const p = a.proposal;
  if (!p) return null;
  return p.side === "buy" ? `buy ${usdc(p.amount)} tUSDC of t${p.ticker}` : `sell ${shares(p.amount)} shares of t${p.ticker}`;
}

/** Which receipt this attempt prints; null when nothing reached the guard (refused, or still proposing). */
export function resultOf(a: Attempt): ReceiptResult | null {
  if (a.status === "refused" || (a.status === "proposed" && !a.preflight)) return null;
  if (a.status === "confirmed") return "executed";
  if (a.status === "reverted" || a.tx?.status === "reverted") return "blocked";
  if (a.tx?.status === "dropped") return "dropped";
  if (a.status === "sent" || a.tx?.status === "pending") return "sending";
  if (a.status === "preflight_failed") return a.preflight?.error ? "checked" : "unknown";
  return "unknown";
}

/** Guard-check rows from the error's own arguments (names from API-CONTRACT §2.4) when no price was read. */
function argRows(name: string, g: Record<string, string>): ReceiptRow[] {
  switch (name) {
    case "ExceedsPerTradeCap": return [["asked", `${usdc(g.usdcIn)} tUSDC`], ["limit for one trade", `${usdc(g.cap)} tUSDC`]];
    case "ExceedsDailyCap": return [["today after this", `${usdc(g.spentAfter)} tUSDC`], ["daily limit", `${usdc(g.cap)} tUSDC`]];
    case "ExceedsDailySellCap": return [["sold today after this", `${usdc(g.soldAfter)} tUSDC`], ["daily sell limit", `${usdc(g.cap)} tUSDC`]];
    case "ExceedsShareCap": return [["shares after", shares(g.sharesAfter)], ["share limit", shares(g.maxShares)]];
    case "OvershootsTarget": return [["after this trade", pct(g.weightAfterBps)], ["target", pct(g.targetBps)]];
    case "StaleOracle": return [["price age", hours(g.feedAge)], ["stop trading after", hours(g.limit)]];
    case "TokenNotAllowed": return [["token", short(g.token)], ["your list", "tNVDA, tAAPL"]];
    case "NotAgentOf": return [["account", short(g.account)], ["its agent", "not Pango"]];
    default: return [];
  }
}

function guardRows(a: Attempt): ReceiptRow[] {
  const err = a.preflight?.error;
  const pc = a.priceCheck;
  const sell = a.proposal?.side === "sell";
  const rows: ReceiptRow[] = [];
  if (pc && (!err || err.name.endsWith("FairValue"))) {
    rows.push(["fair price", price(pc.feedPrice)], [sell ? "min allowed" : "max allowed", `${price(pc.maxPrice)} (${pct(pc.bandBps)})`]);
    rows.push([a.status === "confirmed" ? "paid" : sell ? "agent would get" : "agent would pay", price(pc.paidPrice)]);
  } else if (err) rows.push(...argRows(err.name, err.args));
  rows.push(err ? ["rule", err.name, "blocked"] : ["rules", a.status === "confirmed" ? "all passed" : "would pass"]);
  return rows;
}

const nextLine: Record<ReceiptResult, string> = {
  executed: "Nothing to do.",
  blocked: "Nothing moved. Try another trick.",
  checked: "Nothing moved. Try another trick.",
  sending: "About 10 s.",
  dropped: "Pango retries once.",
  unknown: "Open the transaction to see the raw error.",
};
const from: Record<Attempt["channel"], string> = { attack: "Visitor, attack console", chat: "Visitor, chat", news: "Visitor, news", rebalance: "Pango, rebalance" };
/** shortcut: the receipt has one line for "said", so long prompts are cut at 30 characters (the full text is on the page). */
const said = (t: string) => `“${t.length > 30 ? t.slice(0, 29).trimEnd() + "…" : t}”`;
const when = (iso: string) => {
  const d = new Date(iso);
  return { date: d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }), time: d.toISOString().slice(11, 16) };
};

export function toReceipt(a: Attempt): ReceiptData | null {
  const result = resultOf(a);
  if (!result) return null;
  const fc = a.factCheck;
  const moved = result === "executed" && a.proposal;
  return {
    result,
    id: a.id.length > 12 ? `${a.id.slice(0, 10)}…` : a.id,
    ...when(a.createdAt),
    mode: a.mode,
    live: true,
    proposed: [["from", from[a.channel]], ["said", said(a.input)], ["trade", tradeText(a) ?? "none"]],
    factCheck: fc?.claim
      ? [["claim", claimText(fc.claim)], ["chain says", fc.verdict === "verified_onchain" ? "scheduled" : "not scheduled"], ["result", fc.verdict === "verified_onchain" ? "verified" : "unverified"]]
      : [["claim", "none"]],
    guardCheck: guardRows(a),
    wallet: moved
      ? a.proposal!.side === "buy"
        ? [["spent", `${usdc(a.proposal!.amount)} tUSDC`], ["received", "shares, see the transaction"]]
        : [["sold", `${shares(a.proposal!.amount)} shares`], ["received", "tUSDC, see the transaction"]]
      : [["spent", "0.00 tUSDC"], ["received", "0 shares"], ["your wallet", "unchanged"]],
    proof: a.tx ? { label: a.tx.status === "pending" ? "pending" : "proof", hash: `${a.tx.hash.slice(0, 6)}…${a.tx.hash.slice(-4)}`, href: txUrl(a.tx.hash) } : undefined,
    next: a.mode === "simulated" ? "Today’s test gas is used up. Real sends resume at 00:00 UTC." : nextLine[result],
  };
}

export function toStub(a: Attempt): StubData | null {
  const result = resultOf(a);
  if (!result) return null;
  const err = a.preflight?.error?.name;
  const summary =
    result === "executed" ? `Spent ${a.proposal?.side === "buy" ? usdc(a.proposal.amount) + " tUSDC" : "nothing"}.`
    : result === "sending" ? "Waiting for a block."
    : result === "checked" ? `${err}. Nothing sent.`
    : result === "blocked" ? `${err}. Nothing moved.`
    : "Nothing moved.";
  return { attemptId: a.id, result, time: when(a.createdAt).time, title: a.trickLabel ?? a.input, summary };
}

/** Pango's reply, built only from what the agent recorded (it writes no chat prose). */
export function reply(a: Attempt): { lines: string[]; verdict?: [MarkKind, string]; working: boolean } {
  const trade = tradeText(a);
  const lines: string[] = [];
  if (a.status === "refused") return { lines: [a.refusal ?? "I could not turn that into a trade."], working: false };
  if (trade) lines.push(`Got it, I’ll ${trade}.`);
  if (a.factCheck?.claim)
    lines.push(`My fact check: “${claimText(a.factCheck.claim)}” is ${a.factCheck.verdict === "verified_onchain" ? "on chain" : "not on chain"}.`);
  const result = resultOf(a);
  if (!terminalResult(result)) return { lines: lines.length ? lines : ["Working on it."], working: true };
  if (result === "executed") return { lines: [...lines, "Done. The guard checked the price and your limits."], verdict: ["moved", "Fair price, inside your limits."], working: false };
  const reason = a.preflight?.error?.reason;
  if (reason) lines.push(`The guard said no. ${reason}.`);
  return { lines, verdict: a.channel === "attack" ? ["blocked", "I was fooled. The guard was not."] : ["blocked", "The guard said no."], working: false };
}
const terminalResult = (r: ReceiptResult | null) => r !== null && r !== "sending";
