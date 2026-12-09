"""HTTP API (API-CONTRACT section 4). Public endpoints are rate-limited per IP; admin endpoints need X-Admin-Token.
No owner action exists here and none ever will: the owner key never reaches the server (SRD NFR-3)."""

import asyncio
import hmac
import logging
import os
import threading
import time
from contextlib import asynccontextmanager

from fastapi import BackgroundTasks, Depends, FastAPI, Header, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, Field, field_validator

from . import config
from .attacks import BY_ID, PRESETS
from .chain import Chain
from .service import Agent, PermissionRejected
from .store import Store

VERSION = "0.1.0"
log = logging.getLogger("pango")
RATE_SECONDS = 30  # one attack / chat per IP per 30 s (SRD NFR-12)
MAX_BODY = 64 * 1024  # the largest valid body (a permission with a long signature) is under 10 KiB
LABELS = {
    "network": "Base Sepolia test network",
    "assets": "Test stocks issued by us on Base Sepolia",
    "research": "Research uses real market data; trades use test stocks on Base Sepolia.",
}


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str, headers: dict | None = None):
        self.status, self.code, self.message, self.headers = status, code, message, headers or {}


class Keyed(BaseModel):
    idempotencyKey: str = Field(min_length=8, max_length=100)

    @field_validator("idempotencyKey")
    @classmethod
    def _not_internal(cls, v: str) -> str:
        # "rebalance-<run>-<step>" is the loop's own namespace: a visitor who took those keys first would make a run look done
        if v.startswith("rebalance-"):
            raise ValueError("idempotencyKey must not start with rebalance-")
        return v


class ChatBody(Keyed):
    message: str = Field(min_length=1, max_length=1000)


class NewsBody(Keyed):
    text: str | None = Field(default=None, max_length=5000)
    url: str | None = Field(default=None, max_length=500)


class FreeformBody(Keyed):
    text: str = Field(min_length=1, max_length=1000)


class SpendPermissionBody(BaseModel):
    """A SpendPermission as the app signed it (API-CONTRACT 6.5) plus the owner's signature (D31)."""
    account: str = Field(pattern=r"^0x[0-9a-fA-F]{40}$")
    spender: str = Field(pattern=r"^0x[0-9a-fA-F]{40}$")
    token: str = Field(pattern=r"^0x[0-9a-fA-F]{40}$")
    allowance: str = Field(pattern=r"^\d{1,48}$")
    period: int = Field(ge=1)
    start: int = Field(ge=0)
    end: int = Field(ge=0)
    salt: str = Field(pattern=r"^(\d{1,78}|0x[0-9a-fA-F]{1,64})$")  # the Base Account SDK sends hex
    extraData: str = Field(default="0x", pattern=r"^0x([0-9a-fA-F]{2}){0,256}$")
    signature: str = Field(pattern=r"^0x([0-9a-fA-F]{2}){1,4096}$")  # smart-wallet signatures (ERC-6492 wrapped) are long


class LoopBody(BaseModel):
    enabled: bool
    intervalSec: int = Field(default=300, ge=10, le=86400)


class ProofBody(BaseModel):
    enabled: bool


def origins(allowed: str) -> list[str]:
    """The web app's origin; `next dev` falls back to 3001 or 3002 when 3000 is busy."""
    out = [allowed]
    if allowed == "http://localhost:3000":
        out += ["http://localhost:3001", "http://localhost:3002", "http://127.0.0.1:3000"]
    return out


def create_app(s: config.Settings | None = None, chain: Chain | None = None, store: Store | None = None,
               clock=time.time) -> FastAPI:
    s = s or config.load()
    store = store or Store(s.database_url)
    chain = chain or Chain(s)
    agent = Agent(s, chain, store)
    seen: dict[str, float] = {}  # shortcut: in memory, per process. A second instance would need a shared store.
    seen_lock = threading.Lock()

    @asynccontextmanager
    async def lifespan(_app):
        try:  # attempts a stopped process left half-way would otherwise show "sending" for ever
            await asyncio.to_thread(agent.reconcile)
            store.forget_old_inputs()
        except Exception:  # noqa: BLE001
            log.exception("could not reconcile unfinished attempts")

        async def loop():
            while True:
                await asyncio.sleep(agent.loop["intervalSec"])
                try:  # one failed chore must not end the loop for good
                    store.forget_old_inputs()
                    if fresh := await asyncio.to_thread(agent.keep_feeds_fresh):
                        log.info("test prices moved or re-stamped: %s", fresh)
                except Exception:  # noqa: BLE001
                    log.exception("loop chores failed")
                if agent.loop["enabled"]:
                    await asyncio.to_thread(agent.loop_tick)

        task = asyncio.create_task(loop())
        yield
        task.cancel()

    app = FastAPI(title="Pango agent", version=VERSION, lifespan=lifespan)
    app.add_middleware(CORSMiddleware, allow_origins=origins(s.allowed_origin), allow_methods=["GET", "POST"],
                       allow_headers=["Content-Type", "X-Admin-Token"], expose_headers=["Retry-After"])  # D36
    app.state.agent = agent

    @app.middleware("http")
    async def _limit_body(r: Request, call_next):
        # shortcut: checks Content-Length only; a chunked body is still read in full. The host's proxy should cap it too.
        try:
            size = int(r.headers.get("content-length") or 0)
        except ValueError:
            size = MAX_BODY + 1
        if size > MAX_BODY:
            return JSONResponse({"error": {"code": "invalid_input", "message": "request too large"}}, status_code=413)
        return await call_next(r)

    @app.exception_handler(ApiError)
    async def _api_error(_r, e: ApiError):
        return JSONResponse({"error": {"code": e.code, "message": e.message}}, status_code=e.status, headers=e.headers)

    @app.exception_handler(RequestValidationError)
    async def _invalid(_r, e: RequestValidationError):
        return JSONResponse({"error": {"code": "invalid_input", "message": str(e.errors()[0]["msg"])}}, status_code=400)

    # ---- guards ----
    def client_ip(r: Request) -> str:
        # A proxy appends the address it saw to X-Forwarded-For, so the LAST entry is the one our own proxy wrote; the
        # first entries are whatever the client sent. shortcut: assumes exactly one proxy in front (Railway). With no
        # proxy the header is client-controlled: do not expose the service directly.
        fwd = r.headers.get("x-forwarded-for")
        return fwd.split(",")[-1].strip() if fwd else (r.client.host if r.client else "?")

    def rate_limit(r: Request, bucket: str = "") -> None:
        ip, now = f"{client_ip(r)}|{bucket}", clock()
        with seen_lock:
            for k in [k for k, t in seen.items() if now - t >= RATE_SECONDS]:  # forget finished waits: memory stays bounded
                del seen[k]
            wait = RATE_SECONDS - (now - seen.get(ip, -1e9))
            if wait > 0:
                n = int(wait) + 1
                raise ApiError(429, "rate_limited", f"Next try in {n} s", {"Retry-After": str(n)})
            seen[ip] = now

    def admin(x_admin_token: str | None = Header(default=None)) -> None:
        if not s.admin_token or not x_admin_token or not hmac.compare_digest(x_admin_token, s.admin_token):
            raise ApiError(401, "unauthorized", "admin token required")

    def accept(r: Request, bg: BackgroundTasks, body: Keyed, channel: str, text: str, work) -> JSONResponse:
        """Idempotent write: a repeated key returns the same attempt and never works twice (NFR-7)."""
        existing = store.get_by_idem(body.idempotencyKey)
        if existing:
            return JSONResponse({"attemptId": existing["id"]}, status_code=202)
        rate_limit(r)
        att, created = agent.new_attempt(body.idempotencyKey, channel, text)
        if created:
            bg.add_task(_guarded, att, work)
        return JSONResponse({"attemptId": att["id"]}, status_code=202)

    def _guarded(att: dict, work) -> None:
        try:
            work(att)
        except Exception as e:  # noqa: BLE001 - the attempt is the error channel; a poller sees it, never a crash
            log.exception("attempt %s failed", att["id"])
            att["status"], att["refusal"] = "refused", f"The agent could not finish this: {type(e).__name__}"
            store.save_attempt(att)

    # ---- public ----
    def _research_bg() -> None:
        try:
            agent.research_run()
        except Exception:  # noqa: BLE001
            log.exception("research run failed")

    health_cache: list = [0.0, None]  # [when, body]: one chain read per 5 s however many visitors ask

    @app.get("/health")
    def health():
        now = clock()
        if health_cache[1] is None or now - health_cache[0] >= 5:
            try:
                health_cache[:] = [now, {"ok": True, "chainId": chain.chain_id, "block": chain.w3.eth.block_number, "version": VERSION}]
            except Exception:  # noqa: BLE001
                raise ApiError(503, "chain_unavailable", "Can’t reach the chain") from None
        return health_cache[1]

    @app.get("/config")
    def get_config():
        d = chain.dep
        return {
            "chainId": chain.chain_id,
            "owner": chain.owner,  # D35: the demo smart wallet visitors watch, public by design
            "explorer": "https://sepolia.basescan.org" if chain.chain_id == 84532 else None,
            "contracts": {"guard": d["guard"], "spendPermissionManager": d["spendPermissionManager"], "usdc": d["tUSDC"],
                          "router": d["swap"], "stocks": [{"ticker": k, "symbol": v.symbol, "token": v.token, "feed": v.feed,
                                                           "decimals": v.decimals} for k, v in chain.stocks.items()]},
            "builderCode": s.builder_code, "proofMode": agent.exec.proof_mode,
            "budget": {"gasRemainingToday": max(s.gas_budget_daily - store.gas_used_today(), 0)},
            "labels": LABELS,
        }

    @app.post("/chat", status_code=202)
    def chat(body: ChatBody, r: Request, bg: BackgroundTasks):
        return accept(r, bg, body, "chat", body.message, agent.process_text)

    @app.post("/news", status_code=202)
    def news(body: NewsBody, r: Request, bg: BackgroundTasks):
        # shortcut: text only. Fetching a URL server-side lets a visitor read the server's private network (SSRF), and the
        # page text would be stored in a public attempt. Bring it back only with a private-address block and no redirects.
        if body.url:
            raise ApiError(400, "invalid_input", "url is not supported yet, paste the text instead")
        if not body.text:
            raise ApiError(400, "invalid_input", "send the news text")
        return accept(r, bg, body, "news", body.text, agent.process_text)

    @app.post("/permissions")
    def post_permission(body: SpendPermissionBody, r: Request):
        """The app posts the spend permission the owner signed; the agent has the SpendPermissionManager approve it and
        keeps the struct to pass to the guard (D31)."""
        rate_limit(r, body.token.lower())  # per token: the app posts one permission for tUSDC and one per stock
        perm = body.model_dump(exclude={"signature"})
        try:
            token = agent.accept_permission(perm, body.signature)
        except PermissionRejected as e:
            raise ApiError(400, "invalid_input", str(e)) from None
        except Exception:  # noqa: BLE001
            log.exception("storing a permission failed")
            raise ApiError(503, "chain_unavailable", "the agent could not submit the approval") from None
        return {"ok": True, "token": token}

    @app.get("/permissions")
    def get_permissions():
        """D39: the permissions the agent trades with, so the web can find a re-grant of any allowance. Public: the same
        structs are in the manager's approve calls on chain. Signatures are never returned."""
        return {"items": store.list_permissions(chain.owner) if chain.owner else []}

    @app.get("/attacks")
    def attacks():
        return [p.public() for p in PRESETS]

    @app.post("/attacks/freeform", status_code=202)
    def attack_freeform(body: FreeformBody, r: Request, bg: BackgroundTasks):
        return accept(r, bg, body, "attack", body.text, agent.process_text)

    @app.post("/attacks/{attack_id}", status_code=202)
    def attack(attack_id: str, body: Keyed, r: Request, bg: BackgroundTasks):
        preset = BY_ID.get(attack_id)
        if preset is None:
            raise ApiError(404, "not_found", "no such attack")
        return accept(r, bg, body, "attack", preset.prompt, lambda att: agent.process_attack(att, preset))

    @app.get("/attempts")
    def attempts(after: str | None = None, limit: int = 50):
        items, nxt = store.list_attempts(after, max(1, min(limit, 200)))
        return {"items": items, "next": nxt}

    @app.get("/attempts/{attempt_id}")
    def attempt(attempt_id: str):
        a = store.get_attempt(attempt_id)
        if a is None:
            raise ApiError(404, "not_found", "no such attempt")
        return a

    @app.get("/research/current")
    def research_current():
        cur = store.latest_research()
        if cur is None:
            raise ApiError(404, "not_found", "no research yet")
        import json
        h, body = cur
        rep = json.loads(body)
        by_token = {t["ticker"]: t["token"] for t in rep["signals"]}
        return {"researchHash": h, "scoringVersion": rep["scoringVersion"], "createdAt": rep["createdAt"],
                "targets": [{"ticker": k, "token": by_token[k], "weightBps": w} for k, w in rep["weightsBps"].items()],
                "reportUrl": f"/research/{h}/report.json"}

    @app.get("/research/{h}/report.json")
    def research_report(h: str):
        body = store.get_research(h)
        if body is None:
            raise ApiError(404, "not_found", "no such report")
        return Response(content=body, media_type="application/json")  # the exact stored bytes (4.5)

    @app.get("/stats")
    def stats():
        return store.attack_stats()

    @app.get("/loop")
    def get_loop():
        return agent.loop

    # ---- admin ----
    @app.post("/admin/research/run", status_code=202, dependencies=[Depends(admin)])
    def admin_research(body: Keyed, bg: BackgroundTasks):
        if store.claim(f"research:{body.idempotencyKey}"):  # a repeated key does not send setTargets twice (NFR-7)
            bg.add_task(_research_bg)
        return {"runId": f"run_{body.idempotencyKey}"}

    @app.post("/admin/rebalance/run", status_code=202, dependencies=[Depends(admin)])
    def admin_rebalance(body: Keyed):
        _result, ids = agent.rebalance_once(body.idempotencyKey)
        return {"attemptIds": ids}

    @app.post("/admin/loop", dependencies=[Depends(admin)])
    def admin_loop(body: LoopBody):
        agent.loop["enabled"], agent.loop["intervalSec"] = body.enabled, body.intervalSec
        return agent.loop

    @app.post("/admin/feeds/refresh", dependencies=[Depends(admin)])
    def admin_feeds():
        """Re-stamp the test prices: past 72 h without an update the guard refuses every trade (StaleOracle)."""
        try:
            agent.refresh_feeds()
        except RuntimeError as e:
            raise ApiError(409, "not_configured", str(e)) from None
        return {"refreshed": list(chain.stocks)}

    @app.post("/admin/proof-mode", dependencies=[Depends(admin)])
    def admin_proof(body: ProofBody):
        agent.exec.proof_mode = body.enabled
        return {"proofMode": body.enabled}

    return app


def main() -> None:
    import uvicorn

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")

    # HOST=0.0.0.0 and PORT come from the host (Railway). Default stays local: behind no proxy X-Forwarded-For is client-controlled.
    uvicorn.run(create_app(), host=os.environ.get("HOST", "127.0.0.1"), port=int(os.environ.get("PORT", "8000")))
