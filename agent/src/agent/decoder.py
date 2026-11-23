"""Revert decoder (API-CONTRACT 2.4, SRD FR-A4): a revert's raw bytes -> error name, arguments and the receipt text.

The table is the guard ABI plus every error that can bubble up from other contracts (SpendPermissionManager,
OpenZeppelin v5, B20). Anything else decodes to "unknown error 0x..." with the raw selector.
"""

import json
from dataclasses import dataclass
from pathlib import Path

from eth_abi import decode
from eth_utils import keccak

# Receipt text per error = the card title on the web States board (web/src/lib/states.ts), word for word.
# Errors with no card there are marked; their text comes from API-CONTRACT 2.4 or is an internal fallback.
_PRICE = "The price is too far from the reference price"
_NO_PRICE = "No trustworthy price right now"
REASONS: dict[str, str] = {
    "AboveFairValue": _PRICE,
    "BelowFairValue": _PRICE,
    "ExceedsPerTradeCap": "Over your limit for one trade",
    "ExceedsDailyCap": "Over your daily limit",
    "ExceedsDailySellCap": "Over your daily selling limit",
    "ExceedsShareCap": "This would put you over your share limit",
    "TokenNotAllowed": "This stock is not on your list",
    "StaleOracle": _NO_PRICE,
    "InvalidFeedAnswer": _NO_PRICE,
    "CorporateActionPending": "A split or dividend change is scheduled. Trading waits until it takes effect.",
    "OvershootsTarget": "This trade would push the stock past its target",
    "TargetOutOfBounds": "That target is outside the range you allowed",
    "TargetsCooldown": "Targets changed moments ago. Wait before changing them again.",
    "NotAgentOf": "This agent is not allowed to trade for this account",
    "WrongPermission": "That permission doesn’t belong to this trade",
    "AccountPaused": "The owner paused the agent",
    "UnauthorizedSpendPermission": "The owner revoked the agent’s spending permission",
    "ExceededSpendPermission": "Over the daily allowance the owner granted in their wallet",
    "AfterSpendPermissionEnd": "Spending permission expired",
    "PolicyForbids": "The stock’s issuer does not allow this transfer right now",
    "ContractPaused": "The stock’s issuer paused transfers",
    "InsufficientBalance": "Not enough of this stock",
    # ---- no States-board card yet: text from API-CONTRACT 2.4 (reported to Nalen518) ----
    "OwnableUnauthorizedAccount": "Only the guard admin can change the router",
    "SafeERC20FailedOperation": "A token transfer failed",
    "EnforcedPause": "The owner paused the agent",
    "BeforeSpendPermissionStart": "The owner’s spending permission has not started yet",
    "InvalidSender": "That permission can only be used by the guard",
    "ZeroValue": "Nothing to spend",
}
# Errors only an agent or setup bug can cause; they have no user-facing meaning.
INTERNAL = (
    "LengthMismatch", "ZeroResearchHash", "ZeroAddress", "InvalidBounds", "InvalidFeed", "ReentrancyGuardReentrantCall",
    "SafeCastOverflowedUintDowncast", "OwnableInvalidOwner", "ExpectedPause", "AccountNotSeizable",
)

# Errors from outside the guard ABI: (name, [arg names], [arg types]).
BUBBLED = [
    ("PolicyForbids", ["policyScope", "policyId"], ["bytes32", "uint64"]),
    ("ContractPaused", ["feature"], ["uint8"]),
    ("InsufficientBalance", ["sender", "balance", "needed"], ["address", "uint256", "uint256"]),
    ("AccountNotSeizable", ["account"], ["address"]),
    ("EnforcedPause", [], []),
    ("ExpectedPause", [], []),
    ("SafeERC20FailedOperation", ["token"], ["address"]),
    ("InvalidSender", ["sender", "expected"], ["address", "address"]),
    ("UnauthorizedSpendPermission", [], []),
    ("ExceededSpendPermission", ["value", "allowance"], ["uint256", "uint256"]),
    ("ZeroValue", [], []),
    ("BeforeSpendPermissionStart", ["currentTimestamp", "start"], ["uint48", "uint48"]),
    ("AfterSpendPermissionEnd", ["currentTimestamp", "end"], ["uint48", "uint48"]),
]


@dataclass(frozen=True)
class DecodedError:
    name: str  # "unknown" when the selector is not in the table
    selector: str
    args: dict
    reason: str


def selector(name: str, types: list[str]) -> str:
    return "0x" + keccak(text=f"{name}({','.join(types)})")[:4].hex()


def build_table(guard_abi: list) -> dict[str, tuple[str, list[str], list[str]]]:
    table: dict = {}
    for item in guard_abi:
        if item["type"] == "error":
            types = [i["type"] for i in item["inputs"]]
            table[selector(item["name"], types)] = (item["name"], [i["name"] for i in item["inputs"]], types)
    for name, names, types in BUBBLED:
        table.setdefault(selector(name, types), (name, names, types))
    return table


GUARD_ABI = json.loads((Path(__file__).parent / "abi" / "PangoGuard.json").read_text())
TABLE = build_table(GUARD_ABI)


def decode_revert(data: str | bytes | None) -> DecodedError:
    if data is None:
        return DecodedError("unknown", "0x", {}, "unknown error")
    raw = bytes.fromhex(data[2:] if data.startswith("0x") else data) if isinstance(data, str) else bytes(data)
    sel = "0x" + raw[:4].hex()
    entry = TABLE.get(sel)
    if entry is None:
        return DecodedError("unknown", sel, {}, f"unknown error {sel}")
    name, names, types = entry
    try:
        values = decode(types, raw[4:]) if types else ()
    except Exception:  # truncated or wrong-shaped data: keep the name, drop the args
        values = ()
    # big integers as strings (API-CONTRACT 4.3); addresses and bytes stay as hex
    args = {n: (v.hex() if isinstance(v, bytes) else str(v)) for n, v in zip(names, values)}
    if "feature" in args and name == "ContractPaused":
        args["feature"] = {"0": "TRANSFER", "1": "MINT", "2": "BURN", "3": "SEIZE"}.get(args["feature"], args["feature"])
    return DecodedError(name, sel, args, REASONS.get(name, f"unexpected error {name}"))
