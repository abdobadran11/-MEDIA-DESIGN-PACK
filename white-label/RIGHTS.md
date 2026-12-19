# WHITE-LABEL RIGHTS / EVIDENCE

## 1. Engine ownership

The MEDIA STUDIO OS engine, its source, build scripts, bundled catalog/assets, and the original design-pack project are developed and owned by **BADRAN TECH**, unless a specific file states a different third-party license. All rights not expressly granted are reserved.

A white-label build is a **deployment configuration** of that engine. The institution name, logo, colors, catalog scope, and branding may belong to / be licensed by the institution, but that does **not** transfer ownership of the engine, modify its license, or grant sublicensing of the engine.

## 2. What each deployment contains

- Shared engine code from `studio/` (hashed in each `studio/engine-manifest.json`).
- A generated `studio/white-label.config.json` for that deployment.
- Generated manifest/icons and a `WHITE-LABEL-NOTICE.txt`.
- The institution's settings/assets only if supplied by the institution and authorized.

`tools/build-white-label.py` writes the notice into every build. Builds must keep that notice unless the owner explicitly approves a different rights/notice process.

## 3. Institution assets

Institution-supplied logos/images/templates must be authorized for use in that institution's releases. This repository does not claim ownership of third-party logos, fonts, stock images, or templates. Check licenses before adding them to `white-label/assets/` or a custom catalog pack.

## 4. No legal advice / no new license

This document is an engineering/rights placement note, not a legal opinion or a new license. Any commercial sublicensing, trademark use, or redistribution of the engine requires written approval from BADRAN TECH and review of the applicable project license. Do not change the project's existing license without explicit owner approval.