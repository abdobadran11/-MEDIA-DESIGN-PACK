#!/usr/bin/env python3
"""Write the aggregated suite result to the GitHub step summary (and stdout)."""
import json
import os
import sys
from datetime import datetime, timezone

path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "tests", "results", "SUMMARY.json")
if not os.path.exists(path):
    print("SUMMARY.json missing; run tests/run-all.sh first", file=sys.stderr)
    raise SystemExit(2)

with open(path, encoding="utf-8") as fh:
    data = json.load(fh)

lines = [
    "## V5.0 RC Hardening — 13 suites",
    "",
    f"- commit: `{data.get('commit', 'unknown')}`",
    f"- generated: {data.get('generatedAt', 'unknown')}",
    f"- result: **{'PASS' if data.get('ok') else 'FAIL'}** ({data.get('passed', 0)} passed / {data.get('failed', 0)} suites failed)",
    "",
    "| Suite | Status | Passed / Total |",
    "| --- | --- | --- |",
]
for suite in data.get("suites", []):
    lines.append(
        f"| {suite['suite']} | {suite['status']} | {suite.get('passed', 0)} / {suite.get('total', 0)} |"
    )

text = "\n".join(lines) + "\n"
print(text)
target = os.environ.get("GITHUB_STEP_SUMMARY")
if target:
    with open(target, "a", encoding="utf-8") as fh:
        fh.write(text)
raise SystemExit(0 if data.get("ok") else 1)