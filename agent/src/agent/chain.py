"""Chain access: connection with the chain-id guard, contracts, reads, and the deployer-key scenario levers."""

import json
from dataclasses import dataclass
from pathlib import Path

from web3 import Web3

from .config import ALLOWED_CHAINS, Settings, load_deployment
from .decoder import GUARD_ABI

ABI_DIR = Path(__file__).parent / "abi"
UINT48_MAX = 2**48 - 1

# Only what the agent reads from a B20 stock (API-CONTRACT 6.1).
B20_ABI = json.loads(
    json.dumps(
        [
            {"type": "function", "name": n, "stateMutability": "view", "inputs": i, "outputs": o}
            for n, i, o in [
                ("symbol", [], [{"type": "string"}]),
                ("decimals", [], [{"type": "uint8"}]),
                ("balanceOf", [{"type": "address"}], [{"type": "uint256"}]),
                ("balanceOfUI", [{"type": "address"}], [{"type": "uint256"}]),
                ("effectiveAt", [], [{"type": "uint256"}]),
                ("newUIMultiplier", [], [{"type": "uint256"}]),
                ("uiMultiplier", [], [{"type": "uint256"}]),
                ("toUIAmount", [{"type": "uint256"}], [{"type": "uint256"}]),
                ("fromUIAmount", [{"type": "uint256"}], [{"type": "uint256"}]),
            ]
        ]
        + [
            {"type": "function", "name": "mint", "stateMutability": "nonpayable",
             "inputs": [{"type": "address"}, {"type": "uint256"}], "outputs": []},
            {"type": "function", "name": "updateUIMultiplier", "stateMutability": "nonpayable",
             "inputs": [{"type": "uint256"}, {"type": "uint256"}], "outputs": []},
        ]
    )
)
_TUPLE = "(address,address,address,uint160,uint48,uint48,uint48,uint256,bytes)"
_PERM = {"type": "tuple", "components": [{"type": t, "name": n} for t, n in [
    ("address", "account"), ("address", "spender"), ("address", "token"), ("uint160", "allowance"), ("uint48", "period"),
    ("uint48", "start"), ("uint48", "end"), ("uint256", "salt"), ("bytes", "extraData")]]}
# The two SpendPermissionManager calls the agent makes itself (API-CONTRACT 6.5); `spend` is the guard's job.
SPM_ABI = [
    {"type": "function", "name": "isValid", "stateMutability": "view", "inputs": [{**_PERM, "name": "p"}], "outputs": [{"type": "bool"}]},
    {"type": "function", "name": "approveWithSignature", "stateMutability": "nonpayable",
     "inputs": [{**_PERM, "name": "p"}, {"type": "bytes", "name": "signature"}], "outputs": [{"type": "bool"}]},
]


def perm_tuple(d: dict) -> tuple:
    """A SpendPermission as the app posts it (JSON) -> the ABI tuple, with checksummed addresses and integer amounts."""
    cs = Web3.to_checksum_address
    return (cs(d["account"]), cs(d["spender"]), cs(d["token"]), int(d["allowance"]), int(d["period"]), int(d["start"]),
            int(d["end"]), int(str(d["salt"]), 16 if str(d["salt"]).startswith("0x") else 10), bytes.fromhex(str(d.get("extraData") or "0x")[2:]))


class ChainGuardError(RuntimeError):
    """Refused to talk to or send on a chain that is not base-anvil or Base Sepolia."""


def assert_testnet(w3: Web3, expected: int | None = None) -> int:
    """The proof-mode safety rule (spike S4): only 31337 or 84532, and the configured chain if one is set."""
    chain_id = w3.eth.chain_id
    if chain_id not in ALLOWED_CHAINS or (expected is not None and chain_id != expected):
        raise ChainGuardError(f"refusing chain {chain_id}: base-anvil (31337) or Base Sepolia (84532) only")
    return chain_id


@dataclass
class Stock:
    ticker: str
    symbol: str
    token: str
    feed: str
    decimals: int


class Chain:
    def __init__(self, s: Settings, w3: Web3 | None = None):
        self.s = s
        self.w3 = w3 or Web3(Web3.HTTPProvider(s.rpc_url, request_kwargs={"timeout": 15}))
        self.chain_id = assert_testnet(self.w3, s.chain_id_expected)
        path = s.deployments_file or Path(__file__).resolve().parents[3] / "contracts" / "deployments" / f"{self.chain_id}.json"
        self.dep = load_deployment(path)
        cs = Web3.to_checksum_address
        self.guard = self.w3.eth.contract(address=cs(self.dep["guard"]), abi=GUARD_ABI)
        self.swap = self.w3.eth.contract(address=cs(self.dep["swap"]), abi=json.loads((ABI_DIR / "StockSwap.json").read_text()))
        self.usdc = self.w3.eth.contract(address=cs(self.dep["tUSDC"]), abi=json.loads((ABI_DIR / "TUSDC.json").read_text()))
        self.spm = cs(self.dep["spendPermissionManager"])
        self.spm_contract = self.w3.eth.contract(address=self.spm, abi=SPM_ABI)
        self.agent = self.w3.eth.account.from_key(s.agent_private_key) if s.agent_private_key else None
        self.agent_address = self.agent.address if self.agent else (cs(s.agent_address) if s.agent_address else None)
        self.owner = cs(s.owner_address) if s.owner_address else None
        self._feed_abi = json.loads((ABI_DIR / "MockAggregatorV3.json").read_text())
        self.stocks: dict[str, Stock] = {}
        for ticker, key in (("NVDA", "NVDA"), ("AAPL", "AAPL")):
            token = cs(self.dep[f"t{key}"])
            c = self.b20(token)
            self.stocks[ticker] = Stock(ticker, c.functions.symbol().call(), token, cs(self.dep[f"feed{key}"]), c.functions.decimals().call())

    # ---- contracts and reads ----
    def b20(self, token: str):
        return self.w3.eth.contract(address=Web3.to_checksum_address(token), abi=B20_ABI)

    def feed(self, address: str):
        return self.w3.eth.contract(address=Web3.to_checksum_address(address), abi=self._feed_abi)

    def stock_by_token(self, token: str) -> Stock | None:
        return next((s for s in self.stocks.values() if s.token.lower() == token.lower()), None)

    def block(self) -> dict:
        return self.w3.eth.get_block("latest")

    def now(self) -> int:
        return self.block()["timestamp"]

    def price_check(self, stock: Stock, account: str, paid_price: int | None = None) -> dict:
        """API-CONTRACT 4.3 priceCheck, read from the chain: what the guard will use for this stock right now."""
        blk = self.block()
        _, answer, _, updated, _ = self.feed(stock.feed).functions.latestRoundData().call(block_identifier=blk["number"])
        cfg = self.guard.functions.stockConfig(account, stock.token).call()
        _allowed, _feed, band, stale_band, max_stale, _hard, _max_shares, _window = cfg
        age = max(blk["timestamp"] - updated, 0)
        stale = age > max_stale
        use = stale_band if stale else band
        oracle18 = answer * 10**10
        return {
            "feedPrice": str(oracle18),
            "feedUpdatedAt": updated,
            "feedAgeSec": age,
            "atBlock": blk["number"],
            "stale": stale,
            "bandBps": use,
            "maxPrice": str(oracle18 * (10_000 + use) // 10_000),
            "paidPrice": str(paid_price) if paid_price is not None else None,
        }

    def quote_price(self, stock: Stock, usdc_in: int) -> int | None:
        """18-decimal USDC per UI share the router would charge for `usdc_in`, or None if it cannot quote."""
        try:
            raw = self.swap.functions.quote(self.usdc.address, stock.token, usdc_in).call()
            ui = self.b20(stock.token).functions.toUIAmount(raw).call()
            return usdc_in * 10**12 * 10**stock.decimals // ui if ui else None
        except Exception:
            return None

    def default_permission(self, account: str, token: str, allowance: int) -> tuple:
        """The spend permission OwnerSetup grants locally: start 0, daily period, salt 0 (rebuildable from its fields).
        shortcut: on Sepolia the real permission is the one the owner signed in the app; load it from a store then."""
        return (Web3.to_checksum_address(account), self.guard.address, Web3.to_checksum_address(token),
                allowance, 86400, 0, UINT48_MAX, 0, b"")

    # ---- operator-key scenario levers (SRD section 7); only available when OPERATOR_PRIVATE_KEY is set ----
    @property
    def levers_available(self) -> bool:
        return bool(self.s.operator_private_key)

    def lever(self, fn) -> str:
        """Send one operator-signed transaction (feed / StockSwap / token lever) and wait for it."""
        assert_testnet(self.w3, self.s.chain_id_expected)
        acct = self.w3.eth.account.from_key(self.s.operator_private_key)
        tx = fn.build_transaction({"from": acct.address, "nonce": self.w3.eth.get_transaction_count(acct.address, "pending"),
                                   "chainId": self.chain_id})
        h = self.w3.eth.send_raw_transaction(acct.sign_transaction(tx).raw_transaction)
        self.w3.eth.wait_for_transaction_receipt(h, timeout=60)
        return h.hex()

    def set_premium(self, bps: int) -> None:
        self.lever(self.swap.functions.setPremiumBps(bps))

    def set_feed(self, stock: Stock, answer8: int | None = None, age_secs: int = 0) -> None:
        feed = self.feed(stock.feed)
        if answer8 is None:
            answer8 = feed.functions.latestRoundData().call()[1]
        self.lever(feed.functions.setAnswerAt(answer8, self.now() - age_secs))

    def set_price(self, stock: Stock, answer8: int) -> None:
        """Feed and router to one price, stamped now, so the guard's fair value and the market agree."""
        self.set_feed(stock, answer8)
        self.lever(self.swap.functions.setPrice(stock.token, answer8))
