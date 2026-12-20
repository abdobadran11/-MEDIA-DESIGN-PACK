# V5.0 RC — isolated preview

This directory is **not** a production deployment and this repository has no preview deploy step.
The only production publish path remains `.github/workflows/pages.yml` on `main`.

## Build the preview artifact

```bash
python3 tools/build-white-label.py --dist preview/v5.0-rc
python3 tools/validate-white-label.py --dist preview/v5.0-rc
```

The GitHub Actions workflow `.github/workflows/preview.yml` builds and validates the same
artifact and uploads it as `preview-v5.0-rc-<run_id>`. It has no deploy job.

## Serve it isolated

Serve the preview from a separate origin/port (for example `http://127.0.0.1:8766`) and use a
separate browser profile. Do not share the production origin, IndexedDB/OPFS origin storage, or
Service Worker cache with a deployed institutional build. The preview is for smoke tests and
review only.

```bash
python3 -m http.server 8766 --directory preview/v5.0-rc
```

Open `/studio/index.html` or the instance entry point, confirm the banner/namespace, and run
the browser smoke checks offline and after a reload. Use synthetic data only.

## What this preview is not

- Not production.
- Not a substitute for the `main` Pages publish path.
- Not a data migration/backup; export `.mediapack` files before any restore exercise.
- Not a reason to clear site data or delete projects.

## Rollback reference

See `docs/ROLLBACK.md` for the previous known-good commit, backup/export order, verification
steps, and the rule that any rollback requires coordination approval before touching `main`.