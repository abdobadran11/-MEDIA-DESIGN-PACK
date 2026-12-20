# V5.0 RC Hardening — rollback plan

Scope: the V5.0 RC work lives on `develop/v4-local-studio`. `main` and its Pages publish path
(`.github/workflows/pages.yml`) are not changed by this plan. No merge, production deploy, or
rollback is executed without coordination-center approval.

## Known-good baseline

- Previous release commit: `2ac7a8d` (V4.9 professional batch export / editor routing).
- Current RC line: `11f024f` plus the V5.0 RC hardening commits.
- Use `git log --oneline` to confirm the exact ancestry before any revert; commit hashes are
  evidence, not a substitute for the coordination decision.

## 1. Preserve data before changing anything

1. Export every current project as `.mediapack` (full, with media) from the current build.
2. Record the browser profile/origin/namespace and the project/media/version IDs.
3. Do **not** clear IndexedDB, OPFS, Cache Storage, or site data before export.
4. Keep the previous build artifact (`2ac7a8d` build) and the current RC preview artifact.
5. If the failure is a bad build, do not overwrite the only copy of a build; copy it first.

IndexedDB/OPFS data is browser-local. A server rollback does not restore browser storage. A
restored build still needs the matching origin/namespace and exported packs.

## 2. Rollback options

### A. Revert on a branch (preferred for review)

```bash
git switch -c rollback/v5.0-rc 2ac7a8d
# Review the RC commits, then revert only the commits that need reverting:
git revert --no-edit <rc-commit> [...]
# Build and validate the rollback branch, run all 13 suites, and review before coordination.
```

`git revert` preserves history and is safer for shared branches. If the RC commits are not yet
published, a clean branch at `2ac7a8d` is also acceptable.

### B. Emergency file restore (isolated branch only)

```bash
git switch -c rollback/emergency 2ac7a8d
git restore --source=2ac7a8d -- studio tests tools .github/workflows/test.yml
# Remove only new RC-only files deliberately; never delete user data or unrelated work.
```

Do not force-push `main`, rewrite shared history, or delete the RC commits without coordination.

## 3. Build/verify the rollback

```bash
python3 tools/build-white-label.py
python3 tools/validate-white-label.py --dist dist
bash tests/run-all.sh
```

Then verify in a separate browser profile:

- boot banner/config status is the expected institutional namespace;
- projects and media from the exported packs are present;
- media PNG/JPEG decode and versions are intact after reload;
- offline reload and Service Worker behavior match the target build;
- the preview artifact is isolated from production storage.

Only after those checks should the coordination center decide whether to publish/merge.

## 4. If production was already affected

1. Stop the deploy/publish and preserve the current artifact and logs.
2. Restore the previous build from the immutable artifact/tag, not from a local dirty tree.
3. Restore user data only from exported `.mediapack` files or an approved backup; import and
   verify counts/media/versions.
4. Notify the coordination center and owner before any data restore or overwrite.
5. Record the incident, evidence, and the exact commit/artifact used.

## Non-negotiables

- No merge into `main` and no production publish before coordination approval.
- No deletion of user projects/media/versions.
- No automatic rollback that overwrites local browser storage.
- Keep the existing `main` publish path intact; preview is a separate artifact.