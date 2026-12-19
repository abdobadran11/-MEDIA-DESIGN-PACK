#!/usr/bin/env python3
"""Validate white-label instances and, optionally, a built deployment manifest.

Exit codes: 0 valid, 1 validation failure.
Usage:
  python3 tools/validate-white-label.py
  python3 tools/validate-white-label.py --dist dist
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_INSTANCES = ROOT / "white-label" / "instances"
SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,63}$")
NS_RE = re.compile(r"^[A-Za-z0-9_-]{1,48}$")
HEX_RE = re.compile(r"^#[0-9a-f]{6}$", re.I)
ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


def load_json(path: Path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception as exc:
        raise ValueError(f"invalid JSON in {path.relative_to(ROOT)}: {exc}") from exc


def validate_instance(cfg, index: int, seen: dict) -> list[str]:
    errs: list[str] = []
    where = f"instances[{index}]"
    if not isinstance(cfg, dict):
        return [f"{where}: object required"]

    def req(name):
        if name not in cfg or cfg[name] in (None, ""):
            errs.append(f"{where}: {name} required")

    req("slug"); req("name"); req("developer"); req("engine")
    req("colors"); req("storage"); req("serviceWorker"); req("rights")
    slug = str(cfg.get("slug", ""))
    if not SLUG_RE.match(slug):
        errs.append(f"{where}: invalid slug {slug!r}")
    if slug in seen.get("slugs", set()):
        errs.append(f"{where}: duplicate slug {slug!r}")
    seen.setdefault("slugs", set()).add(slug)

    ns = str((cfg.get("storage") or {}).get("namespace", ""))
    if not NS_RE.match(ns):
        errs.append(f"{where}: invalid storage.namespace {ns!r}")
    if ns in seen.get("namespaces", set()):
        errs.append(f"{where}: duplicate storage.namespace {ns!r}")
    seen.setdefault("namespaces", set()).add(ns)

    sw = cfg.get("serviceWorker") or {}
    cache_name = str(sw.get("cacheName", ""))
    cache_prefix = str(sw.get("cachePrefix", ""))
    if not cache_name or not cache_prefix:
        errs.append(f"{where}: serviceWorker.cacheName/cachePrefix required")
    if not cache_prefix.endswith("-"):
        errs.append(f"{where}: cachePrefix must end with '-'")
    if cache_name in seen.get("cacheNames", set()):
        errs.append(f"{where}: duplicate cacheName {cache_name!r}")
    if cache_prefix in seen.get("prefixes", set()):
        errs.append(f"{where}: duplicate cachePrefix {cache_prefix!r}")
    seen.setdefault("cacheNames", set()).add(cache_name)
    seen.setdefault("prefixes", set()).add(cache_prefix)

    colors = cfg.get("colors") or {}
    for key in ("primary", "accent"):
        if not HEX_RE.match(str(colors.get(key, ""))):
            errs.append(f"{where}: colors.{key} must be #rrggbb")
    if not colors.get("font"):
        errs.append(f"{where}: colors.font required")

    engine = cfg.get("engine") or {}
    if not engine.get("version"):
        errs.append(f"{where}: engine.version required")

    rights = cfg.get("rights") or {}
    if not rights.get("developer") or not rights.get("notice"):
        errs.append(f"{where}: rights.developer/rights.notice required")

    catalog = cfg.get("catalog") or {}
    for key in ("includeIds", "excludeIds"):
        vals = catalog.get(key)
        if vals is None:
            continue
        if not isinstance(vals, list) or not all(isinstance(v, str) and ID_RE.match(v) for v in vals):
            errs.append(f"{where}: catalog.{key} must be an array of safe ids")

    for key in ("logo", "icon"):
        value = cfg.get(key)
        if value:
            path = ROOT / "white-label" / str(value)
            if not path.exists():
                errs.append(f"{where}: {key} asset not found: {value}")
    return errs


def validate_dist(dist: Path, configs: list[dict], errs: list[str]) -> None:
    manifest_path = dist / "white-label-manifest.json"
    if not manifest_path.exists():
        errs.append(f"missing build manifest: {manifest_path.relative_to(ROOT)}")
        return
    manifest = load_json(manifest_path)
    builds = manifest.get("builds")
    if not isinstance(builds, list) or not builds:
        errs.append("build manifest has no builds")
        return
    by_slug = {str(b.get("slug")): b for b in builds if isinstance(b, dict)}
    if len(by_slug) != len(builds):
        errs.append("duplicate build slug in manifest")
    engine = manifest.get("engineSha256")
    if not engine:
        errs.append("build manifest missing engineSha256")
    seen_builds = set()
    for cfg in configs:
        slug = str(cfg.get("slug"))
        b = by_slug.get(slug)
        if not b:
            errs.append(f"build manifest missing deployment {slug!r}")
            continue
        if b.get("storageNamespace") != (cfg.get("storage") or {}).get("namespace"):
            errs.append(f"{slug}: storageNamespace mismatch")
        if b.get("cacheName") != (cfg.get("serviceWorker") or {}).get("cacheName"):
            errs.append(f"{slug}: cacheName mismatch")
        if b.get("cachePrefix") != (cfg.get("serviceWorker") or {}).get("cachePrefix"):
            errs.append(f"{slug}: cachePrefix mismatch")
        if engine and b.get("engineSha256") != engine:
            errs.append(f"{slug}: engineSha256 mismatch")
        bid = str(b.get("buildId") or "")
        if not bid or bid in seen_builds:
            errs.append(f"{slug}: missing/duplicate buildId")
        seen_builds.add(bid)
        cat = b.get("catalog") or {}
        if not isinstance(cat.get("recordCount"), int) or cat["recordCount"] <= 0:
            errs.append(f"{slug}: catalog.recordCount must be positive")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--instances", default=str(DEFAULT_INSTANCES))
    ap.add_argument("--dist", default=None)
    args = ap.parse_args()
    inst = Path(args.instances)
    if not inst.is_dir():
        print(f"instances directory not found: {inst}", file=sys.stderr)
        return 1
    configs = []
    for path in sorted(inst.glob("*.json")):
        try:
            configs.append(load_json(path))
        except ValueError as exc:
            print(exc, file=sys.stderr)
            return 1
    if not configs:
        print("no instances found", file=sys.stderr)
        return 1
    seen: dict = {}
    errs: list[str] = []
    for i, cfg in enumerate(configs):
        errs.extend(validate_instance(cfg, i, seen))
    if args.dist:
        validate_dist(Path(args.dist), configs, errs)
    if errs:
        for e in errs:
            print(f"ERROR: {e}", file=sys.stderr)
        return 1
    print(f"OK: {len(configs)} white-label instance(s) valid" + (f" + build manifest {args.dist}" if args.dist else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main())