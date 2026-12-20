#!/usr/bin/env python3
"""Build independent white-label deployments from one shared engine.

Usage:
  python3 tools/build-white-label.py [--dist dist]

Each white-label/instances/*.json is a deployment settings file. The script
copies the unmodified studio engine, generates a per-deployment manifest/icons
and a runtime config, and writes an engine manifest so builds can prove they
share the same engine. It does not edit studio/js or studio/index.html.
"""
from __future__ import annotations

import argparse
import base64
import gzip
import hashlib
import html
import json
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
STUDIO = ROOT / "studio"
INSTANCES = ROOT / "white-label" / "instances"
ASSETS_SRC = ROOT / "white-label" / "assets"
DEFAULT_DIST = ROOT / "dist"

SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,63}$")
NS_RE = re.compile(r"^[A-Za-z0-9_-]{1,48}$")
HEX_RE = re.compile(r"^#[0-9a-f]{6}$", re.I)


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def load_configs() -> list[dict]:
    if not INSTANCES.is_dir():
        raise SystemExit(f"missing instances directory: {INSTANCES}")
    configs = []
    for path in sorted(INSTANCES.glob("*.json")):
        try:
            cfg = json.loads(path.read_text(encoding="utf-8"))
        except Exception as exc:
            raise SystemExit(f"{path.name}: invalid JSON: {exc}") from exc
        cfg["_source"] = path.name
        configs.append(cfg)
    if not configs:
        raise SystemExit("no white-label instances found")
    return configs


def validate(configs: list[dict]) -> None:
    seen: dict[str, str] = {}

    def require_unique(kind: str, value: str) -> None:
        marker = f"{kind}:{value}"
        if marker in seen:
            raise SystemExit(f"duplicate {kind} {value!r}: {seen[marker]}")
        seen[marker] = f"{kind}:{value}"

    for cfg in configs:
        name = cfg.get("_source", "config")
        slug = str(cfg.get("slug", ""))
        if not SLUG_RE.fullmatch(slug):
            raise SystemExit(f"{name}: invalid slug {slug!r}")
        if not str(cfg.get("name", "")).strip():
            raise SystemExit(f"{name}: name is required")
        if not str((cfg.get("engine") or {}).get("version", "")).strip():
            raise SystemExit(f"{name}: engine.version is required")
        if not str((cfg.get("colors") or {}).get("font", "")).strip():
            raise SystemExit(f"{name}: colors.font is required")
        rights = cfg.get("rights") or {}
        if not str(rights.get("developer", "")).strip():
            raise SystemExit(f"{name}: rights.developer is required")
        if not str(rights.get("notice", "")).strip():
            raise SystemExit(f"{name}: rights.notice is required")
        colors = cfg.get("colors") or {}
        for key in ("primary", "accent"):
            if not HEX_RE.fullmatch(str(colors.get(key, ""))):
                raise SystemExit(f"{name}: colors.{key} must be #rrggbb")
        ns = str((cfg.get("storage") or {}).get("namespace", ""))
        if not NS_RE.fullmatch(ns):
            raise SystemExit(f"{name}: invalid storage.namespace {ns!r}")
        sw = cfg.get("serviceWorker") or {}
        if not str(sw.get("cacheName", "")).strip():
            raise SystemExit(f"{name}: serviceWorker.cacheName is required")
        if not str(sw.get("cachePrefix", "")).strip():
            raise SystemExit(f"{name}: serviceWorker.cachePrefix is required")
        if not str(sw.get("cachePrefix", "")).endswith("-"):
            raise SystemExit(f"{name}: serviceWorker.cachePrefix must end with -")
        catalog = cfg.get("catalog") or {}
        for key in ("includeIds", "excludeIds"):
            if key in catalog and not isinstance(catalog[key], list):
                raise SystemExit(f"{name}: catalog.{key} must be an array")
        if isinstance(catalog.get("includeIds"), list) and not catalog["includeIds"]:
            raise SystemExit(f"{name}: catalog.includeIds must not be empty (use omit it for all templates)")
        logo = cfg.get("logo")
        if logo and not str(logo).startswith(("http://", "https://", "data:")) and not str(logo).startswith("assets/"):
            raise SystemExit(f"{name}: logo must be an URL, data URI, or an assets/ path")
        if logo and str(logo).startswith("assets/"):
            if not (ASSETS_SRC / str(logo)[len("assets/"):]).is_file():
                raise SystemExit(f"{name}: logo asset not found: white-label/{logo}")
        icon = cfg.get("icon")
        if icon and icon not in ("auto", "base") and not str(icon).startswith(("http://", "https://", "data:")):
            if not (ASSETS_SRC / str(icon)[len("assets/"):] if str(icon).startswith("assets/") else ASSETS_SRC / str(icon)).is_file():
                raise SystemExit(f"{name}: icon asset not found: white-label/{icon}")
        require_unique("slug", slug)
        require_unique("namespace", ns)
        require_unique("cacheName", str(sw["cacheName"]))
        require_unique("cachePrefix", str(sw["cachePrefix"]))


def engine_digest() -> str:
    """Hash engine code/assets that must stay identical across white-label builds."""
    paths: list[Path] = []
    for rel in ("index.html", "css/studio.css", "sw.js"):
        paths.append(STUDIO / rel)
    js_dir = STUDIO / "js"
    if js_dir.is_dir():
        paths.extend(sorted(js_dir.glob("*.js")))
    fonts = STUDIO / "fonts"
    if fonts.is_dir():
        paths.extend(sorted(p for p in fonts.rglob("*") if p.is_file()))
    missing = [p for p in paths if not p.is_file()]
    if missing:
        raise SystemExit("engine files missing: " + ", ".join(str(p.relative_to(ROOT)) for p in missing))
    h = hashlib.sha256()
    for path in sorted(paths, key=lambda p: str(p.relative_to(ROOT))):
        h.update(str(path.relative_to(ROOT)).encode("utf-8"))
        h.update(b"\0")
        h.update(path.read_bytes())
    return h.hexdigest()


def font(size: int):
    try:
        from PIL import ImageFont

        for candidate in (
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        ):
            if Path(candidate).is_file():
                return ImageFont.truetype(candidate, size)
        return ImageFont.load_default()
    except Exception:
        return None


def generate_icons(out_dir: Path, cfg: dict, icon_path: Path | None) -> None:
    from PIL import Image, ImageDraw

    out_dir.mkdir(parents=True, exist_ok=True)
    primary = cfg["colors"]["primary"]
    accent = cfg["colors"]["accent"]
    initials = str(cfg.get("brandInitials") or "MS")[:2]

    def make_font(size: int):
        f = font(size)
        if f is not None:
            return f
        return ImageFont.load_default()

    def render(size: int, maskable: bool) -> Image.Image:
        if icon_path is not None:
            src = Image.open(icon_path).convert("RGBA")
            if maskable:
                # Keep the supplied mark inside the central safe zone.
                pad = max(8, int(size * 0.12))
                canvas = Image.new("RGBA", (size, size), primary)
                canvas.paste(src.resize((max(1, size - pad * 2), max(1, size - pad * 2))), (pad, pad), src.resize((max(1, size - pad * 2), max(1, size - pad * 2))))
                return canvas
            return src.resize((size, size), Image.Resampling.LANCZOS).convert("RGBA")
        canvas = Image.new("RGBA", (size, size), primary)
        d = ImageDraw.Draw(canvas)
        d.rounded_rectangle((int(size * 0.06), int(size * 0.06), int(size * 0.94), int(size * 0.94)), radius=int(size * 0.18), fill=primary, outline=accent, width=max(2, int(size * 0.025)))
        txt = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        td = ImageDraw.Draw(txt)
        f = make_font(max(12, int(size * (0.30 if not maskable else 0.24))))
        bbox = td.textbbox((0, 0), initials, font=f)
        tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
        td.text(((size - tw) / 2 - bbox[0], (size - th) / 2 - bbox[1]), initials, font=f, fill="#ffffff")
        canvas = Image.alpha_composite(canvas, txt)
        return canvas

    render(512, False).save(out_dir / "icon-512.png")
    render(192, False).save(out_dir / "icon-192.png")
    render(512, True).save(out_dir / "maskable-512.png")

    svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="{json.dumps(cfg.get('name', 'MEDIA STUDIO OS'), ensure_ascii=False)}">
  <rect width="512" height="512" rx="96" fill="{primary}"/>
  <rect x="28" y="28" width="456" height="456" rx="72" fill="none" stroke="{accent}" stroke-width="12"/>
  <text x="256" y="300" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="190" font-weight="700" fill="#ffffff">{initials}</text>
</svg>
'''
    (out_dir / "icon.svg").write_text(svg, encoding="utf-8")


def read_source_catalog() -> tuple[dict, list[str]]:
    """Read the canonical catalog without copying it into every deployment."""
    parts_path = ROOT / "parts.json"
    if not parts_path.is_file():
        raise SystemExit("missing parts.json")
    parts = json.loads(parts_path.read_text(encoding="utf-8"))
    chunks = []
    for rel in parts:
        path = ROOT / rel
        if not path.is_file():
            raise SystemExit(f"missing catalog part: {rel}")
        chunks.append(base64.b64decode(path.read_text(encoding="utf-8").strip()))
    try:
        pack = json.loads(gzip.decompress(b"".join(chunks)))
    except Exception as exc:
        raise SystemExit(f"invalid catalog pack: {exc}") from exc
    if not isinstance(pack.get("records"), list):
        raise SystemExit("catalog pack has no records array")
    return pack, parts


def filter_catalog(cfg: dict, pack: dict) -> tuple[dict, dict]:
    """Build a deployment-specific catalog: only selected records/assets.

    The studio runtime ignores pack.extra for rendering, so the extra tree is
    reduced to its license file. This prevents an institution's logos/frames/
    report templates from shipping inside another deployment.
    """
    catalog_cfg = cfg.get("catalog") or {}
    include = catalog_cfg.get("includeIds")
    exclude = catalog_cfg.get("excludeIds") or []
    source_ids = {str(r.get("id")) for r in pack["records"]}

    if include is not None:
        missing = [str(x) for x in include if str(x) not in source_ids]
        if missing:
            raise SystemExit(f"{cfg.get('_source', 'config')}: catalog.includeIds not found: {', '.join(missing)}")
        selected = [r for r in pack["records"] if str(r.get("id")) in {str(x) for x in include}]
    else:
        selected = list(pack["records"])

    excluded = {str(x) for x in exclude}
    if excluded:
        selected = [r for r in selected if str(r.get("id")) not in excluded]

    assets = pack.get("assets") or {}
    used_assets = set()
    for record in selected:
        for field in ("svg", "png", "pdf"):
            text = record.get(field) or ""
            if not isinstance(text, str):
                continue
            for key in assets:
                if key in text:
                    used_assets.add(key)

    filtered_extra = {}
    extra = pack.get("extra") or {}
    if isinstance(extra, dict):
        if "الخطوط/LICENSE.txt" in extra:
            filtered_extra["الخطوط/LICENSE.txt"] = extra["الخطوط/LICENSE.txt"]

    filtered = {
        "records": selected,
        "assets": {k: assets[k] for k in sorted(used_assets)},
        "fontCSS": pack.get("fontCSS", ""),
        "extra": filtered_extra,
    }
    manifest = {
        "includeIds": None if include is None else [str(x) for x in include],
        "excludeIds": [str(x) for x in exclude],
        "recordCount": len(selected),
        "recordIds": [str(r.get("id")) for r in selected],
        "assetKeys": sorted(used_assets),
        "extraKeys": sorted(filtered_extra),
    }
    return filtered, manifest


def write_catalog_pack(out_root: Path, pack: dict, part_count: int = 37) -> None:
    """Re-encode the filtered catalog as the same parts.json format."""
    raw = gzip.compress(
        json.dumps(pack, ensure_ascii=False, separators=(",", ":")).encode("utf-8"),
        compresslevel=9,
    )
    encoded = base64.b64encode(raw).decode("ascii")
    pack_dir = out_root / "pack"
    if pack_dir.exists():
        shutil.rmtree(pack_dir)
    pack_dir.mkdir(parents=True)
    if len(encoded) <= part_count:
        chunks = [encoded] + [""] * (part_count - 1)
    else:
        size = max(1, (len(encoded) + part_count - 1) // part_count)
        chunks = [encoded[i:i + size] for i in range(0, len(encoded), size)]
        while len(chunks) < part_count:
            chunks.append("")
    (out_root / "parts.json").write_text(
        json.dumps([f"pack/part-{i:03d}.txt" for i in range(part_count)], ensure_ascii=False, indent=1) + "\n",
        encoding="utf-8",
    )
    for i, chunk in enumerate(chunks[:part_count]):
        (pack_dir / f"part-{i:03d}.txt").write_text(chunk, encoding="ascii")


def build_instance(cfg: dict, dist: Path, engine_hash: str) -> dict:
    slug = cfg["slug"]
    out = dist / slug
    if out.exists():
        shutil.rmtree(out)
    (out / "studio").mkdir(parents=True)
    shutil.copytree(STUDIO, out / "studio", dirs_exist_ok=True)

    if ASSETS_SRC.is_dir():
        shutil.copytree(ASSETS_SRC, out / "studio" / "assets", dirs_exist_ok=True)

    if (ROOT / "preview.jpg").is_file():
        shutil.copy2(ROOT / "preview.jpg", out / "preview.jpg")

    # Build a deployment-specific catalog instead of shipping the full pack to
    # every institution: selected records, only assets they reference, and no
    # institution-specific extra tree (the runtime does not use it).
    source_pack, _ = read_source_catalog()
    filtered_pack, catalog_manifest = filter_catalog(cfg, source_pack)
    write_catalog_pack(out, filtered_pack)
    (out / "catalog-manifest.json").write_text(
        json.dumps(catalog_manifest, ensure_ascii=False, indent=1) + "\n",
        encoding="utf-8",
    )

    config = json.loads(json.dumps(cfg, ensure_ascii=False))
    # Remove build helper key before writing runtime settings.
    config.pop("_source", None)
    config["strictConfig"] = True
    # Built deployments live under /<slug>/ and fetch the catalog one level up.
    # Allow that parent prefix only for builds, never for the default /studio app.
    config.setdefault("serviceWorker", {})["parentAssets"] = True

    # Stable build id: engine + all settings except the SW query version.
    settings = json.loads(json.dumps(config, ensure_ascii=False, sort_keys=True))
    settings.get("serviceWorker", {}).pop("scriptVersion", None)
    seed = engine_hash + json.dumps(settings, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    build_id = sha256_bytes(seed.encode("utf-8"))[:20]
    config.setdefault("serviceWorker", {})["scriptVersion"] = build_id
    config_bytes = json.dumps(config, ensure_ascii=False, indent=2) + "\n"
    (out / "studio" / "white-label.config.json").write_text(config_bytes, encoding="utf-8")

    # Manifest is deployment metadata; it cannot be changed at runtime before install.
    manifest = {
        "name": cfg["name"],
        "short_name": cfg.get("shortName") or cfg["name"],
        "description": cfg.get("description") or "",
        "id": "./",
        "start_url": "./index.html",
        "scope": "./",
        "display": "standalone",
        "orientation": "any",
        "lang": cfg.get("lang", "ar"),
        "dir": cfg.get("dir", "rtl"),
        "theme_color": cfg["colors"]["primary"],
        "background_color": "#ffffff",
        "categories": ["productivity", "design", "media"],
        "icons": [
            {"src": "icons/icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any"},
            {"src": "icons/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any"},
            {"src": "icons/maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable"}
        ]
    }
    (out / "studio" / "manifest.webmanifest").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )

    icon_cfg = cfg.get("icon") or "auto"
    icon_path = None
    if icon_cfg == "base":
        icon_path = None  # copied default icons are used
    elif icon_cfg not in ("auto", None):
        icon_path = ASSETS_SRC / (str(icon_cfg)[len("assets/"):] if str(icon_cfg).startswith("assets/") else str(icon_cfg))
    if icon_path is None and icon_cfg != "base":
        generate_icons(out / "studio" / "icons", config, None)
    elif icon_path is not None:
        generate_icons(out / "studio" / "icons", config, icon_path)

    config_sha = sha256_bytes(config_bytes.encode("utf-8"))
    engine_manifest = {
        "engineVersion": cfg.get("engine", {}).get("version", "unknown"),
        "engineSha256": engine_hash,
        "buildId": build_id,
        "configSha256": config_sha,
        "slug": slug,
        "builder": "tools/build-white-label.py"
    }
    (out / "studio" / "engine-manifest.json").write_text(
        json.dumps(engine_manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )

    notice = f"""MEDIA STUDIO OS — white-label deployment: {cfg['name']} ({slug})
Engine © BADRAN TECH. All rights reserved.
This build contains the shared MEDIA STUDIO OS engine and a deployment settings file.
Branding, catalog scope and local storage namespace are configured for this release.
This notice does not transfer engine ownership or grant a license to the engine.
Engine rights: BADRAN TECH. Institution branding/content rights remain with their owner.
"""
    (out / "studio" / "WHITE-LABEL-NOTICE.txt").write_text(notice, encoding="utf-8")

    root_page = f'''<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{html.escape(cfg['name'])}</title>
  <meta http-equiv="refresh" content="0; url=studio/">
  <link rel="canonical" href="studio/">
</head>
<body>
  <p>جارٍ فتح الاستوديو… <a href="studio/">الفتح</a></p>
</body>
</html>
'''
    (out / "index.html").write_text(root_page, encoding="utf-8")

    return {
        "slug": slug,
        "name": cfg["name"],
        "engineVersion": engine_manifest["engineVersion"],
        "engineSha256": engine_hash,
        "buildId": build_id,
        "storageNamespace": config["storage"]["namespace"],
        "cacheName": config["serviceWorker"]["cacheName"],
        "cachePrefix": config["serviceWorker"]["cachePrefix"],
        "templates": ((config.get("catalog") or {}).get("includeIds") or "all"),
        "catalog": catalog_manifest,
        "manifest": "studio/manifest.webmanifest",
        "config": "studio/white-label.config.json"
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Build white-label deployments")
    parser.add_argument("--dist", default=str(DEFAULT_DIST))
    args = parser.parse_args()
    dist = Path(args.dist).resolve()
    if dist == ROOT:
        raise SystemExit("refusing to build into repository root")

    configs = load_configs()
    validate(configs)
    engine_hash = engine_digest()

    if dist.exists():
        shutil.rmtree(dist)
    dist.mkdir(parents=True)

    builds = [build_instance(cfg, dist, engine_hash) for cfg in configs]
    manifest = {
        "schemaVersion": 1,
        "engineSha256": engine_hash,
        "builds": builds
    }
    (dist / "white-label-manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    registry = {"schemaVersion": 1, "engineSha256": engine_hash, "builds": builds}
    (ROOT / "white-label" / "registry.json").write_text(
        json.dumps(registry, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )

    print(f"built {len(builds)} white-label deployment(s) into {dist}")
    for build in builds:
        print(f"  {build['slug']}: {build['name']} — namespace={build['storageNamespace']} build={build['buildId']}")
    print(f"  engine sha256: {engine_hash}")
    return 0


if __name__ == "__main__":
    sys.exit(main())