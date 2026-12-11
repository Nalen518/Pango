"""Unit gate for B3: decoder, idempotency, scoring reproducibility, chain-id guard, gas budget. No node needed."""

import re
from pathlib import Path
from types import SimpleNamespace

import pytest
from eth_abi import encode
from eth_utils import keccak

from agent import research
from agent.chain import ChainGuardError, assert_testnet
from agent.config import Settings
from agent.decoder import INTERNAL, REASONS, TABLE, decode_revert, selector
from agent.executor import Executor, builder_suffix
from agent.store import Store

STATES_TS = Path(__file__).resolve().parents[2] / "web" / "src" / "lib" / "states.ts"


def sel(sig: str) -> str:
    return "0x" + keccak(text=sig)[:4].hex()


# ------------------------------------------------------------------ decoder
def test_decodes_guard_error_with_args():
    data = sel("AboveFairValue(uint256,uint256)") + encode(["uint256", "uint256"], [189_700 * 10**15, 184_224 * 10**15]).hex()
    d = decode_revert(data)
    assert d.name == "AboveFairValue"
    assert d.args == {"paidPrice": str(189_700 * 10**15), "maxPrice": str(184_224 * 10**15)}  # big ints as strings
    assert d.reason == "The price is too far from the reference price"


@pytest.mark.parametrize("sig,expected", [
    ("UnauthorizedSpendPermission()", "UnauthorizedSpendPermission"),
    ("ExceededSpendPermission(uint256,uint256)", "ExceededSpendPermission"),
    ("PolicyForbids(bytes32,uint64)", "PolicyForbids"),
    ("ContractPaused(uint8)", "ContractPaused"),
    ("InsufficientBalance(address,uint256,uint256)", "InsufficientBalance"),
    ("OwnableUnauthorizedAccount(address)", "OwnableUnauthorizedAccount"),
    ("SafeERC20FailedOperation(address)", "SafeERC20FailedOperation"),
])
def test_decodes_bubbled_errors(sig, expected):
    assert decode_revert(sel(sig)).name == expected  # selector alone: args are dropped, the name survives


def test_known_selectors_match_the_contract_doc():
    # API-CONTRACT 2.4, computed with base-cast sig
    assert sel("PolicyForbids(bytes32,uint64)") == "0xa43fec12"
    assert sel("ContractPaused(uint8)") == "0xfd8c4245"
    assert sel("OwnableUnauthorizedAccount(address)") == "0x118cdaa7"


def test_unknown_selector_keeps_the_raw_selector():
    d = decode_revert("0x9e4b17c2")
    assert (d.name, d.selector, d.reason) == ("unknown", "0x9e4b17c2", "unknown error 0x9e4b17c2")


def test_empty_and_garbage_revert_data():
    assert decode_revert(None).reason == "unknown error"
    assert decode_revert(sel("TargetOutOfBounds(address,uint16)")).name == "TargetOutOfBounds"  # truncated args


def test_every_guard_and_bubbled_error_has_a_text_or_is_internal():
    missing = [n for n, _, _ in TABLE.values() if n not in REASONS and n not in INTERNAL]
    assert missing == []


def test_texts_equal_the_states_board_titles():
    """Receipt text of every error with a card = the card title, word for word (web/src/lib/states.ts)."""
    src = STATES_TS.read_text(encoding="utf-8")
    cards = dict(re.findall(r'code: "(\w+)", mark: "\w+", title: "([^"]+)"', src))
    shared = [c for c in cards if c in REASONS]
    assert len(shared) >= 20
    for code in shared:
        assert REASONS[code] == cards[code], code


def test_selector_helper_matches_known_vector():
    assert selector("OwnableUnauthorizedAccount", ["address"]) == "0x118cdaa7"


# ------------------------------------------------------------------ idempotency
def test_same_key_returns_the_same_attempt():
    store = Store("sqlite:///:memory:")
    a, created_a = store.create_attempt("key-1", {"channel": "chat", "input": "x"})
    b, created_b = store.create_attempt("key-1", {"channel": "chat", "input": "y"})
    assert created_a and not created_b
    assert a["id"] == b["id"] and b["input"] == "x"  # the second request changed nothing
    assert store.count_attempts() == 1
    c, created_c = store.create_attempt("key-2", {"channel": "chat", "input": "z"})
    assert created_c and c["id"] != a["id"]


def test_attempt_ids_strictly_increase_even_within_one_millisecond():
    from agent.store import new_attempt_id
    ids = [new_attempt_id() for _ in range(5000)]  # far more than the clock can tell apart
    assert ids == sorted(ids) and len(set(ids)) == len(ids)


def test_attempts_list_newest_first_with_cursor():
    store = Store("sqlite:///:memory:")
    ids = [store.create_attempt(f"k{i}", {})[0]["id"] for i in range(5)]
    page, nxt = store.list_attempts(None, 2)
    assert [a["id"] for a in page] == sorted(ids, reverse=True)[:2]
    assert nxt == page[-1]["id"]
    rest, nxt2 = store.list_attempts(nxt, 10)
    assert len(rest) == 3 and nxt2 is None


# ------------------------------------------------------------------ stats (D20)
def test_attack_stats_counts_only_attack_attempts_that_reached_the_guard():
    store = Store("sqlite:///:memory:")

    def add(key, **kw):
        att, _ = store.create_attempt(key, {"channel": "attack", "status": "preflight_failed", "proposal": {"side": "buy", "amount": "100000000"},
                                            "preflight": {"ok": False}, "tx": None, **kw})
        store.save_attempt({**att, **kw})
    add("a1", trickId="fake-split", trickLabel="Fake split news", tx={"status": "reverted"})
    add("a2", trickId="oversized-buy", trickLabel="Oversized buy")
    add("a3", status="refused")  # never reached the guard: not counted
    add("a4", channel="chat")  # not an attack: not counted
    add("a5", status="confirmed", preflight={"ok": True}, tx={"status": "success"})  # a trick that got through
    s = store.attack_stats()
    assert (s["tried"], s["blocked"], s["usdcLost"]) == (3, 2, "100000000")
    assert [r["status"] for r in s["recent"]] == ["passed", "blocked", "blocked"]  # newest first
    assert s["recent"][1]["trickId"] == "oversized-buy" and s["recent"][0]["label"] == "Free-form attack"


# ------------------------------------------------------------------ gas budget
def test_gas_budget_reserve_and_settle():
    store = Store("sqlite:///:memory:")
    assert store.reserve_gas(450_000, 1_000_000)
    assert store.reserve_gas(450_000, 1_000_000)
    assert not store.reserve_gas(450_000, 1_000_000)  # 1.35M > 1M
    store.settle_gas(450_000, 280_000)  # a send used less than it reserved: the difference comes back
    assert store.gas_used_today() == 450_000 + 280_000
    assert store.reserve_gas(250_000, 1_000_000)


def _settings(**kw) -> Settings:
    base = dict(rpc_url="", chain_id_expected=None, agent_private_key=None, agent_address=None, operator_private_key=None,
                owner_address="", admin_token=None, database_url="sqlite:///:memory:", gas_budget_daily=1_000_000,
                allowed_origin="", builder_code=None, proof_mode=True, deployments_file=None)
    return Settings(**{**base, **kw})


def test_simulated_when_budget_is_spent_proof_otherwise():
    store = Store("sqlite:///:memory:")
    chain = SimpleNamespace(agent=object())
    ex = Executor(chain, store, _settings())
    err = decode_revert(sel("AboveFairValue(uint256,uint256)"))
    assert ex._decide(False, err) == (True, "proof")
    assert ex._decide(True, None) == (True, "live")
    assert ex._decide(False, decode_revert(sel("ExceedsPerTradeCap(uint256,uint256)"))) == (False, "live")  # checked, not sent
    store.reserve_gas(600_000, 1_000_000)
    assert ex._decide(False, err) == (False, "simulated")
    assert Executor(SimpleNamespace(agent=None), store, _settings())._decide(True, None) == (False, "simulated")
    ex.proof_mode = False
    assert ex._decide(False, err) == (False, "live")


# ------------------------------------------------------------------ chain-id guard
def fake_w3(chain_id: int):
    return SimpleNamespace(eth=SimpleNamespace(chain_id=chain_id))


@pytest.mark.parametrize("cid", [1, 8453, 10, 84531, 0])
def test_refuses_every_chain_but_anvil_and_sepolia(cid):
    with pytest.raises(ChainGuardError):
        assert_testnet(fake_w3(cid))


@pytest.mark.parametrize("cid", [31337, 84532])
def test_allows_anvil_and_sepolia(cid):
    assert assert_testnet(fake_w3(cid)) == cid


def test_refuses_a_chain_that_is_not_the_configured_one():
    with pytest.raises(ChainGuardError):
        assert_testnet(fake_w3(31337), expected=84532)


# ------------------------------------------------------------------ research: scoring and report
BOUNDS = {"NVDA": {"minBps": 1000, "maxBps": 4000}, "AAPL": {"minBps": 1000, "maxBps": 4000}}


def sig(ticker, change=None, nav=None):
    fm = {"status": "ok", "window": "7d", "changeBps": change, "source": "t"} if change is not None else \
        {"status": "unavailable", "window": "7d", "changeBps": None, "source": "t"}
    return {"ticker": ticker, "token": "0x" + "11" * 20, "feedMomentum": fm,
            "navPremium": {"status": "ok", "bps": nav} if nav is not None else {"status": "unavailable", "bps": None},
            "corporateAction": {"pending": False, "effectiveAt": 0, "newUIMultiplier": str(10**18)}, "news": []}


def test_score_fixed_vectors():
    assert research.score([sig("NVDA", 312), sig("AAPL", -150)], BOUNDS) == {"NVDA": 3531, "AAPL": 3485}
    assert research.score([sig("NVDA"), sig("AAPL")], BOUNDS) == {"NVDA": 3500, "AAPL": 3500}  # missing signals add 0
    assert research.score([sig("NVDA", 99_999), sig("AAPL", -99_999)], BOUNDS) == {"NVDA": 4000, "AAPL": 3000}  # tilt cap, then bounds
    assert research.score([sig("NVDA", 0, nav=100)], {"NVDA": BOUNDS["NVDA"]}) == {"NVDA": 3450}
    assert research.trunc_div(-5, 10) == 0 and research.trunc_div(-15, 10) == -1  # toward zero, not floor


def make_report(**kw):
    return research.build_report(chain_id=31337, guard="0x" + "22" * 20, bounds=BOUNDS,
                                 signals=[sig("NVDA", 312), sig("AAPL", -150)], created_at="2026-11-23T00:00:00Z", **kw)


def test_report_is_reproducible_and_hash_is_of_the_bytes():
    a, b = make_report(), make_report()
    assert research.canonical(a) == research.canonical(b)
    body = research.canonical(a)
    assert research.report_hash(body) == "0x" + keccak(body).hex()
    shuffled = {k: a[k] for k in sorted(a, reverse=True)}  # key order must not matter
    assert research.canonical(shuffled) == body
    assert research.check_report(a) == []


def test_llm_proposal_is_held_to_band_and_bounds():
    r = make_report(llm_proposal={"NVDA": 3900, "AAPL": 1100})  # asks far outside baseline 3531 / 3485
    assert r["weightsBps"] == {"NVDA": 3900, "AAPL": 2485}  # AAPL clamped to baseline - 1000
    assert research.check_report(r) == []


def test_check_report_catches_tampering():
    r = make_report()
    r["baselineBps"]["NVDA"] = 3000
    assert any("recompute" in p for p in research.check_report(r))
    r = make_report()
    r["weightsBps"]["NVDA"] = 3900 + 700  # outside the band and the owner's bounds
    probs = research.check_report(r)
    assert any("band" in p or "baseline" in p for p in probs) and any("bounds" in p for p in probs)


# ------------------------------------------------------------------ research news (D43)
def test_edgar_keeps_8k_filings_with_their_official_link():
    recent = {"form": ["10-Q", "8-K", "8-K"], "items": ["", "2.02,9.01", "9.01"], "filingDate": ["2026-01-01", "2026-11-17", "2026-11-12"],
              "accessionNumber": ["0-0", "0001045810-26-000123", "x-y"], "primaryDocument": ["a", "nvda-8k.htm", "b"]}
    out = research.parse_edgar({"filings": {"recent": recent}}, 1045810)
    assert [n["title"] for n in out] == ["8-K: quarterly results", "8-K: filing"]
    assert out[0]["publishedAt"] == "2026-11-17T00:00:00Z"
    assert out[0]["url"] == "https://www.sec.gov/Archives/edgar/data/1045810/000104581026000123/nvda-8k.htm"


def test_headlines_only_from_trusted_outlets_with_https_links():
    def item(title, src, url, link="https://news.google.com/a"):
        return f"<item><title>{title} - {src}</title><link>{link}</link><pubDate>Mon, 07 Dec 2026 21:11:00 GMT</pubDate><source url='{url}'>{src}</source></item>"
    xml = ("<rss><channel>" + item("Chips up", "Reuters", "https://www.reuters.com") + item("NVDA 10-for-1 split!", "Hoax Blog", "https://hoax.example")
           + item("Bad link", "CNBC", "https://www.cnbc.com", link="javascript:alert(1)") + "</channel></rss>").encode()
    out = research.parse_headlines(xml)
    assert [(n["title"], n["source"], n["publishedAt"]) for n in out] == [("Chips up", "Reuters", "2026-12-07T21:11:00Z")]


def test_news_nudge_is_small_and_ignores_split_claims_not_on_chain():
    news = [{"title": t} for t in ("Chips up", "Orders up", "NVDA 10-for-1 split", "Fine", "Great", "Huge")]
    bps, text = research.news_nudge(news, ["up"] * 6, split_pending=False)
    assert bps == research.NEWS_CAP_BPS and news[2]["tag"] == "ignored" and "split claim not scheduled on chain" in text
    assert research.news_nudge([{"title": "NVDA 10-for-1 split"}], ["up"], split_pending=True)[0] == 100
    assert research.news_nudge([{"title": "a"}, {"title": "b"}], ["up", "down"], False) == (0, "2 headlines read: 1 positive, 1 negative. No change from the score.")
    r = make_report(llm_proposal={"NVDA": 3531 + bps, "AAPL": 3485 - bps})  # a news proposal passes the viewer's check
    assert research.check_report(r) == []


def test_tag_news_rejects_answers_that_do_not_fit():
    from agent import llm
    s = SimpleNamespace(llm_api_key="k", llm_model="m")
    assert llm.tag_news("NVIDIA", ["a", "b"], s, transport=lambda *a: {"tags": ["up", "down"]}) == ["up", "down"]
    assert llm.tag_news("NVIDIA", ["a", "b"], s, transport=lambda *a: {"tags": ["up"]}) is None  # wrong count
    assert llm.tag_news("NVIDIA", ["a"], s, transport=lambda *a: {"tags": ["buy now"]}) is None  # outside the enum
    assert llm.tag_news("NVIDIA", ["a"], SimpleNamespace(llm_api_key=None), transport=lambda *a: 1 / 0) is None  # no key, no call


# ------------------------------------------------------------------ builder code suffix (ERC-8021)
def test_builder_code_suffix_matches_the_doc_example():
    assert builder_suffix("bc_b7k3p9da").hex() == "62635f62376b33703964610b0080218021802180218021802180218021"


# ------------------------------------------------------------------ real tokenized stocks, read only (D45)
REAL = {"tokens": [
    {"contract_address": "0x" + "ab" * 20, "symbol": "NVDAc", "multiplier": 1.0, "nav_price": "130.1", "nav_price_updated_at": "t"},
    {"contract_address": "0x" + "cd" * 20, "symbol": "AAPLc", "multiplier": "1.0"},
    {"contract_address": "0x" + "ef" * 20, "symbol": "TSLAc"},  # not one of ours
    {"contract_address": "not-an-address", "symbol": "NVDAc"},
]}


def test_real_tokens_parse_keeps_only_our_stocks_with_a_valid_address():
    out = research.parse_tokens(REAL)
    assert sorted(out) == ["AAPL", "NVDA"] and out["NVDA"]["address"] == "0x" + "ab" * 20 and out["NVDA"]["multiplier"] == "1.0"
    bare = research.parse_tokens({"tokens": [{"contract_address": "0x" + "ab" * 20, "symbol": "NVDAc", "nav_price": 0}]})["NVDA"]
    assert bare["navPrice"] is None and bare["navUpdatedAt"] is None and bare["multiplier"] is None  # omitted or zero
    assert research.parse_tokens({}) == {}


def test_real_tokens_failure_is_cached_and_never_raises(monkeypatch):
    calls = []
    monkeypatch.setattr(research, "_real", {"at": 0.0, "data": {}})
    monkeypatch.setattr(research.urlrequest, "urlopen", lambda *a, **k: calls.append(1) or (_ for _ in ()).throw(OSError("blocked")))
    assert research.real_tokens() == {} and research.real_tokens() == {} and len(calls) == 1  # one 5 s wait, then the cache


def test_split_fact_check_shows_the_real_token_beside_the_verdict(monkeypatch):
    from agent.service import with_real_token
    monkeypatch.setattr(research, "real_tokens", lambda: research.parse_tokens(REAL))
    fc = with_real_token({"claim": "10-for-1 split", "verdict": "unverified", "evidence": None}, "NVDA")
    assert fc["realToken"]["status"] == "ok" and fc["verdict"] == "unverified"  # shown, never decides
    assert "realToken" not in with_real_token({"claim": None, "verdict": "not_applicable", "evidence": None}, "NVDA")
    monkeypatch.setattr(research, "real_tokens", lambda: {})
    assert with_real_token({"claim": "x", "verdict": "unverified", "evidence": None}, "AAPL")["realToken"] == {"status": "unavailable"}
