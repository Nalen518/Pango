"""Give a freshly hosted agent the state it cannot rebuild alone, from this machine's agent database:

1. the owner's spend permissions: posted to POST /permissions with signature "0x00". They are already approved on chain,
   so nothing is signed and no wallet opens; without them every trade is refused ("not granted").
2. one research run (admin), so the Research page has a stored report whose hash matches the one on chain.

    cd agent; uv run python scripts/seed_host.py https://<your-agent>.up.railway.app

Reads DATABASE_URL, OWNER_ADDRESS and ADMIN_TOKEN from .env (the hosted agent must use the same ADMIN_TOKEN).
Prints results only: never a key, the token or an address.
"""

import json
import sys
import time
import urllib.error
import urllib.request

from agent import config
from agent.store import Store

if len(sys.argv) != 2 or not sys.argv[1].startswith(("https://", "http://127.0.0.1")):  # local only for a dry run
    sys.exit("usage: seed_host.py https://<hosted agent>")
host = sys.argv[1].rstrip("/")
s = config.load()


def post(path: str, body: dict, admin: bool = False) -> tuple[int, dict]:
    headers = {"Content-Type": "application/json", **({"X-Admin-Token": s.admin_token} if admin else {})}
    req = urllib.request.Request(host + path, data=json.dumps(body).encode(), method="POST", headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}")


perms = Store(s.database_url).list_permissions(s.owner_address)
print(f"{len(perms)} stored permissions to copy")
for p in perms:
    code, body = post("/permissions", {**p, "signature": "0x00"})
    print(f"  token ...{p['token'][-4:]}: {code} {body.get('error', {}).get('message', 'stored') if code != 200 else 'stored'}")

code, body = post("/admin/research/run", {"idempotencyKey": f"seed-host-{int(time.time())}"}, admin=True)
print("research run:", code, "started" if code == 202 else body.get("error", {}).get("message"))
