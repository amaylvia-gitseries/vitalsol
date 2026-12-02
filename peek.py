import sqlite3
from datetime import datetime
con = sqlite3.connect("survival.db")

print("launchpad | total | clean (seen within 5 min)")
for r in con.execute("SELECT launchpad, COUNT(*), SUM(seen_age_min<=5) "
                     "FROM launches GROUP BY launchpad"):
    print("  ", r)

print("\nprobe tokens:")
q = """SELECT l.launchpad, substr(s.token_address,1,6), l.birth_fdv_usd,
              s.fdv_usd, s.last_trade_ts, s.taken_at
       FROM snapshots s JOIN launches l ON l.token_address = s.token_address
       WHERE s.checkpoint='probe' GROUP BY s.token_address"""
for lp, tok, bfdv, fdv, lt, taken in con.execute(q):
    t = datetime.fromisoformat(taken).timestamp()
    since = round((t - lt) / 60, 1) if lt else None
    print(f"  {lp} {tok} birth_fdv={bfdv} now_fdv={fdv} last_trade={since}min ago")

print("\nsnapshots by checkpoint:")
for r in con.execute("SELECT checkpoint, COUNT(*), SUM(found) FROM snapshots "
                     "GROUP BY checkpoint"):
    print("  ", r)
