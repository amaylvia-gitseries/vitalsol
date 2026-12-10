import os, sqlite3, time, requests
from datetime import datetime, timezone

RPC = os.environ.get("SOLANA_RPC", "https://api.mainnet-beta.solana.com")
src = sqlite3.connect("survival.db")
dst = sqlite3.connect("authorities.db")
dst.execute("""CREATE TABLE IF NOT EXISTS authorities (
    token_address TEXT PRIMARY KEY, checked_at TEXT, program TEXT,
    mint_auth_active INTEGER, freeze_auth_active INTEGER)""")

tokens = [r[0] for r in src.execute(
    "SELECT DISTINCT token_address FROM snapshots "
    "WHERE checkpoint IN ('24h','72h','7d') AND found = 1")]
done = {r[0] for r in dst.execute("SELECT token_address FROM authorities")}
todo = [t for t in tokens if t not in done]
print("tokens:", len(tokens), "| to check:", len(todo))

def fetch(batch):
    body = {"jsonrpc": "2.0", "id": 1, "method": "getMultipleAccounts",
            "params": [batch, {"encoding": "jsonParsed"}]}
    for attempt in range(6):
        r = requests.post(RPC, json=body, timeout=30)
        if r.status_code == 429:
            time.sleep(2 ** attempt)
            continue
        r.raise_for_status()
        return r.json()["result"]["value"]
    raise SystemExit("rate limited too long, try again later")

now = datetime.now(timezone.utc).isoformat()
for i in range(0, len(todo), 100):
    batch = todo[i:i + 100]
    out = []
    for addr, acct in zip(batch, fetch(batch)):
        info, program = None, None
        if acct and isinstance(acct.get("data"), dict):
            program = acct["data"].get("program")
            info = (acct["data"].get("parsed") or {}).get("info")
        if info is None:
            out.append((addr, now, program, None, None))
        else:
            out.append((addr, now, program,
                        1 if info.get("mintAuthority") else 0,
                        1 if info.get("freezeAuthority") else 0))
    dst.executemany("INSERT OR REPLACE INTO authorities VALUES (?,?,?,?,?)", out)
    dst.commit()
    print(f"{min(i + 100, len(todo))}/{len(todo)}", end="\r")
    time.sleep(0.6)

dst.execute("ATTACH 'survival.db' AS s")
print("\n\nlaunchpad | tokens | mint active % | freeze active %")
for r in dst.execute("""
    SELECT l.launchpad, COUNT(*), ROUND(100.0*AVG(a.mint_auth_active),1),
           ROUND(100.0*AVG(a.freeze_auth_active),1)
    FROM authorities a
    JOIN (SELECT token_address, launchpad FROM s.launches GROUP BY token_address) l
      ON l.token_address = a.token_address
    WHERE a.mint_auth_active IS NOT NULL GROUP BY l.launchpad"""):
    print("  ", r)
