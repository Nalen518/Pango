"""Research (API-CONTRACT 4.5, SRD FR-A7, US-19): signals -> reproducible baseline weights -> report with its hash.

The report is serialised once to canonical bytes; keccak256 of exactly those bytes is the on-chain `researchHash`
and the browser hashes the same bytes it downloads. The LLM may only nudge a weight inside baseline +/- llmBandBps and
the owner's bounds; with no model the proposal is the baseline.
"""

import json
import logging
import re
import time
import xml.etree.ElementTree as ET  # expat in Python 3.11 refuses entity-expansion bombs
from urllib import request as urlrequest
from datetime import timezone
from email.utils import parsedate_to_datetime
from urllib.parse import urlparse

from eth_utils import keccak
from web3 import Web3

SCORING_VERSION = "score-v1"
BASE_BPS = 3500  # SRD example: 35% each of two stocks, 30% USDC
LLM_BAND_BPS = 1000
log = logging.getLogger("pango")
MAINNET_FEEDS = {  # read-only mainnet reference feeds (API-CONTRACT 6.2)
    "NVDA": "0x04689a41629776563E6822F76f2e57D148d28513",
    "AAPL": "0x787f13dEa48Db0897CbCDD985de77809D837F988",
}
_FEED_ABI = [
    {"type": "function", "name": "decimals", "stateMutability": "view", "inputs": [], "outputs": [{"type": "uint8"}]},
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


def real_prices(rpc_url: str) -> dict[str, int]:
    """The latest real mainnet price per stock, 8 decimals, read only. A failed read leaves the stock out."""
    w3, out = Web3(Web3.HTTPProvider(rpc_url, request_kwargs={"timeout": 10})), {}
    for t, a in MAINNET_FEEDS.items():
        try:
            f = w3.eth.contract(address=Web3.to_checksum_address(a), abi=_FEED_ABI).functions
            ans = f.latestRoundData().call()[1] * 10**8 // 10 ** f.decimals().call()
            if ans > 0:
                out[t] = ans
        except Exception as e:  # noqa: BLE001 - the test price just stays where it is
            log.warning("real price unavailable for %s: %s", t, type(e).__name__)
    return out


def nav_premium(symbol: str) -> dict:
    """shortcut: no NAV premium is scored. Our tokens are test tokens, so a premium over the real tokens' NAV means
    nothing for them; the real tokens are only shown (real_tokens), never scored."""
    return {"status": "unavailable", "bps": None, "reason": "not used for test tokens"}


# ---- the real Coinbase tokenized stocks (NVDAc, AAPLc), read only (D45). Shown beside our test tokens, never traded.
TOKENIZED_API = "https://api.coinbase.com/v1/tokenized-stocks?page_size=500"
_ADDR = re.compile(r"^0x[0-9a-fA-F]{40}$")
_real = {"at": 0.0, "data": {}}


def parse_tokens(data: dict) -> dict[str, dict]:
    """Public Tokenized Stocks API JSON -> {ticker: what the real token says}. Fields per Base docs (API-CONTRACT 6.3).
    shortcut: first page only (page_size 500); add next_page_token paging if the list ever outgrows that."""
    out = {}
    for t in data.get("tokens", []):
        sym = str(t.get("symbol", "")).upper()
        ticker = sym[:-1] if sym.endswith("C") else sym  # NVDAc -> NVDA
        if ticker in SEC_CIK and _ADDR.match(str(t.get("contract_address", ""))):
            # The API leaves out empty and zero fields, and its docs say neither is a usable value: both become None.
            val = {k: str(t[f]) if t.get(f) else None for k, f in
                   (("multiplier", "multiplier"), ("navPrice", "nav_price"), ("navUpdatedAt", "nav_price_updated_at"))}
            out[ticker] = {"status": "ok", "symbol": str(t["symbol"])[:12], "address": t["contract_address"], **val,
                           "source": "api.coinbase.com/v1/tokenized-stocks"}
    return out


def real_tokens() -> dict[str, dict]:
    """The real tokens by ticker, cached 10 min (a failure too, so a blocked network costs one 5 s wait). {} when the
    API cannot be read: callers then record "unavailable", never an error."""
    if time.time() - _real["at"] < 600:
        return _real["data"]
    data: dict = {}
    try:
        with urlrequest.urlopen(urlrequest.Request(TOKENIZED_API, headers=_UA), timeout=5) as r:
            data = parse_tokens(json.loads(r.read(2_000_000)))
    except Exception as e:  # noqa: BLE001
        log.warning("tokenized stocks api unavailable: %s", type(e).__name__)
    _real.update(at=time.time(), data=data)
    return data


# ---- news (D43). Only these fixed sources are read, never a link from a visitor. A headline is a hint, not a fact:
# what moves money is checked on chain (split -> the token's pending multiplier, price -> the guard's fair-value check).
SEC_CIK = {"NVDA": 1045810, "AAPL": 320193}
COMPANY = {"NVDA": "NVIDIA", "AAPL": "Apple"}
TRUSTED = {"reuters.com", "bloomberg.com", "cnbc.com", "wsj.com", "apnews.com", "ft.com", "marketwatch.com",
           "barrons.com", "finance.yahoo.com", "investors.com", "fool.com", "forbes.com", "businessinsider.com"}
SEC_ITEMS = {"1.01": "material agreement", "2.02": "quarterly results", "5.02": "officer or director change",
             "5.03": "charter or bylaw change", "5.07": "shareholder vote", "7.01": "public disclosure", "8.01": "other event"}
NEWS_PER_SOURCE = 3
SEC = "SEC EDGAR"  # its 8-K rows are category labels: listed as sources, never tagged
_UA = {"User-Agent": "Pango-demo research (hackathon testnet project)", "Accept-Encoding": "identity"}


def _get(url: str) -> bytes:
    for attempt in (1, 2):  # one retry: Google News answers an odd request with an error now and then
        try:
            with urlrequest.urlopen(urlrequest.Request(url, headers=_UA), timeout=10) as r:
                return r.read(2_000_000)  # a feed larger than this is cut, then fails to parse: recorded as no news
        except OSError:
            if attempt == 2:
                raise
            time.sleep(2)


def _host(url: str) -> str:
    h = urlparse(url).hostname or ""
    return h[4:] if h.startswith("www.") else h


def parse_edgar(data: dict, cik: int) -> list[dict]:
    """SEC submissions JSON -> the latest 8-K filings: the company's own official announcements (a real split is here)."""
    r, out = data["filings"]["recent"], []
    for i, form in enumerate(r["form"]):
        if form != "8-K" or len(out) == NEWS_PER_SOURCE:
            continue
        what = [SEC_ITEMS[c] for c in r["items"][i].split(",") if c in SEC_ITEMS] or ["filing"]
        out.append({"title": f"8-K: {', '.join(what)}", "publishedAt": f"{r['filingDate'][i]}T00:00:00Z", "source": SEC,
                    "url": f"https://www.sec.gov/Archives/edgar/data/{cik}/{r['accessionNumber'][i].replace('-', '')}/"
                           f"{r['primaryDocument'][i]}"})
    return out


def parse_headlines(xml: bytes) -> list[dict]:
    """Google News RSS -> headlines from TRUSTED outlets only (by the publisher url the feed names)."""
    out = []
    for it in ET.fromstring(xml).iterfind("./channel/item"):
        src = it.find("source")
        link = it.findtext("link") or ""
        if src is None or _host(src.get("url", "")) not in TRUSTED or not link.startswith("https://"):
            continue
        title = (it.findtext("title") or "").removesuffix(f" - {src.text}")[:200]
        when = parsedate_to_datetime(it.findtext("pubDate") or "").astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        out.append({"title": title, "url": link, "publishedAt": when, "source": src.text or ""})
        if len(out) == NEWS_PER_SOURCE:
            break
    return out


def fetch_news(ticker: str) -> list[dict]:
    out = []
    for name, read in ((SEC, lambda: parse_edgar(json.loads(_get(f"https://data.sec.gov/submissions/CIK{SEC_CIK[ticker]:010d}.json")),
                                     SEC_CIK[ticker])),
                       ("Google News", lambda: parse_headlines(_get(f"https://news.google.com/rss/search?q={COMPANY[ticker]}+stock"
                                              "&hl=en-US&gl=US&ceid=US:en")))):
        try:
            out += read()
        except Exception as e:  # noqa: BLE001 - one source down means fewer items, never a failed run
            log.warning("news source %s unavailable for %s: %s %s", name, ticker, type(e).__name__, getattr(e, "code", ""))
    return out


NEWS_STEP_BPS, NEWS_CAP_BPS = 100, 300  # one point per net headline, at most 3 points: well inside the 10-point band


def news_nudge(news: list[dict], tags: list[str], split_pending: bool) -> tuple[int, str]:
    """The model's tags (up / down / neutral, one per item) -> (bps nudge, reason text written here, not by the model).
    A headline that claims a split counts only if the split is scheduled on the token itself."""
    up = down = ignored = 0
    for n, tag in zip(news, tags):
        if "split" in n["title"].lower() and not split_pending:
            n["tag"], ignored = "ignored", ignored + 1
            continue
        n["tag"] = tag
        up, down = up + (tag == "up"), down + (tag == "down")
    bps = clamp((up - down) * NEWS_STEP_BPS, -NEWS_CAP_BPS, NEWS_CAP_BPS)
    text = (f"{len(news)} headlines read: {up} positive, {down} negative. "
            + (f"Moved {'up' if bps > 0 else 'down'} {abs(bps) // 100} point{'s' * (abs(bps) != 100)} from the score."
               if bps else "No change from the score."))
    if ignored:
        text += f" {ignored} split claim{'s' * (ignored > 1)} not scheduled on chain, ignored."
    return bps, text


def gather_signals(tickers: list[dict], mainnet_rpc: str) -> list[dict]:
    real = real_tokens()
    return [{"ticker": t["ticker"], "token": t["token"], "feedMomentum": feed_momentum(mainnet_rpc, t["ticker"]),
             "navPremium": nav_premium(t["ticker"]),
             "realToken": real.get(t["ticker"]) or {"status": "unavailable"},
             "corporateAction": t.get("corporateAction", {"pending": False, "effectiveAt": 0, "newUIMultiplier": str(10**18)}),
             "news": fetch_news(t["ticker"]) if t["ticker"] in SEC_CIK else []} for t in tickers]


def now_iso() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
