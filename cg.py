import os, sys, time, requests

BASE = "https://pro-api.coingecko.com/api/v3"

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
    for attempt in range(5):
        r = requests.get(BASE + path, headers=HEADERS, params=params, timeout=30)
        if r.status_code == 429 or r.status_code >= 500:
            time.sleep(2 ** attempt)
            continue
        r.raise_for_status()
        return r.json()
    r.raise_for_status()
