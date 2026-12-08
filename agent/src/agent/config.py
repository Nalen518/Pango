"""Settings from the environment (API-CONTRACT section 7). Secrets only ever come from .env, never from code."""

import json
import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[3]  # repo root
ALLOWED_CHAINS = (31337, 84532)  # base-anvil and Base Sepolia. Never mainnet (CLAUDE.md).

# Price-band errors are the only ones proof mode puts on chain (what the web shows as a proof tx); every other
# refusal stays "Checked, not sent". Any guard error can be added here: they all revert before moving funds.
PROOF_ERRORS = frozenset({"AboveFairValue", "BelowFairValue"})
PROOF_GAS_LIMIT = 450_000  # SRD NFR-12; a real revert after the swap costs about 277k


@dataclass(frozen=True)
class Settings:
    rpc_url: str
    chain_id_expected: int | None
    agent_private_key: str | None
    agent_address: str | None
    operator_private_key: str | None  # the scenario levers only (SetPremium, SetWeekend...); the ONLY extra key a hosted agent needs
    owner_address: str
    admin_token: str | None
    database_url: str
    gas_budget_daily: int
    allowed_origin: str
    builder_code: str | None
    proof_mode: bool
    deployments_file: Path | None
    llm_api_key: str | None = None  # OpenRouter; without it only the rule-based proposer runs (D28)
    llm_model: str = "openai/gpt-5.6-luna"
    llm_base_url: str = "https://openrouter.ai/api/v1"
    feed_keepalive_hours: int = 48  # re-stamp a test price older than this (the guard stops at 72 h); 0 = off


def load() -> Settings:
    load_dotenv(ROOT / ".env")
    env = os.environ.get
    return Settings(
        rpc_url=env("BASE_SEPOLIA_RPC_URL", "http://127.0.0.1:8545"),
        chain_id_expected=int(env("CHAIN_ID")) if env("CHAIN_ID") else None,
        agent_private_key=env("AGENT_PRIVATE_KEY") or None,
        agent_address=env("AGENT_ADDRESS") or None,
        # OPERATOR_PRIVATE_KEY on a server; DEPLOYER_PRIVATE_KEY only as a local fallback (it is also the guard admin)
        operator_private_key=env("OPERATOR_PRIVATE_KEY") or env("DEPLOYER_PRIVATE_KEY") or None,
        owner_address=env("OWNER_ADDRESS", ""),
        admin_token=env("ADMIN_TOKEN") or None,
        database_url=env("DATABASE_URL", "sqlite:///./pango.db"),
        gas_budget_daily=int(env("GAS_BUDGET_DAILY", "12000000")),
        allowed_origin=env("ALLOWED_ORIGIN", "http://localhost:3000"),
        builder_code=env("BUILDER_CODE") or None,
        proof_mode=env("PROOF_MODE", "true").lower() == "true",
        deployments_file=Path(env("DEPLOYMENTS_FILE")) if env("DEPLOYMENTS_FILE") else None,
        llm_api_key=env("LLM_API_KEY") or None,
        llm_model=env("LLM_MODEL") or "openai/gpt-5.6-luna",
        llm_base_url=env("LLM_BASE_URL") or "https://openrouter.ai/api/v1",
        feed_keepalive_hours=int(env("FEED_KEEPALIVE_HOURS", "48")),
    )


def load_deployment(path: Path) -> dict:
    """The file contracts/script/Deploy.s.sol writes: tUSDC, tNVDA, tAAPL, feedNVDA, feedAAPL, swap, guard, ..."""
    return json.loads(path.read_text())
