"""SQLite store: attempts (with idempotency), the daily gas budget, research reports.

shortcut: SQLite only. DATABASE_URL=sqlite:///path works now; Railway Postgres (SRD NFR-13) needs a driver swap
here, nothing else touches SQL.
"""

import json
import secrets
import sqlite3
import threading
import time
from pathlib import Path

SCHEMA = """
CREATE TABLE IF NOT EXISTS attempts (
  id TEXT PRIMARY KEY, idem TEXT UNIQUE NOT NULL, created_at TEXT NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS budget (day INTEGER PRIMARY KEY, used INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS research (hash TEXT PRIMARY KEY, created_at TEXT NOT NULL, body BLOB NOT NULL);
CREATE TABLE IF NOT EXISTS claims (key TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS permissions (
  account TEXT NOT NULL, token TEXT NOT NULL, permission TEXT NOT NULL, signature TEXT NOT NULL, created_at TEXT NOT NULL,
  PRIMARY KEY (account, token));
CREATE INDEX IF NOT EXISTS attempts_channel ON attempts (json_extract(data, '$.channel'));
"""


FORGOTTEN = "(removed after 7 days)"
_last_ms = 0
_id_lock = threading.Lock()


def new_attempt_id() -> str:
    """Sortable by creation: a millisecond timestamp, bumped when two ids land in the same ms, then random."""
    global _last_ms
    with _id_lock:
        _last_ms = max(int(time.time() * 1000), _last_ms + 1)
        return f"att_{_last_ms:012x}{secrets.token_hex(4)}"


def iso(ts: float | None = None) -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(ts if ts is not None else time.time()))


class Store:
    def __init__(self, database_url: str):
        if not database_url.startswith("sqlite:///"):
            raise ValueError("only sqlite:/// DATABASE_URL is supported for now")
        path = database_url.removeprefix("sqlite:///")
        if path != ":memory:":
            Path(path).parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(path, check_same_thread=False, isolation_level=None)
        self.db.executescript(SCHEMA)
        self.lock = threading.RLock()

    # ---- attempts ----
    def create_attempt(self, idem: str, base: dict) -> tuple[dict, bool]:
        """Insert a new attempt, or return the existing one for this idempotencyKey (NFR-7). -> (attempt, created)."""
        with self.lock:
            row = self.db.execute("SELECT data FROM attempts WHERE idem=?", (idem,)).fetchone()
            if row:
                return json.loads(row[0]), False
            att = {"id": new_attempt_id(), "idempotencyKey": idem, "createdAt": iso(), **base}
            self.db.execute("INSERT INTO attempts(id, idem, created_at, data) VALUES (?,?,?,?)",
                            (att["id"], idem, att["createdAt"], json.dumps(att)))
            return att, True

    def get_by_idem(self, idem: str) -> dict | None:
        row = self.db.execute("SELECT data FROM attempts WHERE idem=?", (idem,)).fetchone()
        return json.loads(row[0]) if row else None

    def ids_by_idem_prefix(self, prefix: str) -> list[str]:
        rows = self.db.execute("SELECT id FROM attempts WHERE idem LIKE ? ORDER BY idem", (prefix.replace("%", "") + "%",)).fetchall()
        return [r[0] for r in rows]

    def save_attempt(self, att: dict) -> None:
        with self.lock:
            self.db.execute("UPDATE attempts SET data=? WHERE id=?", (json.dumps(att), att["id"]))

    def get_attempt(self, attempt_id: str) -> dict | None:
        row = self.db.execute("SELECT data FROM attempts WHERE id=?", (attempt_id,)).fetchone()
        return json.loads(row[0]) if row else None

    def list_attempts(self, after: str | None, limit: int) -> tuple[list[dict], str | None]:
        """Newest first. `after` = the last id of the previous page (older ones follow). next = cursor or None."""
        q, args = "SELECT data FROM attempts", []
        if after:
            q += " WHERE id < ?"
            args.append(after)
        rows = self.db.execute(q + " ORDER BY id DESC LIMIT ?", (*args, limit + 1)).fetchall()
        items = [json.loads(r[0]) for r in rows[:limit]]
        return items, (items[-1]["id"] if len(rows) > limit else None)

    def forget_old_inputs(self, days: int = 7) -> int:
        """NFR-14: a visitor's raw text is kept at most `days` days; the attempt and its result stay. -> rows changed."""
        cutoff = iso(time.time() - days * 86400)
        with self.lock:
            return self.db.execute(
                "UPDATE attempts SET data = json_set(data, '$.input', ?) WHERE created_at < ? "
                "AND json_extract(data, '$.channel') IN ('chat', 'news', 'attack') AND json_extract(data, '$.input') != ?",
                (FORGOTTEN, cutoff, FORGOTTEN)).rowcount

    def unfinished(self) -> list[dict]:
        """Attempts no process is working on any more: still proposed or sent, or a proof refusal with no transaction."""
        rows = self.db.execute("SELECT data FROM attempts WHERE json_extract(data,'$.status') IN ('proposed','sent') "
                               "OR (json_extract(data,'$.mode') = 'proof' AND json_extract(data,'$.tx') IS NULL)").fetchall()
        return [json.loads(r[0]) for r in rows]

    def count_attempts(self) -> int:
        return self.db.execute("SELECT COUNT(*) FROM attempts").fetchone()[0]

    def attack_stats(self, recent: int = 10) -> dict:
        """GET /stats (D20): the Landing tally and ticker, from attack attempts. Blocked = refused by the guard (preflight
        failed) or reverted on chain; tUSDC lost = what a passed attack buy actually spent (proposal amount, 6 dec).
        The counts are one SQL aggregate; only the newest rows are parsed, so cost does not grow with history."""
        ch = "json_extract(data,'$.channel') = 'attack' AND json_extract(data,'$.status') != 'refused'"
        # a refused attempt never reached the guard: not counted as tried or blocked
        blocked = "(json_extract(data,'$.preflight.ok') = 0 OR json_extract(data,'$.tx.status') = 'reverted')"
        tried, nblocked, lost = self.db.execute(
            f"SELECT COUNT(*), COALESCE(SUM({blocked}), 0), COALESCE(SUM(CASE WHEN NOT {blocked} AND json_extract(data,'$.status') = 'confirmed' "
            f"AND json_extract(data,'$.proposal.side') = 'buy' THEN CAST(json_extract(data,'$.proposal.amount') AS INTEGER) ELSE 0 END), 0) "
            f"FROM attempts WHERE {ch}").fetchone()
        rows = self.db.execute(f"SELECT data FROM attempts WHERE {ch} ORDER BY id DESC LIMIT ?", (recent,)).fetchall()

        def is_blocked(a): return (a.get("preflight") or {}).get("ok") is False or (a.get("tx") or {}).get("status") == "reverted"
        atts = [json.loads(r[0]) for r in rows]
        return {"tried": tried, "blocked": nblocked, "usdcLost": str(lost),
                "recent": [{"attemptId": a["id"], "trickId": a.get("trickId"), "label": a.get("trickLabel") or "Free-form attack",
                            "status": "blocked" if is_blocked(a) else "passed", "createdAt": a["createdAt"]} for a in atts]}

    # ---- idempotency for admin actions that are not attempts (research run) ----
    def claim(self, key: str) -> bool:
        """True the first time a key is seen, False after: lets an admin action run at most once per key (NFR-7)."""
        with self.lock:
            return self.db.execute("INSERT OR IGNORE INTO claims(key) VALUES (?)", (key,)).rowcount == 1

    # ---- spend permissions the owner signed (finding 5): the struct and signature the app posts ----
    def save_permission(self, account: str, token: str, permission: dict, signature: str) -> None:
        with self.lock:
            self.db.execute("INSERT INTO permissions(account, token, permission, signature, created_at) VALUES (?,?,?,?,?) "
                            "ON CONFLICT(account, token) DO UPDATE SET permission=excluded.permission, signature=excluded.signature, "
                            "created_at=excluded.created_at", (account.lower(), token.lower(), json.dumps(permission), signature, iso()))

    def list_permissions(self, account: str) -> list[dict]:
        """The permission structs stored for `account`, one per token. Never the signatures."""
        rows = self.db.execute("SELECT permission FROM permissions WHERE account=? ORDER BY token", (account.lower(),)).fetchall()
        return [json.loads(r[0]) for r in rows]

    def get_permission(self, account: str, token: str) -> dict | None:
        row = self.db.execute("SELECT permission FROM permissions WHERE account=? AND token=?", (account.lower(), token.lower())).fetchone()
        return json.loads(row[0]) if row else None

    # ---- daily gas budget (NFR-12) ----
    def _day(self) -> int:
        return int(time.time() // 86400)

    def gas_used_today(self) -> int:
        row = self.db.execute("SELECT used FROM budget WHERE day=?", (self._day(),)).fetchone()
        return row[0] if row else 0

    def reserve_gas(self, amount: int, daily_limit: int) -> bool:
        """Atomically reserve `amount` gas for a send; False when it would exceed today's budget."""
        with self.lock:
            used = self.gas_used_today()
            if used + amount > daily_limit:
                return False
            self.db.execute("INSERT INTO budget(day, used) VALUES (?, ?) ON CONFLICT(day) DO UPDATE SET used=?",
                            (self._day(), used + amount, used + amount))
            return True

    def settle_gas(self, reserved: int, actual: int) -> None:
        with self.lock:
            used = max(self.gas_used_today() - reserved + actual, 0)
            self.db.execute("INSERT INTO budget(day, used) VALUES (?, ?) ON CONFLICT(day) DO UPDATE SET used=?",
                            (self._day(), used, used))

    # ---- research ----
    def save_research(self, h: str, body: bytes) -> None:
        with self.lock:
            self.db.execute("INSERT OR IGNORE INTO research(hash, created_at, body) VALUES (?,?,?)", (h, iso(), body))

    def get_research(self, h: str) -> bytes | None:
        row = self.db.execute("SELECT body FROM research WHERE hash=?", (h,)).fetchone()
        return bytes(row[0]) if row else None

    def latest_research(self) -> tuple[str, bytes] | None:
        row = self.db.execute("SELECT hash, body FROM research ORDER BY created_at DESC, rowid DESC LIMIT 1").fetchone()
        return (row[0], bytes(row[1])) if row else None
