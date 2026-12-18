/* identity.js — editable visual identity (logo, colors, Cairo font, frame)
   persisted locally and exportable as identity.json without code changes. */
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

  let identity = { ...DEFAULTS };
  let catalog = null;

  function sanitize(value) {
    const out = { ...DEFAULTS, ...(value || {}) };
    if (typeof out.logo !== "string" || !/^data:image\/(png|jpeg|webp);base64,/.test(out.logo)) out.logo = null;
    if (!/^#[0-9a-f]{6}$/i.test(out.primary || "")) out.primary = DEFAULTS.primary;
    if (!/^#[0-9a-f]{6}$/i.test(out.accent || "")) out.accent = DEFAULTS.accent;
    if (!["Cairo", "Noto Sans Arabic", "Arial", "sans-serif"].includes(out.font)) out.font = DEFAULTS.font;
    if (typeof out.frame !== "string") out.frame = "";
    out.logo = out.logo && out.logo.length > 12_000_000 ? null : out.logo;
    return out;
  }

  function render() {
    const preview = $("identityLogoPreview");
    if (!preview) return;
    preview.replaceChildren();
    if (identity.logo) {
      const img = document.createElement("img");
      img.src = identity.logo;
      img.alt = "شعار الهوية";
      preview.append(img);
    } else {
      const span = document.createElement("span");
      span.className = "muted";
      span.textContent = "لا يوجد شعار";
      preview.append(span);
    }
    $("identityPrimary").value = identity.primary;
    $("identityAccent").value = identity.accent;
    $("identityFont").value = identity.font;
    $("identityFrame").value = identity.frame;

    if (catalog) {
      const frames = catalog.records.filter((r) => r.id === "إطار");
      const sel = $("identityFrame");
      const current = sel.value;
      sel.replaceChildren();
      const none = document.createElement("option");
      none.value = "";
      none.textContent = "بدون إطار";
      sel.append(none);
      for (const f of frames) {
        const opt = document.createElement("option");
        opt.value = f.title;
        opt.textContent = f.title;
        sel.append(opt);
      }
      sel.value = current && Array.from(sel.options).some((o) => o.value === current) ? current : "";
    }
  }

  async function save() {
    await ST.saveMeta("mediapack.identity", identity);
  }

  function apply() {
    document.documentElement.style.setProperty("--identity-font", identity.font);
    document.documentElement.style.setProperty("--navy", identity.primary);
    document.documentElement.style.setProperty("--gold", identity.accent);
    $("topStatus").textContent = "الهوية مطبَّقة محلياً";
    U.toast("تم تطبيق الهوية على هذا الجهاز.", "ok");
  }

  async function init(catalogArg) {
    catalog = catalogArg || null;
    const stored = await ST.loadMeta("mediapack.identity").catch(() => null);
    identity = sanitize(stored);
    render();
    $("identityLogoFile").addEventListener("change", async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      if (f.size > 12 * 1024 * 1024) return U.toast("الشعار أكبر من 12 ميجابايت.", "warn");
      const data = await U.blobToDataUrl(f);
      identity.logo = data;
      await save();
      render();
      U.toast("تم حفظ الشعار محلياً.", "ok");
    });
    $("identityLogoClear").addEventListener("click", async () => {
      identity.logo = null;
      await save();
      render();
      U.toast("تم حذف الشعار.", "ok");
    });
    $("identityPrimary").addEventListener("input", (e) => { identity.primary = e.target.value; });
    $("identityAccent").addEventListener("input", (e) => { identity.accent = e.target.value; });
    $("identityFont").addEventListener("change", (e) => { identity.font = e.target.value; });
    $("identityFrame").addEventListener("change", (e) => { identity.frame = e.target.value; });
    $("identityApply").addEventListener("click", async () => {
      identity = sanitize(identity);
      await save();
      apply();
    });
    $("identityExport").addEventListener("click", () => {
      const payload = { format: "mediapack-identity", version: 1, exportedAt: new Date().toISOString(), identity };
      U.download(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }), "identity.json");
    });
    $("identityImport").addEventListener("click", () => $("identityImportFile").click());
    $("identityImportFile").addEventListener("change", async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        const data = JSON.parse(await f.text());
        const value = data.identity || data;
        identity = sanitize(value);
        await save();
        render();
        apply();
        U.toast("تم استيراد الهوية.", "ok");
      } catch (err) {
        U.toast("ملف الهوية غير صالح: " + err.message, "danger");
      } finally {
        e.target.value = "";
      }
    });
  }

  window.MediaPackIdentity = { init, get: () => identity, sanitize, save };
})();