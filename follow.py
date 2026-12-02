import sys, json, time
from datetime import datetime, timezone
from cg import get
from collect import open_db, parse_ts, num

CHECKPOINTS = {"1h": 60, "6h": 360, "24h": 1440, "72h": 4320, "7d": 10080}
BATCH = 50

def ensure_tables(con):
    con.execute("""CREATE TABLE IF NOT EXISTS snapshots (
        token_address TEXT, checkpoint TEXT, taken_at TEXT, age_min REAL,
        found INTEGER, price_usd REAL, fdv_usd REAL, reserve_usd REAL,
        vol_h24_usd REAL, last_trade_ts REAL, launchpad_details TEXT,
        PRIMARY KEY (token_address, checkpoint))""")

def fetch(addresses):
    out = {}
    for i in range(0, len(addresses), BATCH):
        chunk = addresses[i:i + BATCH]
        d = get("/onchain/networks/solana/tokens/multi/" + ",".join(chunk),
                include_inactive_source="true")
        for t in d.get("data", []):
            a = t.get("attributes", {})
            addr = a.get("address") or t["id"].split("_", 1)[1]
            out[addr] = a
        time.sleep(0.3)
    return out

def snapshot(con, tokens, checkpoint, now):
    data = fetch([t[0] for t in tokens])
    for addr, created in tokens:
        a = data.get(addr)
        age = round((now - parse_ts(created)).total_seconds() / 60, 1)
        lp = a.get("launchpad_details") if a else None
        con.execute(
            "INSERT OR REPLACE INTO snapshots VALUES (?,?,?,?,?,?,?,?,?,?,?)",
            (addr, checkpoint, now.isoformat(), age, 1 if a else 0,
             num(a.get("price_usd")) if a else None,
             num(a.get("fdv_usd")) if a else None,
             num(a.get("total_reserve_in_usd")) if a else None,
             num((a.get("volume_usd") or {}).get("h24")) if a else None,
             num(a.get("last_trade_timestamp")) if a else None,
             json.dumps(lp) if lp is not None else None))

def main():
    con = open_db()
    ensure_tables(con)
    now = datetime.now(timezone.utc)

    if len(sys.argv) > 1 and sys.argv[1] == "probe":
        con.execute("DELETE FROM snapshots WHERE checkpoint='probe'")
        rows = []
        for lp in ("pump-fun", "meteora-dbc", "raydium-launchlab"):
            rows += con.execute(
                "SELECT token_address, created_at FROM launches "
                "WHERE launchpad=? ORDER BY created_at DESC LIMIT 2", (lp,)).fetchall()
        snapshot(con, rows, "probe", now)
        con.commit()
        for r in con.execute(
                "SELECT token_address, found, age_min, price_usd, reserve_usd, "
                "vol_h24_usd, launchpad_details FROM snapshots WHERE checkpoint='probe'"):
            print(r[0][:6], "found:", r[1], "age:", r[2], "price:", r[3],
                  "reserve:", r[4], "vol24:", r[5])
            print("   launchpad_details:", r[6])
        return

    existing = set(con.execute("SELECT token_address, checkpoint FROM snapshots"))
    launches = con.execute(
        "SELECT token_address, MIN(created_at) FROM launches "
        "WHERE seen_age_min <= 12 GROUP BY token_address").fetchall()
    for cp, m in CHECKPOINTS.items():
        due = [(a, c) for a, c in launches
               if m <= (now - parse_ts(c)).total_seconds() / 60 <= m * 1.5
               and (a, cp) not in existing]
        if due:
            snapshot(con, due, cp, now)
            con.commit()
        print(f"{cp}: snapshotted {len(due)}")
    print("\ncheckpoint | rows | found")
    for r in con.execute("SELECT checkpoint, COUNT(*), SUM(found) FROM snapshots "
                         "WHERE checkpoint != 'probe' GROUP BY checkpoint"):
        print("  ", r)

if __name__ == "__main__":
    main()
