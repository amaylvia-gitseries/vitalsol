# Vitalsol

**How long does a Solana launch live?**

Thousands of tokens launch on Solana launchpads every day, and the ones people talk about are the survivors. Vitalsol follows launches from their first minutes, so the ones that died are counted too. It shows how many launches were still trading after 5 minutes, an hour, and a day, for Pump.fun, Meteora DBC and Raydium LaunchLab.

- **Live site:** https://amaylvia-gitseries.github.io/vitalsol/
- **Demo video:** _add link here_
- **Track:** Long Tail: Analytics, Data & Media with CoinGecko Data

## Who it is for

Traders deciding whether to touch a brand-new launch, and bot builders who need base rates. Pick a launchpad and how long a token has been trading, and Vitalsol answers in plain words: out of 100 similar launches, how many were still trading later. Every answer has a "Show the math" panel, and bots can read the same numbers from a public JSON file.

![Overview](screenshots/overview.png)

## What the data says

Numbers as of 10 December 2026, from 40,479 launches followed since 5 December. The live site is always current.

| Launchpad | Launches followed | Half stop trading within | Still trading after 5 min | After 1 hour | After 23 hours |
|---|---|---|---|---|---|
| Pump.fun | 32,039 | 2.3 minutes | 42.0% | 21.2% | 2.6% |
| Meteora DBC | 6,940 | 30.5 minutes | 77.4% | 28.2% | 1.0% |
| Raydium LaunchLab | 1,500 | 5.0 minutes | 52.6% | 30.6% | 4.2% |

![Survival chart](screenshots/chart.png)

## How the CoinGecko API is used

CoinGecko's onchain API is the only source of launch and trading data.

- `GET /onchain/pools/megafilter` lists the newest Solana pools on each launchpad (`networks=solana`, `dexes=pump-fun`, `meteora-dbc`, `raydium-launchlab`, `sort=pool_created_at_desc`). A launch is recorded the first time we see it, and only launches first seen within 12 minutes of creation join the count.
- `GET /onchain/networks/solana/tokens/multi/{addresses}` follows each launch at 1 hour, 6 hours, 24 hours, 72 hours and 7 days (up to 50 tokens per call). It returns the last trade time, 24-hour volume and the launchpad details used for the graduation figure.

Data by [CoinGecko API](https://www.coingecko.com/en/api). The attribution appears on every page of the site.

## How Solana is used

- Every launch is a token created on a Solana launchpad, read from Solana onchain data.
- `authority.py` reads each token's mint account straight from a Solana RPC node (`getMultipleAccounts`, `jsonParsed`) and checks whether a mint authority or freeze authority is still set. In the 9,733 tokens we checked, none had either one active: 7,884 from Pump.fun, 1,522 from Meteora DBC and 327 from Raydium LaunchLab.

## How it works

1. **Catch launches at birth.** About every ten minutes the collector lists the newest pools and saves each new token with its first numbers.
2. **Follow them forward.** At each checkpoint the token is looked up again and its last trade time is stored.
3. **Measure the lifespan.** Lifespan is the time from creation to last trade. A launch counts as still trading after a given time if its last trade came at least that long after creation. Price, market cap and liquidity are not used, because a token nobody trades keeps its starting curve price.

The full method, including limits, is on the site's "How it works" page.

## Run it yourself

You need Python 3 and a CoinGecko API key.

```bash
pip install requests
cp .env.example .env          # then put your key in .env
python collect.py             # find new launches
python follow.py              # take follow-up snapshots
python analyze2.py            # writes report.json
python stamp.py               # adds a generated_at time to report.json
python authority.py           # optional: Solana mint and freeze authority check
```

The site is plain HTML, CSS and JavaScript in `docs/`. To view it locally, run `python -m http.server` inside `docs/`. It loads `report.json` from the `data` branch and falls back to a bundled snapshot.

### Running it on a schedule

`.github/workflows/collect.yml` runs the collector, the follower and the analysis, then saves `survival.db` and `report.json` on the `data` branch. Add your key as a repository secret named `COINGECKO_API_KEY`. GitHub's own schedule is unreliable on new repositories, so an external scheduler (cron-job.org) triggers the workflow every ten minutes.

## Limits

- Pump.fun tokens appear faster than a ten-minute pass can read, so its numbers come from a sample of the newest launches in each pass. Launches are chosen by when they were created, never by how they did.
- The window is short. Collection began on 5 December 2026.
- We rely on CoinGecko's view of each token's trades, and tokens CoinGecko cannot return at a checkpoint are left out.
- Meteora DBC lets each project set its own curve, so its completion rate is not comparable with the other two launchpads.
- Vitalsol describes past launches. It cannot tell you what a particular token will do and is not financial advice.

## Layout

| Path | What it is |
|---|---|
| `cg.py` | CoinGecko API helper with retries |
| `collect.py` | Finds new launches |
| `follow.py` | Follow-up snapshots at each checkpoint |
| `analyze2.py` | Builds `report.json` |
| `stamp.py` | Adds `generated_at` to `report.json` |
| `authority.py` | Solana mint and freeze authority check |
| `docs/` | The website |
| `.github/workflows/collect.yml` | Scheduled collection |

## Built during the hackathon

Started on 5 December 2026 for the CoinGecko API and Superteam Long Tail hackathon. Never commit API keys: `.env` is ignored by git.
