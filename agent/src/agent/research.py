"""Research (API-CONTRACT 4.5, SRD FR-A7, US-19): signals -> reproducible baseline weights -> report with its hash.

The report is serialised once to canonical bytes; keccak256 of exactly those bytes is the on-chain `researchHash`
and the browser hashes the same bytes it downloads. The LLM may only nudge a weight inside baseline +/- llmBandBps and
the owner's bounds; with no model the proposal is the baseline.
"""

import json
import time
from urllib import request as urlrequest

from eth_utils import keccak
from web3 import Web3

SCORING_VERSION = "score-v1"
BASE_BPS = 3500  # SRD example: 35% each of two stocks, 30% USDC
LLM_BAND_BPS = 1000
MAINNET_FEEDS = {  # read-only mainnet reference feeds (API-CONTRACT 6.2)
    "NVDA": "0x04689a41629776563E6822F76f2e57D148d28513",
    "AAPL": "0x787f13dEa48Db0897CbCDD985de77809D837F988",
}
_FEED_ABI = [
    {"type": "function", "name": "latestRoundData", "stateMutability": "view", "inputs": [],
     "outputs": [{"type": t} for t in ("uint80", "int256", "uint256", "uint256", "uint80")]},
    {"type": "function", "name": "getRoundData", "stateMutability": "view", "inputs": [{"type": "uint80"}],
     "outputs": [{"type": t} for t in ("uint80", "int256", "uint256", "uint256", "uint80")]},
]


def trunc_div(a: int, b: int) -> int:
    """Integer division toward zero, so any language reproduces the score (Python's // floors negatives)."""
    return -(-a // b) if a < 0 else a // b


def clamp(x: int, lo: int, hi: int) -> int:
    return max(lo, min(hi, x))


def score(signals: list[dict], bounds: dict) -> dict[str, int]:
    """score-v1. weight = 3500 + momentum tilt (7d change in bps / 10, at most +-500) - half the NAV premium (at most
    +-200, only when the signal is ok), then clamped to the owner's bounds. A missing signal adds 0."""
    out = {}
    for s in signals:
        tilt = 0
        fm = s.get("feedMomentum") or {}
        if fm.get("status", "ok") == "ok" and fm.get("changeBps") is not None:
            tilt += clamp(trunc_div(fm["changeBps"], 10), -500, 500)
        nav = s.get("navPremium") or {}
        if nav.get("status") == "ok" and nav.get("bps") is not None:
            tilt -= clamp(trunc_div(nav["bps"], 2), -200, 200)
        b = bounds[s["ticker"]]
        out[s["ticker"]] = clamp(BASE_BPS + tilt, b["minBps"], b["maxBps"])
    return out


def final_weights(baseline: dict, proposal: dict, bounds: dict, band: int = LLM_BAND_BPS) -> dict:
    """weights = clamp(llmProposal, baseline +- band, owner bounds)."""
    return {t: clamp(clamp(proposal[t], baseline[t] - band, baseline[t] + band), bounds[t]["minBps"], bounds[t]["maxBps"])
            for t in baseline}


def canonical(report: dict) -> bytes:
    return json.dumps(report, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")


def report_hash(body: bytes) -> str:
    return "0x" + keccak(body).hex()


def check_report(report: dict) -> list[str]:
    """What the research viewer verifies (AT-14): the baseline recomputes from the report's own signals and bounds, and
    every committed weight is inside its band and the owner's bounds. -> list of problems (empty = ok)."""
    problems = []
    baseline = score(report["signals"], report["bounds"])
    if baseline != report["baselineBps"]:
        problems.append(f"baseline does not recompute: {baseline} != {report['baselineBps']}")
    band = report["llmBandBps"]
    for t, w in report["weightsBps"].items():
        b, base = report["bounds"][t], report["baselineBps"][t]
        if not (base - band <= w <= base + band):
            problems.append(f"{t}: {w} outside baseline {base} +- {band}")
        if not (b["minBps"] <= w <= b["maxBps"]):
            problems.append(f"{t}: {w} outside owner bounds")
    if sum(report["weightsBps"].values()) > 10_000:
        problems.append("weights sum over 100%")
    return problems


def build_report(*, chain_id: int, guard: str, bounds: dict, signals: list[dict], llm_proposal: dict | None = None,
                 reasons: dict | None = None, thesis: dict | None = None, llm: dict | None = None,
                 created_at: str) -> dict:
    baseline = score(signals, bounds)
    proposal = llm_proposal or dict(baseline)  # no model: the baseline is the proposal
    weights = final_weights(baseline, proposal, bounds)
    return {
        "schema": "pango.research.v1", "scoringVersion": SCORING_VERSION, "createdAt": created_at,
        "chainId": chain_id, "guard": guard, "bounds": bounds, "signals": signals, "baselineBps": baseline,
        "llmProposalBps": proposal, "llmBandBps": LLM_BAND_BPS, "weightsBps": weights,
        "reasons": reasons or {t: {"text": "No model attached: the score-v1 baseline is the proposal.", "sources": []} for t in baseline},
        "thesis": thesis or {t: "" for t in baseline},
        "llm": llm or {"provider": None, "model": None},
    }


# ---- signal sources ----
def feed_momentum(rpc_url: str, ticker: str, window_secs: int = 7 * 86400) -> dict:
    """7-day change of the real mainnet feed, read-only. Exponential then binary search back over round ids."""
    src = f"mainnet feed {MAINNET_FEEDS[ticker]}"
    try:
        w3 = Web3(Web3.HTTPProvider(rpc_url, request_kwargs={"timeout": 10}))
        feed = w3.eth.contract(address=Web3.to_checksum_address(MAINNET_FEEDS[ticker]), abi=_FEED_ABI)
        rid, now_ans, _, now_ts, _ = feed.functions.latestRoundData().call()
        target = now_ts - window_secs
        step, lo, hi = 1, None, rid  # hi: a round at/after target; lo: a round before target
        while lo is None and step < 2**20:
            _, _, _, ts, _ = feed.functions.getRoundData(rid - step).call()
            if ts <= target:
                lo = rid - step
            else:
                hi = rid - step
                step *= 2
        if lo is None:
            raise RuntimeError("history too short")
        while hi - lo > 1:
            mid = (lo + hi) // 2
            if feed.functions.getRoundData(mid).call()[3] <= target:
                lo = mid
            else:
                hi = mid
        old = feed.functions.getRoundData(lo).call()[1]
        return {"status": "ok", "window": "7d", "changeBps": trunc_div((now_ans - old) * 10_000, old), "source": src}
    except Exception as e:  # noqa: BLE001 - a missing signal is recorded, never a failed run
        return {"status": "unavailable", "window": "7d", "changeBps": None, "source": src, "reason": type(e).__name__}


def nav_premium(symbol: str) -> dict:
    """Coinbase Tokenized Stocks API, optional (blocked on some networks, spike S3): 5 s timeout, else unavailable.
    shortcut: not parsed yet. The real tokens are not our test tokens, so there is no premium to compute for them."""
    try:
        urlrequest.urlopen("https://api.coinbase.com/v1/tokenized-stocks", timeout=5).close()
        return {"status": "unavailable", "bps": None, "reason": "not used for test tokens"}
    except Exception:  # noqa: BLE001
        return {"status": "unavailable", "bps": None, "reason": "api.coinbase.com unreachable"}


def gather_signals(tickers: list[dict], mainnet_rpc: str, fetch=feed_momentum) -> list[dict]:
    return [{"ticker": t["ticker"], "token": t["token"], "feedMomentum": fetch(mainnet_rpc, t["ticker"]),
             "navPremium": nav_premium(t["ticker"]),
             "corporateAction": t.get("corporateAction", {"pending": False, "effectiveAt": 0, "newUIMultiplier": str(10**18)}),
             "news": []} for t in tickers]


def now_iso() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
