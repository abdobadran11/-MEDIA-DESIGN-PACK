/* app.js — V4 shell: catalog, projects/storage, tabs, PWA boot.
   Local-first: no application data is uploaded anywhere. */
'use strict';

const U = window.MediaPackUtil;
const ST = window.MediaPackStorage;
const MP = window.MediaPackMediapack;
const CAT = window.MediaPackCatalog;

const state = {
  catalog: null,
  editor: null,
  thumbs: new Map()
};

const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function showTab(name) {
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.id === "tab-" + name));
  document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("active", b.dataset.tab === name));
  if (name === "storage") {
    refreshStorage();
    window.setTimeout(() => $("projectList")?.scrollIntoView({ block: "nearest" }), 60);
  }
  window.scrollTo({ top: 0 });
}

function matches(x, q, cat) {
  const m = CAT.info(x);
  const hay = `${m.title} ${m.desc} ${m.size} ${cat.name} ${x.title || ""} ${x.id}`.toLowerCase();
  return !q || hay.includes(q);
}

function thumbStyle(index) {
  return `background-position: ${-100 * (index % 8)}px ${-136 * Math.floor(index / 8)}px`;
}

function renderCatalog() {
  const filter = $("catalogFilter");
  filter.replaceChildren();
  const all = document.createElement("option");
  all.value = "all";
  all.textContent = "جميع الأقسام";
  filter.append(all);
  for (const c of state.catalog.categories) {
    const op = document.createElement("option");
    op.value = c.id;
    op.textContent = c.name;
    filter.append(op);
  }

  const nav = $("categoryNav");
  nav.replaceChildren();
  const allBtn = document.createElement("button");
  allBtn.textContent = "الكل";
  allBtn.className = "active";
  allBtn.onclick = () => {
    filter.value = "all";
    nav.querySelectorAll("button").forEach((b) => b.classList.toggle("active", b === allBtn));
    applyCatalogFilter();
  };
  nav.append(allBtn);
  for (const c of state.catalog.categories) {
    const b = document.createElement("button");
    b.textContent = c.name;
    b.onclick = () => {
      filter.value = c.id;
      nav.querySelectorAll("button").forEach((x) => x.classList.toggle("active", x === b));
      applyCatalogFilter();
    };
    nav.append(b);
  }

  $("catalogSearch").oninput = applyCatalogFilter;
  filter.onchange = applyCatalogFilter;
  applyCatalogFilter();
}

function applyCatalogFilter() {
  const q = $("catalogSearch").value.trim().toLowerCase();
  const f = $("catalogFilter").value;
  const grid = $("catalogGrid");
  grid.replaceChildren();
  const cats = f === "all" ? state.catalog.categories : state.catalog.categories.filter((c) => c.id === f);
  let total = 0;

  for (const cat of cats) {
    const items = state.catalog.records
      .map((x, i) => ({ x, i }))
      .filter(({ x }) => CAT.categoryOf(x) === cat.id && matches(x, q, cat));
    if (!items.length) continue;
    total += items.length;

    const section = document.createElement("section");
    section.className = "category-section";
    const head = document.createElement("div");
    head.className = "category-head";
    const wrap = document.createElement("div");
    const h2 = document.createElement("h2");
    h2.textContent = cat.name;
    const p = document.createElement("p");
    p.textContent = cat.intro;
    wrap.append(h2, p);
    const count = document.createElement("span");
    count.className = "category-count";
    count.textContent = `${items.length}${cat.id === "frame" ? " إطار" : " قالب"}`;
    head.append(wrap, count);

    const gridCat = document.createElement("div");
    gridCat.className = "grid";
    for (const { x, i } of items) {
      const info = CAT.info(x);
      const card = document.createElement("article");
      card.className = "card";
      const tw = document.createElement("div");
      tw.className = "thumb-wrap";
      const thumb = document.createElement("div");
      thumb.className = "thumb";
      thumb.setAttribute("role", "img");
      thumb.setAttribute("aria-label", info.title);
      thumb.style.backgroundImage = "url('../preview.jpg')";
      thumb.style.backgroundPosition = thumbStyle(i);
      tw.append(thumb);
      const body = document.createElement("div");
      body.className = "card-body";
      if (String(x.print).toLowerCase() === "true") {
        const badge = document.createElement("span");
        badge.className = "badge";
        badge.textContent = "طباعة";
        body.append(badge);
      }
      const h3 = document.createElement("h3");
      h3.textContent = info.title;
      const meta = document.createElement("p");
      meta.className = "card-meta";
      meta.textContent = info.size;
      const desc = document.createElement("p");
      desc.className = "use-desc";
      desc.textContent = info.desc;
      const btn = document.createElement("button");
      btn.className = "primary";
      btn.textContent = "فتح المحرر";
      btn.onclick = () => {
        state.editor.openTemplate(i);
        showTab("editor");
      };
      body.append(h3, meta, desc, btn);
      card.append(tw, body);
      gridCat.append(card);
    }
    section.append(head, gridCat);
    grid.append(section);
  }

  if (!total) grid.innerHTML = '<div class="empty">لا توجد نتائج مطابقة للبحث.</div>';
  const totalTemplates = state.catalog.templates.length;
  const totalFrames = state.catalog.frames.length;
  $("catalogStatus").textContent = `عرض ${total} من ${state.catalog.records.length} عنصراً (${totalTemplates} قالباً + ${totalFrames} إطاراً).`;
}

async function svgThumb(svg) {
  if (state.thumbs.has(svg)) return state.thumbs.get(svg);
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(360 / Math.max(1, img.width), 360 / Math.max(1, img.height));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.width * scale));
    c.height = Math.max(1, Math.round(img.height * scale));
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    const out = c.toDataURL("image/png");
    state.thumbs.set(svg, out);
    return out;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function renderProjects() {
  const list = $("projectList");
  const empty = $("projectEmpty");
  if (!list) return;
  let projects = [];
  try {
    projects = await ST.listProjects();
  } catch (e) {
    list.innerHTML = `<div class="empty">تعذر قراءة المشاريع: ${esc(e.message)}</div>`;
    return;
  }
  const q = ($("projectSearch")?.value || "").trim().toLowerCase();
  const filter = $("projectFilter")?.value || "all";
  const sort = $("projectSort")?.value || "updated";
  projects = projects.filter((p) => {
    if (filter === "media" && !(p.media || []).length) return false;
    if (filter === "nomedia" && (p.media || []).length) return false;
    if (!q) return true;
    const mediaNames = (p.media || []).map((m) => m.name || "").join(" ");
    const hay = `${p.name || ""} ${p.templateId || ""} ${p.templateTitle || ""} ${mediaNames}`.toLowerCase();
    return hay.includes(q);
  });
  if (sort === "name") {
    projects.sort((a, b) => (a.name || "").localeCompare(b.name || "", "ar"));
  } else if (sort === "media") {
    projects.sort((a, b) => (b.media || []).length - (a.media || []).length);
  } else {
    projects.sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
  }
  list.replaceChildren();
  empty.classList.toggle("hide", projects.length > 0);

  // Resume last project when available.
  document.getElementById("resumeLast")?.remove();
  try {
    const last = await ST.loadMeta("lastProject");
    if (last) {
      const b = document.createElement("button");
      b.id = "resumeLast";
      b.className = "gold";
      b.textContent = "استكمال آخر مشروع";
      b.onclick = async () => {
        await state.editor.openStoredProject(last);
        showTab("editor");
      };
      list.append(b);
    }
  } catch (_) { /* ignore */ }

  for (const p of projects) {
    let thumb = "";
    try {
      thumb = await svgThumb(p.svg);
    } catch (_) { /* placeholder */ }
    const item = document.createElement("div");
    item.className = "project-item";
    const img = document.createElement("img");
    img.src = thumb || "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='96' height='72'%3E%3Crect width='96' height='72' fill='%23e7ebf1'/%3E%3C/svg%3E";
    img.alt = "";
    const info = document.createElement("div");
    const name = document.createElement("div");
    name.className = "pname";
    name.textContent = p.name;
    const meta = document.createElement("div");
    meta.className = "pmeta";
    meta.textContent = `${p.templateTitle || "قالب " + p.templateId} · ${U.fmtDate(p.updatedAt)} · ${p.width}×${p.height} · ${(p.media || []).length} وسط`;
    info.append(name, meta);
    const acts = document.createElement("div");
    acts.className = "pacts";
    const open = document.createElement("button");
    open.textContent = "فتح";
    open.onclick = async () => {
      await state.editor.openStoredProject(p.id);
      showTab("editor");
    };
    const full = document.createElement("button");
    full.textContent = "تصدير كامل";
    full.onclick = () => exportProject(p.id, true);
    const light = document.createElement("button");
    light.textContent = "خفيف";
    light.onclick = () => exportProject(p.id, false);
    const dup = document.createElement("button");
    dup.textContent = "نسخ";
    dup.onclick = async () => {
      if (!confirm(`إنشاء نسخة من «${p.name}» على هذا الجهاز؟`)) return;
      try {
        await ST.copyProject(p.id);
        await refreshStorage();
        U.toast("تم إنشاء نسخة من المشروع.", "ok");
      } catch (e) {
        U.toast("تعذر إنشاء النسخة: " + e.message, "danger");
      }
    };
    const rename = document.createElement("button");
    rename.textContent = "تسمية";
    rename.onclick = async () => {
      const next = prompt(`اسم جديد للمشروع «${p.name}»:`, p.name || "");
      if (next == null) return;
      try {
        await ST.renameProject(p.id, next);
        await refreshStorage();
        U.toast("تم تسمية المشروع.", "ok");
      } catch (e) {
        U.toast("تعذر تغيير الاسم: " + e.message, "danger");
      }
    };
    const del = document.createElement("button");
    del.className = "danger";
    del.textContent = "حذف";
    del.onclick = async () => {
      if (!confirm(`حذف المشروع «${p.name}» نهائياً من هذا الجهاز؟`)) return;
      await ST.deleteProject(p.id);
      await refreshStorage();
      U.toast("تم حذف المشروع.", "ok");
    };
    acts.append(open, dup, rename, full, light, del);
    item.append(img, info, acts);
    list.append(item);
  }
}

async function exportProject(id, full) {
  const project = await ST.loadProjectAssets(id);
  if (!project) return U.toast("تعذر قراءة المشروع.", "danger");
  try {
    const { blob } = await MP.exportMediapack(project, { full });
    U.download(blob, MP.exportFileName(project.name, full));
    U.toast(full ? "تم تصدير المشروع الكامل." : "تم تصدير المشروع الخفيف.", "ok");
  } catch (e) {
    U.toast("تعذر التصدير: " + e.message, "danger");
  }
}

async function refreshStorage() {
  const info = await ST.storageInfo();
  const banner = $("storageBanner");
  $("storageMode").textContent = info.opfs ? "IndexedDB + OPFS" : info.mode === "memory" ? "ذاكرة فقط" : "IndexedDB";
  $("storageUsed").textContent = U.fmtBytes(info.usage);
  $("storageQuota").textContent = U.fmtBytes(info.quota);
  $("storageUsedBar").style.width = info.quota ? `${Math.min(100, (info.usage / info.quota) * 100)}%` : "0%";
  $("storageInfo").innerHTML = `
    الوضع: <b>${info.mode === "memory" ? "ذاكرة (لا يوجد حفظ دائم)" : info.opfs ? "IndexedDB + OPFS" : "IndexedDB"}</b><br>
    المشاريع: ${info.projects} · وسائط: ${info.media}<br>
    تثبيت الحفظ: ${info.persisted ? "نعم" : "لا (يمكن طلبها)"}<br>
    السعة: ${U.fmtBytes(info.usage)} من ${U.fmtBytes(info.quota)}
  `;
  if (banner) {
    if (info.mode === "memory") {
      banner.className = "banner danger";
      banner.textContent = "التخزين الدائم غير متاح في هذا السياق (وضع خاص أو إعدادات متصفح). ستعمل البيانات في الذاكرة فقط وستُفقد عند الإغلاق. صدّر المشاريع .mediapack للاحتفاظ بها.";
    } else if (info.full) {
      banner.className = "banner danger";
      banner.textContent = `المساحة ممتلئة (${U.fmtBytes(info.usage)} من ${U.fmtBytes(info.quota)}). قد تفشل الحفظ؛ صدّر مشاريعك .mediapack واحذف وسائط/مشاريع غير ضرورية.`;
    } else if (info.nearFull) {
      banner.className = "banner danger";
      banner.textContent = `المساحة قريبة من الامتلاء (${U.fmtBytes(info.usage)} من ${U.fmtBytes(info.quota)} · ${Math.round(info.usageRatio * 100)}%). تفضّل التصدير/الضغط قبل إضافة وسائط كبيرة.`;
    } else {
      banner.className = "banner";
      banner.textContent = info.opfs
        ? "التخزين محلي عبر IndexedDB وOPFS. لا تُرفع الملفات إلى أي خادم."
        : "التخزين محلي عبر IndexedDB. OPFS غير متاح، والوسائط تُحفظ في IndexedDB.";
    }
  }
  await renderProjects();
}

async function openProjectPicker() {
  showTab("storage");
  await refreshStorage();
  U.toast("اختر مشروعاً ثم اضغط “فتح”.", "ok");
}

const THEME_KEY = "ms.theme.v1";
function themePref() {
  try { return localStorage.getItem(THEME_KEY) || "system"; } catch (_) { return "system"; }
}
function applyTheme(pref) {
  const dark = pref === "dark" || (pref === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  const btn = $("themeBtn");
  if (btn) btn.textContent = dark ? "الوضع الفاتح" : "الوضع الداكن";
}
function bindTheme() {
  const btn = $("themeBtn");
  if (!btn) return;
  const render = () => applyTheme(themePref());
  render();
  btn.onclick = () => {
    const pref = themePref();
    const next = pref === "light" ? "dark" : pref === "dark" ? "system" : "light";
    try { localStorage.setItem(THEME_KEY, next); } catch (_) {}
    applyTheme(next);
    if (next === "system" && matchMedia("(prefers-color-scheme: dark)") && matchMedia("(prefers-color-scheme: dark)").addEventListener) {
      matchMedia("(prefers-color-scheme: dark)").addEventListener("change", render);
    }
  };
}
function bindShortcutsAndDiag() {
  $("shortcutsBtn").onclick = () => $("shortcutsDialog").classList.remove("hide");
  $("closeShortcuts").onclick = () => $("shortcutsDialog").classList.add("hide");
  $("diagBtn").onclick = async () => {
    $("diagDialog").classList.remove("hide");
    let storage = "غير متاح";
    try {
      const est = await navigator.storage.estimate();
      storage = `${U.fmtBytes(est.usage || 0)} من ${U.fmtBytes(est.quota || 0)}`;
    } catch (_) {}
    const sw = navigator.serviceWorker?.controller ? "مُفعّل" : "بلا تحكّم صفحي";
    $("diagContent").innerHTML = `
      الوضع: ${document.documentElement.dataset.theme} · الاتجاه: ${document.documentElement.dir}<br>
      الشاشة: ${window.innerWidth}×${window.innerHeight} · تقليل الحركة: ${matchMedia("(prefers-reduced-motion: reduce)").matches ? "نعم" : "لا"}<br>
      Service Worker: ${sw} · التخزين التقديري: ${storage}<br>
      الإصدار: V4.3 shell · المحرك: V3/V4.1
    `;
  };
  $("closeDiag").onclick = () => $("diagDialog").classList.add("hide");
}

function bindChrome() {
  bindTheme();
  bindShortcutsAndDiag();
  document.querySelectorAll("#tabs button").forEach((b) => {
    b.onclick = () => showTab(b.dataset.tab);
  });
  $("btnStorage").onclick = () => showTab("storage");
  $("refreshStorage").onclick = () => refreshStorage();
  ["projectSearch"].forEach((id) => $(id)?.addEventListener("input", () => renderProjects()));
  ["projectFilter", "projectSort"].forEach((id) => $(id)?.addEventListener("change", () => renderProjects()));
  $("requestPersistent").onclick = async () => {
    const ok = await ST.requestPersistent();
    U.toast(ok ? "تم تثبيت الحفظ." : "لم يوافق المتصفح على التثبيت.", ok ? "ok" : "warn");
    refreshStorage();
  };
  $("clearAllProjects").onclick = async () => {
    if (!confirm("حذف جميع المشاريع المحلية؟ لا يمكن التراجع.")) return;
    const projects = await ST.listProjects();
    for (const p of projects) await ST.deleteProject(p.id);
    await refreshStorage();
    U.toast("تم حذف جميع المشاريع.", "ok");
  };
  $("catalogSearch").addEventListener("keydown", (e) => {
    if (e.key === "Escape") $("catalogSearch").value = "";
  });
}

window.MediaPackApp = { openProjectPicker };

async function boot() {
  try {
    const WL = window.MediaPackWhiteLabel;
    if (WL) {
      await WL.ready();
      if (WL.isBlocked()) {
        const status = WL.getConfigStatus();
        $("boot").textContent = status === "conflict"
          ? "تعذر التشغيل: تعارض في اسم التخزين/الكاش مع نسخة أخرى على هذا الأصل. استخدم origins مستقلة أو صحّح الإعدادات."
          : "تعذر التشغيل: ملف إعدادات الهوية مفقود/تالف ولا توجد نسخة محفوظة لهذه النسخة. اتصل بالمسؤول.";
        $("boot").classList.remove("hide");
        return;
      }
    }
    await ST.initStorage();
    state.catalog = await CAT.loadCatalog("../");
    if (WL) state.catalog = await WL.applyCatalog(state.catalog);
    state.editor = MediaPackEditor.init(state.catalog);
    await Promise.all([
      MediaPackImage.init(),
      MediaPackPrint.init(),
      MediaPackIdentity.init(state.catalog),
      MediaPackVideo.init(state.catalog)
    ]);
    bindChrome();
    renderCatalog();
    refreshStorage();
    if ("serviceWorker" in navigator) {
      const appScope = new URL("./", location.href).pathname;
      const swVersion = WL?.config?.serviceWorker?.scriptVersion || "4.1";
      navigator.serviceWorker.register(`sw.js?v=${encodeURIComponent(swVersion)}`, { scope: "./" }).then(async (reg) => {
        // Never let a broader-scope SW control this app path on a shared origin.
        const scopePath = reg.scope ? new URL(reg.scope).pathname : "";
        if (reg.scope && !scopePath.startsWith(appScope)) {
          await reg.unregister();
          return;
        }
      }).catch(() => { /* offline/PWA best-effort */ });
    }
    $("boot").classList.add("hide");
    $("topStatus").textContent = "جاهز · Local-First";
    if (WL?.config?.status === "restored") {
      setTimeout(() => U.toast("تم استعادة إعدادات النشر من نسخة محفوظة. راجع ملف الإعدادات عند الإمكان.", "warn"), 600);
    }
  } catch (e) {
    console.error(e);
    $("boot").textContent = "تعذر تشغيل الاستوديو: " + e.message;
  }
}

boot();