"""Executor (SRD FR-A4, NFR-7, NFR-12): preflight every trade with eth_call, decode a revert, and send only when
allowed. Proof mode sends a reverting trade on purpose (explicit gas, skipping estimate_gas) so a visitor can open the
revert on Basescan. The model never reaches this far with any say over safety: the guard decides.
"""

import threading
import time
from dataclasses import dataclass

from eth_utils import to_bytes
from web3.exceptions import ContractCustomError, ContractLogicError, TimeExhausted

from .chain import Chain, ChainGuardError, assert_testnet
from .config import PROOF_ERRORS, PROOF_GAS_LIMIT, Settings
from .decoder import DecodedError, decode_revert
from .store import Store

EXPLORER = {84532: "https://sepolia.basescan.org"}  # no explorer on base-anvil


@dataclass
class Trade:
    side: str  # "buy" | "sell"
    token: str
    amount: int  # buy: USDC (6 dec); sell: raw B20 units
    permission: tuple  # SpendPermission struct, in ABI order


def revert_data(e: Exception) -> str | None:
    """The raw revert bytes out of whatever web3 raised for a failed eth_call."""
    data = getattr(e, "data", None)
    if isinstance(data, dict):
        data = data.get("data")
    if data is None:
        rpc = getattr(e, "rpc_response", None)
        data = (rpc or {}).get("error", {}).get("data") if isinstance(rpc, dict) else None
    return data if isinstance(data, str) and data.startswith("0x") else None


def builder_suffix(code: str) -> bytes:
    """ERC-8021 suffix (API-CONTRACT 6.4): ASCII(code) | length | schema 0x00 | marker."""
    raw = code.encode()
    return raw + bytes([len(raw), 0]) + bytes.fromhex("80218021802180218021802180218021")


class Executor:
    def __init__(self, chain: Chain, store: Store, s: Settings):
        self.chain, self.store, self.s = chain, store, s
        self.lock = threading.RLock()  # one chain writer at a time: nonces, and scenario setup around a send
        self.proof_mode = s.proof_mode

    def fn(self, t: Trade):
        g = self.chain.guard.functions
        return g.buy(t.permission, t.token, t.amount) if t.side == "buy" else g.sell(t.permission, t.token, t.amount)

    def preflight(self, t: Trade) -> tuple[bool, DecodedError | None]:
        """eth_call the exact trade as the agent. (True, None) if it would pass, else the decoded revert."""
        try:
            self.fn(t).call({"from": self.chain.agent_address})
            return True, None
        except Exception as e:  # noqa: BLE001 - a failed eth_call is a verdict, a transport error is re-raised below
            data = revert_data(e)
            if data is None and not isinstance(e, (ContractCustomError, ContractLogicError)):
                raise  # a transport problem is not a guard verdict
            return False, decode_revert(data)

    def run(self, att: dict, t: Trade) -> dict:
        """Fill `att` (preflight, priceCheck, mode, tx, status) for one trade and persist it. Holds the chain lock from
        the preflight to the receipt: a preset moves a lever (a 4% premium) under the same lock, so a chat trade can
        never preflight inside that window and then send after the lever is undone."""
        with self.lock:
            return self._run(att, t)

    def _run(self, att: dict, t: Trade) -> dict:
        stock = self.chain.stock_by_token(t.token)
        ok, err = self.preflight(t)
        att["preflight"] = {"ok": ok}
        if err:
            att["preflight"]["error"] = {"name": err.name, "selector": err.selector, "args": err.args, "reason": err.reason}
        if stock and self.chain.owner:
            paid = int(err.args["paidPrice"]) if err and err.name == "AboveFairValue" else \
                int(err.args["receivedPrice"]) if err and err.name == "BelowFairValue" else self._paid_price(t, stock)
            try:
                att["priceCheck"] = self.chain.price_check(stock, self.chain.owner, paid)
            except Exception:  # noqa: BLE001 - a feed we cannot read just leaves the receipt without numbers
                att["priceCheck"] = None
        else:
            att["priceCheck"] = None
        att["tx"] = None
        send, att["mode"] = self._decide(ok, err)
        att["status"] = "proposed" if ok else "preflight_failed"
        self.store.save_attempt(att)
        if send:
            self._send(att, t, proven_revert=not ok)
            pc = att["priceCheck"]
            if pc and att["tx"] and att["tx"]["blockNumber"]:  # the feed numbers at the trade block (D18)
                att["priceCheck"] = {**self.chain.price_check(stock, self.chain.owner, int(pc["paidPrice"]) if pc["paidPrice"] else None),
                                     "atBlock": att["tx"]["blockNumber"]}
        self.store.save_attempt(att)
        return att

    def _paid_price(self, t: Trade, stock) -> int | None:
        if t.side == "buy":
            return self.chain.quote_price(stock, t.amount)
        try:
            out = self.chain.swap.functions.quote(t.token, self.chain.usdc.address, t.amount).call()
            ui = self.chain.b20(t.token).functions.toUIAmount(t.amount).call()
            return out * 10**12 * 10**stock.decimals // ui if ui else None
        except Exception:  # noqa: BLE001
            return None

    def _decide(self, ok: bool, err: DecodedError | None) -> tuple[bool, str]:
        """(send?, mode). Live = a trade that passes; proof = a refused price trade proven on chain; simulated =
        we would have sent but cannot (no agent key, proof mode off aside, or today's gas budget is spent)."""
        wants = ok or (self.proof_mode and err is not None and err.name in PROOF_ERRORS)
        if not wants:
            return False, "live"
        if self.chain.agent is None or self.store.gas_used_today() + PROOF_GAS_LIMIT > self.s.gas_budget_daily:
            return False, "simulated"
        return True, "live" if ok else "proof"

    def _send(self, att: dict, t: Trade, proven_revert: bool) -> None:
        with self.lock:
            assert_testnet(self.chain.w3, self.s.chain_id_expected)  # re-checked on every send, not just at startup
            if not self.store.reserve_gas(PROOF_GAS_LIMIT, self.s.gas_budget_daily):
                att["mode"] = "simulated"
                return
            w3, acct = self.chain.w3, self.chain.agent
            for attempt_no in (1, 2):  # one retry (SRD NFR-7); the idempotency key already stops a double attempt
                try:
                    # explicit gas skips estimate_gas, which would refuse a reverting call (spike S4)
                    tx = self.fn(t).build_transaction({
                        "from": acct.address, "gas": PROOF_GAS_LIMIT, "chainId": self.chain.chain_id,
                        "nonce": w3.eth.get_transaction_count(acct.address, "pending")})
                    self._attribute(tx)
                    h = w3.eth.send_raw_transaction(acct.sign_transaction(tx).raw_transaction)
                    att["tx"] = self._tx(h.hex(), "pending")
                    att["status"] = "sent"
                    self.store.save_attempt(att)
                    r = w3.eth.wait_for_transaction_receipt(h, timeout=60)
                    att["tx"] = self._tx(h.hex(), "success" if r.status == 1 else "reverted", r.gasUsed, r.blockNumber)
                    att["status"] = "confirmed" if r.status == 1 else "reverted"
                    self.store.settle_gas(PROOF_GAS_LIMIT, r.gasUsed)
                    return
                except TimeExhausted:
                    # still pending: it may yet mine, so the reservation stays (conservative) and it is never resent
                    att["tx"]["status"] = "pending"
                    return
                except ChainGuardError:
                    raise
                except Exception:  # noqa: BLE001
                    if att.get("tx"):  # a hash exists: it may be mined, so keep the reservation and do not retry
                        att["status"] = "sent"
                        raise
                    if attempt_no == 2:  # nothing was sent: give the whole reservation back
                        self.store.settle_gas(PROOF_GAS_LIMIT, 0)
                        raise
                    time.sleep(1)

    def _attribute(self, tx: dict) -> None:
        """Append the ERC-8021 Builder Code suffix (API-CONTRACT 6.4) to an agent transaction's calldata."""
        if self.s.builder_code:
            tx["data"] = "0x" + (to_bytes(hexstr=tx["data"]) + builder_suffix(self.s.builder_code)).hex()

    def send_fn(self, fn) -> str:
        """Send one agent-signed call that is not a trade (setTargets) and wait. Same chain-id guard as a trade."""
        with self.lock:
            assert_testnet(self.chain.w3, self.s.chain_id_expected)
            w3, acct = self.chain.w3, self.chain.agent
            if acct is None:
                raise RuntimeError("AGENT_PRIVATE_KEY is not set")
            tx = fn.build_transaction({"from": acct.address, "gas": PROOF_GAS_LIMIT, "chainId": self.chain.chain_id,
                                       "nonce": w3.eth.get_transaction_count(acct.address, "pending")})
            self._attribute(tx)
            h = w3.eth.send_raw_transaction(acct.sign_transaction(tx).raw_transaction)
            if w3.eth.wait_for_transaction_receipt(h, timeout=60).status != 1:
                raise RuntimeError(f"transaction reverted: {h.hex()}")
            return h.hex()

    def _tx(self, h: str, status: str, gas: int | None = None, block: int | None = None) -> dict:
        h = h if h.startswith("0x") else "0x" + h
        base = EXPLORER.get(self.chain.chain_id)
        return {"hash": h, "status": status, "gasUsed": gas, "blockNumber": block,
                "explorerUrl": f"{base}/tx/{h}" if base else None}
