import os, sys, time, requests

BASE = "https://pro-api.coingecko.com/api/v3"
RETRY = {408, 425, 429, 500, 502, 503, 504}

def _load_key():
    key = os.environ.get("COINGECKO_API_KEY")
    if key:
        return key
    if os.path.exists(".env"):
        for line in open(".env"):
            if line.startswith("COINGECKO_API_KEY="):
                return line.split("=", 1)[1].strip().strip("\"'")
    sys.exit("COINGECKO_API_KEY not found. Put it in a .env file here.")

HEADERS = {"x-cg-pro-api-key": _load_key(), "accept": "application/json"}

def get(path, **params):
    last = None
    for attempt in range(5):
        try:
            r = requests.get(BASE + path, headers=HEADERS, params=params, timeout=30)
        except (requests.ConnectionError, requests.Timeout) as e:
            last = e
            time.sleep(2 ** attempt)
            continue
        if r.status_code in RETRY:
            last = r
            time.sleep(2 ** attempt)
            continue
        r.raise_for_status()
        return r.json()
    if isinstance(last, requests.Response):
        last.raise_for_status()
    raise last

def safe_get(path, **params):
    try:
        return get(path, **params)
    except Exception as e:
        print("WARN: request failed:", type(e).__name__, str(e)[:100])
        return {}
