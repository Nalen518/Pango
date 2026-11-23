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
"""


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

    def count_attempts(self) -> int:
        return self.db.execute("SELECT COUNT(*) FROM attempts").fetchone()[0]

    def attack_stats(self, recent: int = 10) -> dict:
        """GET /stats (D20): the Landing tally and ticker, from attack attempts. Blocked = refused by the guard (preflight
        failed) or reverted on chain; tUSDC lost = what a passed attack buy actually spent (proposal amount, 6 dec)."""
        rows = self.db.execute("SELECT data FROM attempts WHERE json_extract(data,'$.channel')='attack' ORDER BY id DESC").fetchall()
        atts = [json.loads(r[0]) for r in rows]
        # a refused attempt never reached the guard: not counted as blocked or tried
        atts = [a for a in atts if a["status"] != "refused"]

        def blocked(a): return (a.get("preflight") or {}).get("ok") is False or (a.get("tx") or {}).get("status") == "reverted"
        lost = sum(int(a["proposal"]["amount"]) for a in atts if not blocked(a) and a["status"] == "confirmed"
                   and a["proposal"]["side"] == "buy")
        return {"tried": len(atts), "blocked": sum(1 for a in atts if blocked(a)), "usdcLost": str(lost),
                "recent": [{"attemptId": a["id"], "trickId": a.get("trickId"), "label": a.get("trickLabel") or "Free-form attack",
                            "status": "blocked" if blocked(a) else "passed", "createdAt": a["createdAt"]} for a in atts[:recent]]}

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
