import sqlite3, json
from datetime import datetime

CURVE = [5, 30, 60, 180, 360, 720, 1380]   # minutes after launch
con = sqlite3.connect("survival.db")

rows = con.execute("""
SELECT l.launchpad, l.created_at, s.last_trade_ts, s.vol_h24_usd, s.launchpad_details
FROM (SELECT token_address, launchpad, MIN(created_at) AS created_at
      FROM launches WHERE seen_age_min <= 12 GROUP BY token_address) l
JOIN snapshots s ON s.token_address = l.token_address
WHERE s.checkpoint = '24h' AND s.found = 1""").fetchall()

def lifespan_min(created, last):
    if not last:
        return 0.0
    c = datetime.fromisoformat(created.replace("Z", "+00:00")).timestamp()
    return max(0.0, (last - c) / 60)

def pct(n, d):
    return round(100 * n / d, 1) if d else None

by = {}
for r in rows:
    by.setdefault(r[0], []).append(r)

out = {}
print("% of launches still trading t minutes after launch")
print("pad     n   " + " ".join(f"{t:>6}" for t in CURVE))
for lp, g in sorted(by.items()):
    spans = sorted(lifespan_min(r[1], r[2]) for r in g)
    curve = {t: pct(sum(1 for s in spans if s >= t), len(g)) for t in CURVE}
    vols = [r[3] or 0 for r in g]
    grad = sum(1 for r in g if r[4] and json.loads(r[4]).get("completed"))
    out[lp] = {"n": len(g), "survival_pct": curve,
               "median_lifespan_min": round(spans[len(spans) // 2], 1),
               "vol24_ge_1k_pct": pct(sum(1 for v in vols if v >= 1000), len(g)),
               "vol24_ge_10k_pct": pct(sum(1 for v in vols if v >= 10000), len(g)),
               "graduated_pct": pct(grad, len(g))}
    print(f"{lp[:5]:5} {len(g):5} " + " ".join(f"{curve[t]:6}" for t in CURVE))

print("\npad   median_life_min  vol>=1k%  vol>=10k%  grad%")
for lp, o in out.items():
    print(f"{lp[:5]:5} {o['median_lifespan_min']:>14} {o['vol24_ge_1k_pct']:>9} "
          f"{o['vol24_ge_10k_pct']:>10} {o['graduated_pct']:>6}")

json.dump(out, open("report.json", "w"), indent=1)
print("\nsaved report.json")
