#!/usr/bin/env bash
# Run all 13 V4/V5 suites, continue past failures, and aggregate JSON evidence.
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

PYTHON="${PYTHON:-python3}"
PORT="${PORT:-8765}"
RESULTS="$ROOT/tests/results"
LOGS="$RESULTS/logs"
START_EPOCH="$(date +%s)"
CLEAN_RESULTS="${CLEAN_RESULTS:-$([[ "${CI:-false}" == "true" ]] && echo 1 || echo 0)}"
PREV="$(mktemp -d)"
BASELINE="$(mktemp)"
cleanup() {
  if [ -n "${SERVER_PID:-}" ]; then kill "$SERVER_PID" 2>/dev/null || true; fi
  rm -rf "$PREV"
  rm -f "$BASELINE"
}
trap cleanup EXIT
mkdir -p "$LOGS"

# In CI, discard any result JSON from a previous run before executing. A suite
# that dies before writing its JSON must then be reported missing, not pass on
# stale evidence. Locally, keep evidence but verify each result was rewritten
# after this process started (see SUMMARY aggregation below).
if [ "$CLEAN_RESULTS" = "1" ]; then
  find "$RESULTS" -maxdepth 1 -type f -name '*.json' ! -name 'SUMMARY.json' -exec mv {} "$PREV/" \;
fi
rm -rf "$LOGS"
mkdir -p "$LOGS"
if [ "$CLEAN_RESULTS" != "1" ]; then
  find "$RESULTS" -maxdepth 1 -type f -name '*.json' ! -name 'SUMMARY.json' -print0 2>/dev/null |
    xargs -0 -r sha256sum >"$BASELINE" || true
fi

echo "== build =="
if ! "$PYTHON" tools/build-white-label.py >"$LOGS/build.log" 2>&1; then
  echo "BUILD FAILED"
  tail -80 "$LOGS/build.log"
  exit 1
fi

echo "== validate white-label build =="
if ! "$PYTHON" tools/validate-white-label.py --dist dist >"$LOGS/validate.log" 2>&1; then
  echo "VALIDATE FAILED"
  tail -80 "$LOGS/validate.log"
  exit 1
fi

python3 -m http.server "$PORT" >"$LOGS/server.log" 2>&1 &
SERVER_PID=$!
sleep 1

SUITES=(white-label v41 v411 v42 v43 v431 v44 v45 v46 v47 v48 v49 v50)
FAILED=0
for suite in "${SUITES[@]}"; do
  echo "== suite: $suite =="
  if NODE_PATH="$ROOT/tests/node_modules" node "tests/run-${suite}.js" >"$LOGS/${suite}.log" 2>&1; then
    echo "PASS $suite"
  else
    echo "FAIL $suite"
    tail -60 "$LOGS/${suite}.log"
    FAILED=1
  fi
done

export START_EPOCH BASELINE CLEAN_RESULTS
ROOT="$ROOT" python3 - <<'PY'
import hashlib
import json
import os
import subprocess
from datetime import datetime, timezone

root = os.environ.get('ROOT') or os.getcwd()
start_epoch = int(os.environ.get('START_EPOCH', '0'))
baseline = {}
baseline_path = os.environ.get('BASELINE', '')
if baseline_path and os.path.exists(baseline_path):
    with open(baseline_path, encoding='utf-8') as fh:
        for line in fh:
            parts = line.rstrip('\n').split(None, 1)
            if len(parts) == 2:
                baseline[os.path.basename(parts[1].strip())] = parts[0]
order = ["white-label", "v41", "v411", "v42", "v43", "v431", "v44", "v45", "v46", "v47", "v48", "v49", "v50"]
result_files = {
    "white-label": "WHITE-LABEL.json",
    "v41": "V4.1.json",
    "v411": "V4.1.1.json",
    "v42": "V4.2.json",
    "v43": "V4.3.json",
    "v431": "V4.3.1.json",
    "v44": "V4.4.json",
    "v45": "V4.5.json",
    "v46": "V4.6.json",
    "v47": "V4.7.json",
    "v48": "V4.8.json",
    "v49": "V4.9.json",
    "v50": "V5.0.json",
}
suites = []
for name in order:
    path = os.path.join(root, "tests", "results", result_files[name])
    if not os.path.exists(path):
        suites.append({"suite": name, "status": "missing", "total": 0, "passed": 0, "failed": 0})
        continue
    with open(path, encoding="utf-8") as fh:
        data = json.load(fh)
    total = int(data.get("total", len(data.get("results", []))))
    passed = int(data.get("passed", sum(1 for r in data.get("results", []) if r.get("status") == "pass")))
    failed = int(data.get("failed", total - passed))
    stale = False
    if not os.path.exists(path):
        stale = True
    else:
        rel = os.path.basename(path)
        if os.path.getmtime(path) < start_epoch - 2:
            stale = True
        with open(path, "rb") as fh:
            digest = hashlib.sha256(fh.read()).hexdigest()
        if baseline and baseline.get(rel) == digest:
            stale = True
    suites.append({
        "suite": name,
        "status": "pass" if total > 0 and failed == 0 and not stale else "fail",
        "total": total,
        "passed": passed,
        "failed": failed,
        "stale": stale,
        "log": f"tests/results/logs/{name}.log",
    })

passed = sum(1 for s in suites if s["status"] == "pass")
failed = sum(1 for s in suites if s["status"] != "pass")
try:
    commit = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=root, text=True).strip()
except Exception:
    commit = "unknown"
summary = {
    "generatedAt": datetime.now(timezone.utc).isoformat(),
    "commit": commit,
    "suites": suites,
    "passed": passed,
    "failed": failed,
    "ok": failed == 0,
}
with open(os.path.join(root, "tests", "results", "SUMMARY.json"), "w", encoding="utf-8") as fh:
    json.dump(summary, fh, ensure_ascii=False, indent=2)
print(json.dumps(summary, ensure_ascii=False, indent=2))
raise SystemExit(0 if summary["ok"] else 1)
PY