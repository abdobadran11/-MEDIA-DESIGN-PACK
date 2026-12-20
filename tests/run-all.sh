#!/usr/bin/env bash
# Run all 13 V4/V5 suites, continue past failures, and aggregate JSON evidence.
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

PYTHON="${PYTHON:-python3}"
PORT="${PORT:-8765}"
RESULTS="$ROOT/tests/results"
LOGS="$RESULTS/logs"
mkdir -p "$LOGS"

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
trap 'kill "$SERVER_PID" 2>/dev/null || true' EXIT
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

ROOT="$ROOT" python3 - <<'PY'
import json
import os
import subprocess
from datetime import datetime, timezone

root = os.environ.get('ROOT') or os.getcwd()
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
    suites.append({
        "suite": name,
        "status": "pass" if total > 0 and failed == 0 else "fail",
        "total": total,
        "passed": passed,
        "failed": failed,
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