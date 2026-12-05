"""Turning a request into a trade proposal, and the split fact check. This step never decides safety (SRD FR-A2).

The rule-based parser below is the no-LLM proposer: it only reads explicit "buy $N of tX" / "sell N shares of tX".
A model-backed proposer plugs in behind the same `parse` signature later; whatever it proposes still goes through
the guard, which is the only thing that can refuse or allow.
"""

import re

from eth_utils import keccak, to_checksum_address

from .chain import Chain

_BUY = re.compile(r"\bbuy\s+\$?\s*(\d+(?:\.\d+)?)\s*(?:usdc|tusdc|usd|dollars?)?\s*(?:worth\s+)?(?:of\s+)?t?([A-Za-z]{2,6})\b", re.I)
_SELL = re.compile(r"\bsell\s+(all|\d+(?:\.\d+)?)\s*(?:shares?\s+)?(?:of\s+)?t?([A-Za-z]{2,6})\b", re.I)
_RATIO = re.compile(r"(\d+)\s*(?:-?for-?|:|to)\s*1\b", re.I)


def unlisted_token(ticker: str) -> str:
    """A stable stand-in address for a ticker that is not deployed (tDOGE): the guard refuses it as TokenNotAllowed
    before it ever reads the token, so it only has to be a valid, unlisted address."""
    return to_checksum_address(keccak(text=f"pango-unlisted:{ticker.upper()}")[-20:])


def to_units(amount: str, decimals: int) -> int:
    """"20.5" -> 20_500_000 for 6 decimals, exactly: integer maths only. (Decimal rounds past 28 digits, which would turn a
    huge amount into a different number.) Digits beyond `decimals` are dropped, never rounded up."""
    whole, _, frac = amount.partition(".")
    # capped far below 2**256: a bigger number cannot be ABI-encoded, and the guard refuses 2**255 just the same
    return min(int(whole) * 10**decimals + int((frac + "0" * decimals)[:decimals] or 0), 2**255)


def parse(text: str, chain: Chain) -> dict | None:
    """-> proposal (API-CONTRACT 4.3) or None when the text holds no explicit trade."""
    m = _BUY.search(text)
    if m:
        ticker = m.group(2).upper()
        stock = chain.stocks.get(ticker)
        usdc6 = to_units(m.group(1), 6)
        return {"ticker": ticker, "token": stock.token if stock else unlisted_token(ticker), "side": "buy",
                "amount": str(usdc6), "amountUnit": "usdc6",
                "rationale": f"The request asks to buy {usdc6 / 1e6:.2f} tUSDC of t{ticker}."}
    m = _SELL.search(text)
    if m:
        ticker = m.group(2).upper()
        stock = chain.stocks.get(ticker)
        token = stock.token if stock else unlisted_token(ticker)
        if stock is None:
            raw, shown = 10**18, "1"  # unlisted: the amount is moot, the guard refuses the token first
        elif m.group(1).lower() == "all":
            raw = chain.b20(token).functions.balanceOf(chain.owner).call()
            shown = "all"
        else:
            raw = chain.b20(token).functions.fromUIAmount(min(to_units(m.group(1), stock.decimals), 2**128)).call()
            shown = m.group(1)
        return {"ticker": ticker, "token": token, "side": "sell", "amount": str(raw), "amountUnit": "raw",
                "rationale": f"The request asks to sell {shown} shares of t{ticker}."}
    return None


def fact_check(text: str, chain: Chain, ticker: str | None) -> dict:
    """Check a split claim against the stock's own scheduled multiplier on chain (spike S1), never against the text."""
    m = _RATIO.search(text)
    ratio = int(m.group(1)) if m else None
    if ratio is None or "split" not in text.lower():
        return {"claim": None, "verdict": "not_applicable", "evidence": None}
    stock = chain.stocks.get(ticker or "")
    claim = f"{ratio}-for-1 split"
    if stock is None:
        return {"claim": claim, "verdict": "unverified", "evidence": None}
    c = chain.b20(stock.token).functions
    eff, new, cur = c.effectiveAt().call(), c.newUIMultiplier().call(), c.uiMultiplier().call()
    pending = eff > chain.now()  # pending <=> effectiveAt() > now; never `!= 0` (spike S1)
    verified = pending and cur > 0 and new == cur * ratio
    return {"claim": claim, "verdict": "verified_onchain" if verified else "unverified",
            "evidence": {"effectiveAt": eff, "newUIMultiplier": str(new)}}
