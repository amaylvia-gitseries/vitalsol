"""Adds a generated_at timestamp to report.json so the site can show how fresh it is."""
import datetime
import json
import os

PATH = "report.json"
if not os.path.exists(PATH):
    raise SystemExit("no report.json, nothing to stamp")

with open(PATH) as f:
    report = json.load(f)

report["generated_at"] = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

with open(PATH, "w") as f:
    json.dump(report, f, indent=1)
print("stamped", report["generated_at"])
