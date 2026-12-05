import sqlite3
from datetime import datetime, timezone
from cg import safe_get as get

DB = "survival.db"
# pages per run, 20 pools per page
LAUNCHPADS = {"pump-fun": 3, "meteora-dbc": 1, "raydium-launchlab": 1}

def parse_ts(ts):
    return datetime.fromisoformat(ts.replace("Z", "+00:00"))

def unprefix(x):
    return x.split("_", 1)[1] if x and "_" in x else x

def num(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return None

def open_db():
    con = sqlite3.connect(DB)
    con.execute("""CREATE TABLE IF NOT EXISTS launches (
        pool_address TEXT PRIMARY KEY, token_address TEXT, quote_token TEXT,
        name TEXT, launchpad TEXT, created_at TEXT, first_seen_at TEXT,
        seen_age_min REAL, birth_price_usd REAL, birth_fdv_usd REAL,
        birth_reserve_usd REAL, birth_vol_h24_usd REAL,
        birth_buys_m5 INTEGER, birth_sells_m5 INTEGER)""")
    return con

def main():
    con = open_db()
    now = datetime.now(timezone.utc)
    for dex, pages in LAUNCHPADS.items():
        seen = new = 0
        for page in range(1, pages + 1):
            d = get("/onchain/pools/megafilter", page=page, networks="solana",
                    dexes=dex, sort="pool_created_at_desc")
            for p in d.get("data", []):
                a = p.get("attributes", {})
                rel = p.get("relationships", {})
                ts = a.get("pool_created_at")
                if not ts:
                    continue
                seen += 1
                tx5 = (a.get("transactions") or {}).get("m5") or {}
                row = (
                    unprefix(p.get("id")),
                    unprefix(((rel.get("base_token") or {}).get("data") or {}).get("id")),
                    unprefix(((rel.get("quote_token") or {}).get("data") or {}).get("id")),
                    a.get("name"), dex, ts, now.isoformat(),
                    round((now - parse_ts(ts)).total_seconds() / 60, 2),
                    num(a.get("base_token_price_usd")), num(a.get("fdv_usd")),
                    num(a.get("reserve_in_usd")),
                    num((a.get("volume_usd") or {}).get("h24")),
                    tx5.get("buys"), tx5.get("sells"),
                )
                cur = con.execute(
                    "INSERT OR IGNORE INTO launches VALUES (%s)" % ",".join("?" * 14), row)
                new += cur.rowcount
        print(f"{dex}: saw {seen}, new {new}")
    con.commit()
    print("\nlaunchpad | total | seen within 5 min of launch")
    for r in con.execute("SELECT launchpad, COUNT(*), SUM(seen_age_min <= 5) "
                         "FROM launches GROUP BY launchpad"):
        print("  ", r)

if __name__ == "__main__":
    main()
