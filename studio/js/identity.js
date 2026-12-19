/* identity.js — MULTI-IDENTITY local identities.
   The app identity (MEDIA STUDIO OS / BADRAN TECH) is separate from organization
   identities. Organization identities are create/save/switch/duplicate/rename/
   delete locally, export/import as new records (never overwrite an existing id). */
'use strict';

(function () {
  const U = window.MediaPackUtil;
  const ST = window.MediaPackStorage;
  const $ = (id) => document.getElementById(id);

  const DEFAULTS = {
    logo: null,
    primary: "#061344",
    accent: "#c9a54a",
    font: "Cairo",
    frame: ""
  };

  // Product identity is intentionally separate from organization identities.
  let APP_IDENTITY = Object.freeze({
    id: "app",
    name: "MEDIA STUDIO OS",
    kind: "app",
    logo: null,
    primary: "#061344",
    accent: "#c9a54a",
    font: "Cairo",
    frame: "",
    developer: "BADRAN TECH"
  });

  function syncAppIdentity() {
    const wl = window.MediaPackWhiteLabel;
    if (wl && typeof wl.getAppIdentity === "function") APP_IDENTITY = Object.freeze(wl.getAppIdentity());
  }

  let identities = [];
  let activeId = "default";
  let catalog = null;

  const rand = () => Math.random().toString(36).slice(2, 10);

  function cleanId(value, fallback) {
    const s = String(value ?? "").trim().replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80);
    return s || fallback;
  }

  function sanitizeVisual(value) {
    const out = { ...DEFAULTS, ...(value || {}) };
    if (typeof out.logo !== "string" || !/^data:image\/(png|jpeg|webp);base64,/.test(out.logo)) out.logo = null;
    if (!/^#[0-9a-f]{6}$/i.test(out.primary || "")) out.primary = DEFAULTS.primary;
    if (!/^#[0-9a-f]{6}$/i.test(out.accent || "")) out.accent = DEFAULTS.accent;
    if (!["Cairo", "Noto Sans Arabic", "Arial", "sans-serif"].includes(out.font)) out.font = DEFAULTS.font;
    if (typeof out.frame !== "string") out.frame = "";
    if (out.logo && out.logo.length > 12_000_000) out.logo = null;
    return out;
  }

  function uniqueId(seen, base) {
    let id = cleanId(base, "id");
    if (!seen.has(id)) return id;
    let n = 2;
    while (seen.has(`${id}_${n}`)) n += 1;
    return `${id}_${n}`;
  }

  function sanitizeRecord(value, fallbackName) {
    if (!value || typeof value !== "object") return null;
    const nested = value.identity && typeof value.identity === "object" ? value.identity : value;
    const source = nested || value;
    const visual = sanitizeVisual(source);
    const name = String(
      (typeof value.name === "string" && value.name.trim() ? value.name : "") ||
      (typeof source.name === "string" && source.name.trim() ? source.name : "") ||
      fallbackName ||
      "هوية"
    ).trim().slice(0, 120);
    return {
      id: cleanId(value.id || source.id, `id_${rand()}`),
      name: name || "هوية",
      kind: value.kind === "app" ? "app" : "organization",
      ...visual
    };
  }

  function normalizeList(list) {
    const seen = new Set();
    return (Array.isArray(list) ? list : [])
      .map((v, i) => sanitizeRecord(v, `هوية ${i + 1}`))
      .filter(Boolean)
      .map((rec) => {
        rec.id = uniqueId(seen, rec.id);
        seen.add(rec.id);
        return rec;
      });
  }

  const active = () => identities.find((i) => i.id === activeId) || identities[0] || null;

  async function persist() {
    await ST.saveMeta("mediapack.identities", identities);
    await ST.saveMeta("mediapack.activeIdentity", activeId);
  }

  function render() {
    const current = active();
    if (!current) return;
    const preview = $("identityLogoPreview");
    if (preview) {
      preview.replaceChildren();
      if (current.logo) {
        const img = document.createElement("img");
        img.src = current.logo;
        img.alt = `شعار هوية ${current.name}`;
        preview.append(img);
      } else {
        const span = document.createElement("span");
        span.className = "muted";
        span.textContent = "لا يوجد شعار";
        preview.append(span);
      }
    }
    $("identityOrgName").value = current.name;
    $("identityPrimary").value = current.primary;
    $("identityAccent").value = current.accent;
    $("identityFont").value = current.font;

    const sel = $("identitySelect");
    const orgs = identities.filter((i) => i.kind !== "app");
    sel.replaceChildren();
    for (const i of orgs) {
      const opt = document.createElement("option");
      opt.value = i.id;
      opt.textContent = i.id === activeId ? `${i.name} · نشطة` : i.name;
      sel.append(opt);
    }
    sel.value = activeId;

    if (catalog) {
      const frames = catalog.records.filter((r) => r.id === "إطار");
      const frameSel = $("identityFrame");
      const previous = frameSel.value;
      frameSel.replaceChildren();
      const none = document.createElement("option");
      none.value = "";
      none.textContent = "بدون إطار";
      frameSel.append(none);
      for (const f of frames) {
        const opt = document.createElement("option");
        opt.value = f.title;
        opt.textContent = f.title;
        frameSel.append(opt);
      }
      frameSel.value = previous && Array.from(frameSel.options).some((o) => o.value === previous) ? previous : current.frame;
    }
  }

  function apply() {
    const current = active();
    if (!current) return;
    document.documentElement.style.setProperty("--identity-font", current.font);
    document.documentElement.style.setProperty("--navy", current.primary);
    document.documentElement.style.setProperty("--gold", current.accent);
    $("topStatus").textContent = `الهوية النشطة: ${current.name}`;
    U.toast(`تم تطبيق هوية ${current.name} محلياً.`, "ok");
  }

  async function saveActive() {
    const current = active();
    if (!current) return;
    const cleaned = sanitizeVisual(current);
    Object.assign(current, cleaned);
    await persist();
  }

  async function init(catalogArg) {
    catalog = catalogArg || null;
    syncAppIdentity();

    let stored = null;
    try { stored = await ST.loadMeta("mediapack.identities"); } catch (_) { /* ignore */ }
    let list = normalizeList(stored).filter((i) => i.kind !== "app");
    if (!list.length) {
      let legacy = null;
      try { legacy = await ST.loadMeta("mediapack.identity"); } catch (_) { /* ignore */ }
      const wl = window.MediaPackWhiteLabel;
      const defaultVisual = {
        ...DEFAULTS,
        primary: wl?.config?.colors?.primary || DEFAULTS.primary,
        accent: wl?.config?.colors?.accent || DEFAULTS.accent,
        font: wl?.config?.colors?.font || DEFAULTS.font
      };
      list = [{
        id: "default",
        name: wl?.config?.developer || "BADRAN TECH",
        kind: "organization",
        ...sanitizeVisual(legacy || defaultVisual)
      }];
    }
    identities = list;

    let storedActive = null;
    try { storedActive = await ST.loadMeta("mediapack.activeIdentity"); } catch (_) { /* ignore */ }
    activeId = storedActive && identities.some((i) => i.id === storedActive) ? storedActive : identities[0].id;

    render();

    $("identityLogoFile").addEventListener("change", async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      if (f.size > 12 * 1024 * 1024) return U.toast("الشعار أكبر من 12 ميجابايت.", "warn");
      try {
        const data = await U.blobToDataUrl(f);
        const current = active();
        current.logo = data;
        await persist();
        render();
        U.toast("تم حفظ الشعار في الهوية النشطة.", "ok");
      } catch (err) {
        U.toast("تعذر حفظ الشعار: " + err.message, "danger");
      } finally {
        e.target.value = "";
      }
    });

    $("identityLogoClear").addEventListener("click", async () => {
      const current = active();
      current.logo = null;
      await persist();
      render();
      U.toast("تم حذف الشعار من الهوية النشطة.", "ok");
    });

    $("identityOrgName").addEventListener("input", (e) => {
      const current = active();
      if (current) current.name = e.target.value.slice(0, 120);
    });
    $("identityPrimary").addEventListener("input", (e) => { active().primary = e.target.value; });
    $("identityAccent").addEventListener("input", (e) => { active().accent = e.target.value; });
    $("identityFont").addEventListener("change", (e) => { active().font = e.target.value; });
    $("identityFrame").addEventListener("change", (e) => { active().frame = e.target.value; });

    $("identityApply").addEventListener("click", async () => {
      try {
        await saveActive();
        apply();
        U.toast("تم حفظ وتطبيق الهوية النشطة.", "ok");
      } catch (err) {
        U.toast("تعذر حفظ الهوية: " + err.message, "danger");
      }
    });

    $("identityNew").addEventListener("click", async () => {
      const current = active();
      const n = identities.filter((i) => i.kind !== "app").length + 1;
      const rec = {
        id: `id_${rand()}`,
        name: `هوية جديدة ${n}`,
        kind: "organization",
        ...DEFAULTS
      };
      identities.push(rec);
      activeId = rec.id;
      try {
        await persist();
        render();
        apply();
        U.toast("تمت إنشاء هوية مؤسسية جديدة.", "ok");
      } catch (err) {
        identities = identities.filter((i) => i.id !== rec.id);
        U.toast("تعذر حفظ الهوية الجديدة: " + err.message, "danger");
      }
    });

    $("identityDuplicate").addEventListener("click", async () => {
      const current = active();
      if (!current) return;
      const rec = {
        id: `id_${rand()}`,
        name: `${current.name} نسخة`,
        kind: "organization",
        ...sanitizeVisual(current)
      };
      identities.push(rec);
      activeId = rec.id;
      try {
        await persist();
        render();
        apply();
        U.toast("تم إنشاء نسخة من الهوية.", "ok");
      } catch (err) {
        identities = identities.filter((i) => i.id !== rec.id);
        U.toast("تعذر حفظ النسخة: " + err.message, "danger");
      }
    });

    $("identityRename").addEventListener("click", async () => {
      const current = active();
      if (!current) return;
      const value = prompt("اسم الهوية الجديد", current.name);
      if (value === null) return;
      const name = value.trim().slice(0, 120);
      if (!name) return U.toast("اسم الهوية فارغ.", "warn");
      current.name = name;
      try {
        await persist();
        render();
        U.toast("تمت إعادة تسمية الهوية.", "ok");
      } catch (err) {
        U.toast("تعذر حفظ الاسم: " + err.message, "danger");
      }
    });

    $("identityDelete").addEventListener("click", async () => {
      const current = active();
      if (!current) return;
      const orgs = identities.filter((i) => i.kind !== "app");
      if (orgs.length <= 1) return U.toast("لا يمكن حذف الهوية الوحيدة.", "warn");
      if (!confirm(`حذف الهوية «${current.name}»؟`)) return;
      identities = identities.filter((i) => i.id !== current.id);
      activeId = identities[0].id;
      try {
        await persist();
        render();
        apply();
        U.toast("تم حذف الهوية.", "ok");
      } catch (err) {
        U.toast("تعذر حفظ التغيير: " + err.message, "danger");
      }
    });

    $("identitySelect").addEventListener("change", async (e) => {
      activeId = e.target.value;
      try {
        await persist();
        render();
        apply();
      } catch (err) {
        U.toast("تعذر تفعيل الهوية: " + err.message, "danger");
      }
    });

    $("identitySwitch").addEventListener("click", async () => {
      activeId = $("identitySelect").value || activeId;
      try {
        await persist();
        render();
        apply();
      } catch (err) {
        U.toast("تعذر تفعيل الهوية: " + err.message, "danger");
      }
    });

    $("identityExport").addEventListener("click", () => {
      const current = active();
      if (!current) return;
      const payload = {
        format: "mediapack-identity",
        version: 1,
        exportedAt: new Date().toISOString(),
        kind: "organization",
        id: current.id,
        name: current.name,
        identity: current
      };
      const base = U.safeFilename(current.name, "identity");
      U.download(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }), `${base}.json`);
    });

    $("identityImport").addEventListener("click", () => $("identityImportFile").click());
    $("identityImportFile").addEventListener("change", async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        const data = JSON.parse(await f.text());
        const raw = Array.isArray(data.identities) ? data.identities : (data.identity || data);
        const items = Array.isArray(raw) ? raw : [raw];
        const added = [];
        for (const item of items) {
          if (!item || typeof item !== "object") continue;
          const kind = item.kind || (item.identity && item.identity.kind) || "organization";
          if (kind === "app") continue; // app identity is fixed/separate
          const rec = sanitizeRecord(item, "هوية مستوردة");
          if (!rec) continue;
          rec.id = uniqueId(new Set(identities.map((i) => i.id)), rec.id);
          identities.push(rec);
          added.push(rec.name);
        }
        if (!added.length) throw new Error("لا تحتوي الهوية على عناصر صالحة.");
        activeId = identities[identities.length - 1].id;
        await persist();
        render();
        apply();
        U.toast(`تم استيراد ${added.length} هوية/هويات كنسخ جديدة.`, "ok");
      } catch (err) {
        U.toast("ملف الهوية غير صالح: " + err.message, "danger");
      } finally {
        e.target.value = "";
      }
    });
  }

  window.MediaPackIdentity = {
    init,
    get: () => active(),
    getApp: () => { syncAppIdentity(); return APP_IDENTITY; },
    list: () => identities.map((i) => ({ ...i })),
    sanitize: sanitizeVisual,
    save: persist
  };
})();