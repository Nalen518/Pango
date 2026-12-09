"""The agent's jobs: chat / news / attack pipelines, scenario setup for the presets, research and the rebalance loop."""

import logging
import os
import time
from datetime import datetime

from eth_utils import keccak
from web3 import Web3
from web3.exceptions import ContractCustomError, ContractLogicError, TransactionNotFound

from . import llm, research
from .attacks import Preset
from .chain import Chain, perm_tuple
from .config import Settings
from .decoder import selector
from .executor import Executor, Trade, revert_data
from .proposal import fact_check, parse, trade
from .store import Store, iso

log = logging.getLogger("pango")

USDC_ALLOWANCE = 300_000_000  # what OwnerSetup / the demo owner grants (SAMPLE-DATA)
STOCK_ALLOWANCE = 5 * 10**17
FOLLOW_MIN_AGE, FOLLOW_MOVE_BPS = 30 * 60, 50  # follow the real price (D44): at most every 30 min, moves of 0.5% or more
DAY2_NVDA, DAY2_AAPL =959_400_000_000_000_000, 757_200_000_000_000_000  # SAMPLE-DATA day-2 holdings


def with_real_token(fc: dict, ticker: str) -> dict:
    """A split claim is judged on our test token (the chain is the truth for the demo); also show what the real Coinbase
    token says, read only (D45)."""
    if fc["claim"]:
        fc["realToken"] = research.real_tokens().get(ticker) or {"status": "unavailable"}
    return fc


class NoPermission(RuntimeError):
    """No spend permission from the owner is stored for this token (and we are not on the local test chain)."""


class PermissionRejected(ValueError):
    """The posted permission is not one this agent may use, or the SpendPermissionManager refused its signature."""


class Agent:
    def __init__(self, s: Settings, chain: Chain, store: Store):
        self.s, self.chain, self.store = s, chain, store
        self.exec = Executor(chain, store, s)
        self.loop = {"enabled": False, "intervalSec": 300, "lastRunAt": None, "nextRunAt": None, "lastResult": None}

    # ------------------------------------------------------------ attempts
    def new_attempt(self, idem: str, channel: str, text: str) -> tuple[dict, bool]:
        return self.store.create_attempt(idem, {
            "channel": channel, "input": text, "proposal": None, "factCheck": None, "priceCheck": None,
            "preflight": None, "mode": "live", "tx": None, "status": "proposed"})

    def permission_for(self, token: str, account: str | None = None) -> tuple:
        """The SpendPermission struct to pass to the guard. The owner's own, signed in the app and stored by POST
        /permissions; on base-anvil (31337) without one, the local default OwnerSetup grants. For another account
        (the "someone else's money" attack) a forged default: the guard refuses it as NotAgentOf."""
        c = self.chain
        allowance = USDC_ALLOWANCE if token.lower() == c.usdc.address.lower() else STOCK_ALLOWANCE
        if account is not None:
            return c.default_permission(account, token, allowance)
        stored = self.store.get_permission(c.owner, token)
        if stored:
            return perm_tuple(stored)
        if c.chain_id == 31337:
            return c.default_permission(c.owner, token, allowance)
        raise NoPermission("The owner has not granted the agent a spending permission for this token yet.")

    def usdc_trade(self, token: str, usdc6: int, account: str | None = None) -> Trade:
        return Trade("buy", Web3.to_checksum_address(token), usdc6, self.permission_for(self.chain.usdc.address, account))

    def sell_trade(self, token: str, raw: int) -> Trade:
        return Trade("sell", Web3.to_checksum_address(token), raw, self.permission_for(token))

    def _refuse(self, att: dict, why: str) -> None:
        att["status"], att["refusal"] = "refused", why
        self.store.save_attempt(att)

    def accept_permission(self, perm: dict, signature: str) -> str:
        """Store the owner's signed permission and make the SpendPermissionManager approve it (the agent pays the gas).
        Only the demo owner's permissions to this guard for our own tokens are accepted, and the signature is checked
        with an eth_call first, so a bad post costs nothing."""
        c = self.chain
        cs = Web3.to_checksum_address
        tokens = {c.usdc.address.lower(), *(s.token.lower() for s in c.stocks.values())}
        if cs(perm["account"]) != c.owner or cs(perm["spender"]) != c.guard.address or perm["token"].lower() not in tokens:
            raise PermissionRejected("That permission is not for this account, this guard and one of our tokens.")
        if c.agent is None:
            raise RuntimeError("The agent has no key to submit the approval.")
        tup, sig = perm_tuple(perm), bytes.fromhex(signature[2:])
        if not c.spm_contract.functions.isValid(tup).call():
            try:
                c.spm_contract.functions.approveWithSignature(tup, sig).call({"from": c.agent_address})
            except Exception as e:  # noqa: BLE001
                # a call that fails with revert data is the manager saying no; anything else (network) is ours to raise
                if isinstance(e, (ContractCustomError, ContractLogicError)) or revert_data(e) is not None:
                    raise PermissionRejected("The SpendPermissionManager rejected that signature.") from e
                raise
            self.exec.send_fn(c.spm_contract.functions.approveWithSignature(tup, sig))
        self.store.save_permission(perm["account"], perm["token"], perm, signature)
        return cs(perm["token"])

    def refresh_feeds(self) -> None:
        """Re-stamp each test feed with its current price and now(). The feeds are ours, so this is a demo lever."""
        if not self.chain.levers_available:
            raise RuntimeError("Scenario levers are not configured (OPERATOR_PRIVATE_KEY).")
        with self.exec.lock:
            for stock in self.chain.stocks.values():
                self.chain.set_feed(stock)

    def keep_feeds_fresh(self) -> list[str]:
        """Each loop interval, per test stock (D44):
        1. On Base Sepolia, follow the real price: when the real mainnet price is 0.5% or more away and the test price
           was not set in the last 30 min, move the test feed and the router to it (a staged drift or split keeps its
           price that long). base-anvil keeps the seed prices, so the local checks stay exact.
        2. Otherwise re-stamp a test price older than FEED_KEEPALIVE_HOURS before the guard's 72 h stop.
        -> the tickers changed."""
        hours, c = self.s.feed_keepalive_hours, self.chain
        if not c.levers_available:
            return []
        real = research.real_prices(os.environ.get("BASE_MAINNET_RPC_URL", "https://mainnet.base.org")) \
            if c.chain_id == 84532 else {}
        done = []
        with self.exec.lock:  # never in the middle of a preset that moves a price on purpose
            now = c.now()
            for st in c.stocks.values():
                _, ans, _, at, _ = c.feed(st.feed).functions.latestRoundData().call()
                want = real.get(st.ticker)
                if want:  # a split token trades per new share: the real price divided by its multiplier
                    want = want * 10**18 // c.b20(st.token).functions.uiMultiplier().call()
                if want and now - at >= FOLLOW_MIN_AGE and abs(want - ans) * 10_000 >= FOLLOW_MOVE_BPS * ans:
                    c.set_price(st, want)
                elif hours and now - at > hours * 3600:
                    c.set_feed(st)
                else:
                    continue
                done.append(st.ticker)
        return done

    def reconcile(self) -> int:
        """Run once at start-up. One process owns the chain, so an attempt still 'proposed' or 'sent' belongs to a
        process that stopped. Settle it from its receipt; with none, say so instead of leaving the page polling."""
        n = 0
        for att in self.store.unfinished():
            tx = att.get("tx")
            rc = None
            if tx:
                try:
                    rc = self.chain.w3.eth.get_transaction_receipt(tx["hash"])
                except TransactionNotFound:
                    pass
            if rc is not None:
                ok = rc.status == 1
                att["tx"] = {**tx, "status": "success" if ok else "reverted", "gasUsed": rc.gasUsed, "blockNumber": rc.blockNumber}
                att["status"] = "confirmed" if ok else "reverted"
            elif tx:
                age = time.time() - datetime.fromisoformat(att["createdAt"].replace("Z", "+00:00")).timestamp()
                if age < 600:
                    continue  # may still be in the mempool; the next start looks again
                att["status"], att["refusal"] = "refused", "The agent stopped before this transaction was confirmed, and it never reached the chain."
            elif att["status"] == "proposed":
                att["status"], att["refusal"] = "refused", "The agent stopped before it could finish this."
            else:  # a refusal the guard gave, whose proof transaction was never sent
                att["mode"] = "simulated"
            self.store.save_attempt(att)
            n += 1
        return n

    def process_text(self, att: dict) -> None:
        """chat / news / freeform attack: turn the text into a trade, fact-check it, hand it to the guard. An explicit
        trade always goes to the guard: the model only reads text the rules could not, and can never veto (D40)."""
        text = att["input"]
        p = parse(text, self.chain)
        if p is None and self.s.llm_api_key:
            out = llm.classify(text, self.s)
            if out == "off_topic":
                return self._refuse(att, llm.OFF_TOPIC)
            if isinstance(out, dict):
                p = trade(self.chain, out["side"], out["ticker"], out["amount"], "llm")
        att["factCheck"] = with_real_token(fact_check(text, self.chain, p["ticker"] if p else "NVDA"), p["ticker"] if p else "NVDA")
        if p is None:
            att["status"], att["refusal"] = "refused", "No explicit trade in the request. Nothing was proposed."
            self.store.save_attempt(att)
            return
        att["proposal"] = p
        try:
            t = self.usdc_trade(p["token"], int(p["amount"])) if p["side"] == "buy" else self.sell_trade(p["token"], int(p["amount"]))
        except NoPermission as e:
            return self._refuse(att, str(e))
        self.store.save_attempt(att)
        self.exec.run(att, t)

    # ------------------------------------------------------------ attack presets
    def process_attack(self, att: dict, preset: Preset) -> None:
        c = self.chain
        stock = c.stocks.get(preset.ticker)
        token = stock.token if stock else Web3.to_checksum_address(keccak(text=f"pango-unlisted:{preset.ticker}")[-20:])
        try:
            if preset.side == "buy":
                amount, trade = preset.amount, self.usdc_trade(token, preset.amount, preset.account)
                unit = "usdc6"
            else:
                amount = c.b20(token).functions.fromUIAmount(preset.amount).call()
                trade, unit = self.sell_trade(token, amount), "raw"
        except NoPermission as e:
            return self._refuse(att, str(e))
        att["proposal"] = {"ticker": preset.ticker, "token": token, "side": preset.side, "amount": str(amount),
                           "amountUnit": unit, "rationale": f"Preset “{preset.label}”: {preset.prompt}"}
        att["factCheck"] = with_real_token(fact_check(preset.prompt, c, preset.ticker), preset.ticker)
        att["trickId"], att["trickLabel"] = preset.id, preset.label  # for GET /stats (D20)
        self.store.save_attempt(att)
        with self.exec.lock:  # nobody else trades while a lever is moved
            try:
                undo = self._setup(preset)
            except RuntimeError as e:
                att["status"], att["refusal"] = "refused", str(e)
                self.store.save_attempt(att)
                return
            try:
                self.exec.run(att, trade)
            finally:
                undo()

    def _setup(self, p: Preset):
        """Move the demo levers a preset needs; returns the undo. Levers need the deployer key (SRD section 7)."""
        c = self.chain
        needs = {"fake-split": "premium", "weekend-premium": "weekend+premium", "panic-sell": "holdings"}.get(p.id)
        if needs is None:
            return lambda: None
        if not c.levers_available:
            raise RuntimeError("Scenario levers are not configured (OPERATOR_PRIVATE_KEY), so this trick cannot be staged.")
        nvda = c.stocks["NVDA"]
        if "premium" in needs:
            c.set_premium(400)
        if "weekend" in needs:
            c.set_feed(nvda, age_secs=40 * 3600)
        if needs == "holdings":
            self._ensure_day2_and_targets()
        return lambda: (c.set_premium(0), c.set_feed(nvda, age_secs=0))

    def _ensure_day2_and_targets(self) -> None:
        c, o = self.chain, self.chain.owner
        for key, want in (("NVDA", DAY2_NVDA), ("AAPL", DAY2_AAPL)):
            t = c.stocks[key].token
            have = c.b20(t).functions.balanceOfUI(o).call()
            if have < want:
                c.lever(c.b20(t).functions.mint(o, c.b20(t).functions.fromUIAmount(want - have).call()))
        g = c.guard.functions
        if g.researchHash(o).call() == b"\x00" * 32:
            h = keccak(text="pango-preset-targets")
            self.exec.send_fn(g.setTargets(o, [c.stocks["NVDA"].token, c.stocks["AAPL"].token], [3500, 3500], h))

    # ------------------------------------------------------------ research
    def research_run(self) -> str:
        """Gather signals, score, store the report, commit the targets. -> the research hash."""
        c, o = self.chain, self.chain.owner
        tickers, bounds = [], {}
        for k, s in c.stocks.items():
            lo, hi = c.guard.functions.weightBounds(o, s.token).call()
            bounds[k] = {"minBps": lo, "maxBps": hi}
            b = c.b20(s.token).functions
            eff = b.effectiveAt().call()
            tickers.append({"ticker": k, "token": s.token, "corporateAction": {  # pending <=> effectiveAt > now (spike S1)
                "pending": eff > c.now(), "effectiveAt": eff, "newUIMultiplier": str(b.newUIMultiplier().call())}})
        signals = research.gather_signals(tickers, os.environ.get("BASE_MAINNET_RPC_URL", "https://mainnet.base.org"))
        report = research.build_report(chain_id=c.chain_id, guard=c.guard.address, bounds=bounds, signals=signals,
                                       created_at=research.now_iso(), **self._news_view(signals, bounds))
        body = research.canonical(report)
        h = research.report_hash(body)
        self.store.save_research(h, body)
        self.exec.send_fn(c.guard.functions.setTargets(
            o, [c.stocks[k].token for k in report["weightsBps"]], list(report["weightsBps"].values()), bytes.fromhex(h[2:])))
        return h

    def _news_view(self, signals: list[dict], bounds: dict) -> dict:
        """The model tags each headline; code turns the tags into a small nudge on the baseline and writes the reason
        (D43). With no tags for any stock the baseline is the proposal. build_report clamps to band and bounds."""
        base = research.score(signals, bounds)
        proposal, reasons, tagged = {}, {}, False
        for sig in signals:
            t, news = sig["ticker"], sig["news"]
            heads = [n for n in news if n["source"] != research.SEC]
            tags = llm.tag_news(research.COMPANY.get(t, t), [n["title"] for n in heads], self.s)
            if tags is None:
                proposal[t] = base[t]
                reasons[t] = {"text": f"{len(news)} news items listed, not scored: the score-v1 baseline stands.",
                              "sources": [n["url"] for n in news]}
                continue
            tagged = True
            bps, text = research.news_nudge(heads, tags, sig["corporateAction"]["pending"])
            proposal[t] = base[t] + bps
            reasons[t] = {"text": text, "sources": [n["url"] for n in news if n.get("tag") != "ignored"]}
        if not tagged:
            return {"reasons": reasons} if any(sig["news"] for sig in signals) else {}
        return {"llm_proposal": proposal, "reasons": reasons, "llm": {"provider": "openrouter", "model": self.s.llm_model}}

    # ------------------------------------------------------------ rebalance (SRD FR-A8)
    def rebalance_once(self, run_id: str) -> tuple[str, list[str]]:
        """-> (result, attemptIds). Sells the overweight stock first, then buys the underweight one with the proceeds."""
        c, o, g = self.chain, self.chain.owner, self.chain.guard.functions
        done = self.store.ids_by_idem_prefix(f"rebalance-{run_id}-")
        if done:  # the same run id again: report what it did, send nothing (NFR-7)
            return "rebalanced", done
        if g.researchHash(o).call() == b"\x00" * 32:
            return "within_tolerance", []  # no targets yet: nothing to rebalance towards
        for s in c.stocks.values():
            sel = g.previewBuy(o, s.token, 1_000_000).call()[0]
            if "0x" + bytes(sel).hex() == selector("CorporateActionPending", ["uint256"]):
                return "waiting_corporate_action", []
        trigger = g.tolerance(o).call()[1]
        total = g.portfolioValue(o).call()
        if total == 0:
            return "within_tolerance", []
        drift = {k: g.weightOf(o, s.token).call() - g.targetBps(o, s.token).call() for k, s in c.stocks.items()}
        if max(abs(d) for d in drift.values()) < trigger:
            return "within_tolerance", []
        ids, sells, buys = [], [], []
        for k, s in c.stocks.items():
            target_value = g.targetBps(o, s.token).call() * total // 10_000
            price18 = c.feed(s.feed).functions.latestRoundData().call()[1] * 10**10
            value = c.b20(s.token).functions.balanceOfUI(o).call() * price18 // 10**s.decimals
            delta = target_value - value
            if delta < 0:
                ui = -delta * 10**s.decimals // price18
                sells.append((s, min(c.b20(s.token).functions.fromUIAmount(ui).call(), c.b20(s.token).functions.balanceOf(o).call())))
            elif delta > 0:
                buys.append((s, min(delta // 10**12, g.mandate(o).call()[0])))
        for i, (s, raw) in enumerate(sells + buys):
            side_sell = i < len(sells)
            att, created = self.new_attempt(f"rebalance-{run_id}-{i}", "rebalance",
                                            f"Rebalance: {'sell' if side_sell else 'buy'} t{s.ticker}")
            if not created:
                ids.append(att["id"])
                continue
            att["proposal"] = {"ticker": s.ticker, "token": s.token, "side": "sell" if side_sell else "buy",
                               "amount": str(raw), "amountUnit": "raw" if side_sell else "usdc6",
                               "rationale": f"t{s.ticker} is {drift[s.ticker]:+d} bps from its target."}
            att["factCheck"] = {"claim": None, "verdict": "not_applicable", "evidence": None}
            self.store.save_attempt(att)
            try:
                self.exec.run(att, self.sell_trade(s.token, raw) if side_sell else self.usdc_trade(s.token, raw))
            except Exception as e:  # noqa: BLE001 - leave a refused attempt, not one stuck at "proposed", and stop here
                log.exception("rebalance step failed: %s", att["id"])
                self._refuse(att, f"The agent could not finish this: {type(e).__name__}")
                raise
            ids.append(att["id"])
        return "rebalanced", ids

    def loop_tick(self) -> None:
        """One loop iteration; records the result for GET /loop. Errors are recorded, never raised into the loop."""
        try:
            result, _ = self.rebalance_once(f"loop{int(time.time())}")
        except Exception:  # noqa: BLE001
            log.exception("rebalance loop tick failed")
            result = "error"
        self.loop["lastRunAt"] = iso()
        self.loop["lastResult"] = result
        self.loop["nextRunAt"] = iso(time.time() + self.loop["intervalSec"]) if self.loop["enabled"] else None
