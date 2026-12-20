/* editor.js — V3 editor logic plus project, media and mediapack support. */
/* editor.js — V3 editor logic plus project, media and mediapack support. */
'use strict';

const U = window.MediaPackUtil;
const MP = window.MediaPackMediapack;
const ST = window.MediaPackStorage;

let data = [];
let assets = {};
let fontCSS = "";
let project = null;
let mediaMap = new Map();
let saveTimer = null;
let currentBaseSvg = "";

function isPrint(x) {
  return String(x?.print).toLowerCase() === "true";
}

function sizeOf(x) {
  const px = (v) => {
    const s = String(v ?? "").trim();
    const n = parseFloat(s);
    if (!Number.isFinite(n)) return 0;
    return /\s*(mm|cm|in|pt|pc)$/i.test(s) ? 0 : n;
  };
  let w = px(x?.width) || px(x?.getAttribute?.("width")) || 0;
  let h = px(x?.height) || px(x?.getAttribute?.("height")) || 0;
  if (w <= 0 || h <= 0) {
    const vb = x?.viewBox?.baseVal;
    if (vb && vb.width > 0 && vb.height > 0) { w = vb.width; h = vb.height; }
  }
  if (w > 0 && h > 0) return { width: w, height: h };
  const m = String(x?.size || "").match(/(\d+)\s*x\s*(\d+)/);
  return m ? { width: Number(m[1]), height: Number(m[2]) } : { width: 0, height: 0 };
}

function templateTitle(x) {
  return x ? x.id + " — " + x.title : "";
}

const $ = (id) => document.getElementById(id),
  NS = "http://www.w3.org/2000/svg";
let current = null,
  svg = null,
  selected = null,
  multi = new Set(),
  multiMode = false,
  snapOn = true,
  rulersOn = true,
  versions = [],
  history = [],
  future = [],
  baseWidth = 0,
  baseHeight = 0,
  uid = 0,
  drag = null,
  fileMode = "add",
  rangeStart = null,
  textStart = null;
const labelNames = {
  "layer-background": "الخلفية",
  "layer-frame": "الإطار",
  "layer-ornaments": "زخارف الزوايا",
  "layer-logos": "الشعاران",
  "layer-header-badge": "لوحة العنوان",
  "layer-lower-third-bar": "الشريط السفلي",
  "layer-content": "محتوى القالب",
  "layer-photo-placeholder": "مكان الصورة",
  "layer-editable-texts": "النصوص",
  "logo-humat-alwatan": "شعار الحزب",
  "logo-parliament": "شعار مجلس النواب",
  "user-photo": "الصورة المضافة",
};
const icons = {
  eye: '<svg class="icon" viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>',
  off: '<svg class="icon" viewBox="0 0 24 24"><path d="m3 3 18 18M10 5a13 13 0 0 1 2 0c6 0 10 7 10 7a19 19 0 0 1-4 4M6 6a18 18 0 0 0-4 6s4 7 10 7a10 10 0 0 0 4-1"/></svg>',
};
function status(t) {
  $("status").textContent = t;
}
function source(x) {
  let s = x.svg;
  for (const [k, v] of Object.entries(assets)) s = s.split(k).join(v);
  return s;
}
function make(tag, attrs = {}) {
  let el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}
function vb() {
  return svg.viewBox.baseVal;
}
function clearOverlay() {
  svg?.querySelector("[data-editor-overlay]")?.remove();
}
function serialize() {
  clearOverlay();
  return new XMLSerializer().serializeToString(svg);
}
function snap() {
  return {
    xml: serialize(),
    id: selected?.getAttribute("data-edit-id") || null,
  };
}
function restore(s) {
  $("preview").innerHTML = s.xml;
  svg = $("preview").querySelector("svg");
  uid = 0;
  selected = null;
  initSvg();
  if (project) {
    const d = sizeOf(svg);
    if (d && d.width) {
      project.width = d.width;
      project.height = d.height;
      $("dimensions").textContent = `${d.width} × ${d.height}` + (project.print ? " · طباعة" : "");
    }
  }
  if (s.id) select(svg.querySelector('[data-edit-id="' + s.id + '"]'));
  else select(null);
}
function before() {
  history.push(snap());
  if (history.length > 30) history.shift();
  future = [];
  buttons();
}
function changed(msg = "تم التعديل") {
  refresh();
  status(msg);
}
function undo() {
  if (!history.length) return;
  future.push(snap());
  restore(history.pop());
  changed("تم التراجع");
}
function redo() {
  if (!future.length) return;
  history.push(snap());
  restore(future.pop());
  changed("تمت الإعادة");
}
function buttons() {
  $("undo").disabled = !history.length;
  $("redo").disabled = !future.length;
}
function elemName(el) {
  let t = el.tagName.toLowerCase();
  return (
    labelNames[el.id] ||
    el.getAttribute("data-name") ||
    (t === "text"
      ? el.textContent.trim().slice(0, 45) || "نص فارغ"
      : t === "image"
        ? "صورة"
        : t === "rect"
          ? "مستطيل"
          : t === "circle"
            ? "دائرة"
            : t === "line"
              ? "خط"
              : t === "g"
                ? "مجموعة"
                : "عنصر")
  );
}
function editable() {
  return [...svg.querySelectorAll("[data-edit-id]")];
}
function tagEditable(el) {
  if (!el.hasAttribute("data-edit-id")) {
    let id;
    do {
      id = "e" + ++uid;
    } while (svg.querySelector('[data-edit-id="' + id + '"]'));
    el.setAttribute("data-edit-id", id);
  }
}
function initSvg() {
  svg.setAttribute(
    "font-family",
    "Cairo, PackArabic, Noto Sans Arabic, sans-serif",
  );
  svg.querySelectorAll("[font-family]").forEach((e) => {
    if (e.getAttribute("font-family").includes("Noto Sans Arabic"))
      e.setAttribute(
        "font-family",
        "Cairo, PackArabic, Noto Sans Arabic, sans-serif",
      );
  });
  for (const el of svg.children) {
    if (
      ["defs", "style", "title", "desc", "metadata"].includes(
        el.tagName.toLowerCase(),
      ) ||
      el.hasAttribute("data-editor-overlay")
    )
      continue;
    tagEditable(el);
    if (
      el.tagName.toLowerCase() === "g" &&
      !["layer-frame", "layer-ornaments"].includes(el.id)
    ) {
      for (const c of el.children) {
        if (
          ["text", "image", "rect", "circle", "line", "g"].includes(
            c.tagName.toLowerCase(),
          )
        )
          tagEditable(c);
      }
    }
  }
  svg.addEventListener("pointerdown", pointerDown);
  svg.addEventListener("pointermove", pointerMove);
  svg.addEventListener("pointerup", pointerEnd);
  svg.addEventListener("pointercancel", pointerEnd);
  svg.addEventListener("lostpointercapture", pointerEnd);
  svg.addEventListener("contextmenu", onCanvasContextMenu);
  document.addEventListener("pointerdown", (e) => {
    if (!e.target.closest("#canvasMenu")) $("canvasMenu").classList.add("hide");
  });
  $("canvasMenu").addEventListener("click", (e) => {
    const cmd = e.target.closest("[data-cmd]")?.dataset.cmd;
    $("canvasMenu").classList.add("hide");
    if (cmd === "duplicate") duplicateSelected();
    else if (cmd === "delete") deleteSelected();
    else if (cmd === "group") groupSelected();
    else if (cmd === "ungroup") ungroupSelected();
    else if (cmd === "center") alignSelected("center");
  });
}
function openTemplate(i, keepDraft = false) {
  current = i;
  const x = data[i];
  $("tab-catalog").classList.add("hide");
  $("tab-editor").classList.add("active", "open");
  $("tab-catalog").classList.remove("active");
  document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("active", b.dataset.tab === "editor"));
  $("name").textContent = info(x).title;
  $("dimensions").textContent = x.size;
  $("preview").innerHTML = source(x);
  svg = $("preview").querySelector("svg");
  uid = 0;
  history = [];
  future = [];
  selected = null;
  initSvg();
  $("pdf").classList.toggle("hide", !x.pdf);
  if (x.pdf) $("pdf").href = x.pdf;
  $("pdf").setAttribute("download", "");
  try {
    $("loadDraft").classList.toggle("hide", !localStorage.getItem(draftKey()));
  } catch (e) {
    $("loadDraft").classList.add("hide");
  }
  refresh();
  status("حدد أي عنصر من المعاينة أو قائمة الطبقات.");
  window.scrollTo({ top: 0, behavior: "instant" });
}
function select(el, additive = false) {
  textStart = null;
  if (additive && el && svg?.contains(el)) {
    if (multi.has(el)) multi.delete(el);
    else multi.add(el);
    selected = multi.size ? [...multi].pop() : null;
  } else {
    multi.clear();
    selected = el && svg?.contains(el) ? el : null;
    if (selected) multi.add(selected);
  }
  refresh();
}
function targets() {
  return [...multi];
}
function toggleMulti(el) {
  if (!el || !svg?.contains(el)) return;
  if (multi.has(el)) multi.delete(el);
  else multi.add(el);
  selected = multi.size ? [...multi].pop() : null;
  refresh();
  status(multi.size ? `تم تحديث التحديد: ${multi.size} عنصراً.` : "إلغاء التحديد.");
}
function addToMulti(el) {
  if (!el || !svg?.contains(el)) return;
  if (!multi.has(el)) multi.add(el);
  selected = el;
  refresh();
  status(`تم إضافة العنصر إلى التحديد (${multi.size} عنصر).`);
}
function isLocked(el) {
  return el?.getAttribute("data-lock") === "true";
}
function pruneSelection() {
  if (!svg) return;
  let changed = false;
  for (const el of [...multi]) {
    if (!svg.contains(el)) {
      multi.delete(el);
      changed = true;
    }
  }
  if (selected && !svg.contains(selected)) {
    selected = multi.size ? [...multi].pop() : null;
    changed = true;
  }
  return changed;
}
function refresh() {
  pruneSelection();
  renderLayers();
  renderProps();
  outline();
  buttons();
}
function isHidden(el) {
  return el.getAttribute("display") === "none";
}
function renderLayers() {
  const list = $("layers");
  list.replaceChildren();
  for (const el of editable().reverse()) {
    const row = document.createElement("div");
    row.className =
      "layer" +
      (el === selected ? " active" : "") +
      (isHidden(el) ? " hidden-layer" : "") +
      (multi.has(el) ? " multi" : "");
    const b = document.createElement("button");
    b.className = "layer-name";
    b.textContent = elemName(el);
    b.title = elemName(el);
    b.onclick = (e) => select(el, e.shiftKey);
    const eye = document.createElement("button");
    eye.className = "eye";
    eye.innerHTML = isHidden(el) ? icons.off : icons.eye;
    eye.setAttribute(
      "aria-label",
      isHidden(el) ? "إظهار العنصر" : "إخفاء العنصر",
    );
    eye.onclick = () => {
      select(el);
      toggle();
    };
    row.append(b, eye);
    if (el.parentNode !== svg) row.style.marginRight = "12px";
    list.append(row);
  }
}
function hex(v, f = "#061344") {
  if (/^#[0-9a-f]{6}$/i.test(v || "")) return v;
  if (/^#[0-9a-f]{3}$/i.test(v || ""))
    return (
      "#" +
      v
        .slice(1)
        .split("")
        .map((x) => x + x)
        .join("")
    );
  let m = (v || "").match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  return m
    ? "#" +
        m
          .slice(1, 4)
          .map((x) => Number(x).toString(16).padStart(2, "0"))
          .join("")
    : f;
}
function boxRoot(el) {
  try {
    const b = el.getBBox(),
      m = svg.getScreenCTM().inverse().multiply(el.getScreenCTM());
    let pts = [
      [b.x, b.y],
      [b.x + b.width, b.y],
      [b.x, b.y + b.height],
      [b.x + b.width, b.y + b.height],
    ].map(([x, y]) => new DOMPoint(x, y).matrixTransform(m));
    let xx = pts.map((p) => p.x),
      yy = pts.map((p) => p.y);
    return {
      x: Math.min(...xx),
      y: Math.min(...yy),
      w: Math.max(...xx) - Math.min(...xx),
      h: Math.max(...yy) - Math.min(...yy),
    };
  } catch (e) {
    return null;
  }
}
function renderProps() {
  const p = $("props");
  p.classList.toggle("hide", !selected);
  const n = multi.size;
  $("selectedName").textContent = n > 1
    ? `${n} عناصر محددة — يمكنك تجميعها/محاذاتها/توزيعها`
    : selected
      ? elemName(selected)
      : "حدد عنصرًا من المعاينة أو الطبقات";
  $("multiBar").classList.toggle("hide", !(n > 1 || (selected && selected.tagName.toLowerCase() === "g")));
  if (!selected) return;
  const t = selected.tagName.toLowerCase(),
    isText = t === "text",
    isImage = t === "image",
    isShape = ["rect", "circle", "line", "path", "ellipse", "polygon"].includes(
      t,
    );
  $("textProps").classList.toggle("hide", !isText);
  $("imageProps").classList.toggle("hide", !isImage);
  $("fillProps").classList.toggle("hide", !isText && !isShape);
  $("strokeProps").classList.toggle("hide", !isShape);
  if (isText) {
    $("textValue").value = selected.textContent;
    $("fontSize").value =
      parseFloat(
        selected.getAttribute("font-size") ||
          getComputedStyle(selected).fontSize,
      ) || 32;
    const fam = selected.getAttribute("font-family") || "PackArabic";
    $("fontFamily").value =
      fam === "Cairo"
        ? "Cairo"
        : fam === "Arial"
          ? "Arial"
          : fam === "sans-serif"
            ? "sans-serif"
            : "PackArabic";
  }
  if (isImage)
    $("imageFit").value =
      selected.getAttribute("preserveAspectRatio") || "xMidYMid meet";
  $("fillColor").value = hex(
    selected.getAttribute("fill") || getComputedStyle(selected).fill,
  );
  $("strokeColor").value = hex(
    selected.getAttribute("stroke") || getComputedStyle(selected).stroke,
    "#c9a54a",
  );
  $("strokeWidth").value =
    parseFloat(
      selected.getAttribute("stroke-width") ||
        getComputedStyle(selected).strokeWidth,
    ) || 0;
  $("opacity").value = Math.round(
    Number(selected.getAttribute("opacity") || 1) * 100,
  );
  $("toggle").textContent = isHidden(selected) ? "إظهار" : "إخفاء";
  const b = boxRoot(selected);
  $("posX").value = b ? Math.round(b.x) : 0;
  $("posY").value = b ? Math.round(b.y) : 0;
}
function outline() {
  clearOverlay();
  const list = targets().filter((el) => svg.contains(el) && !isHidden(el));
  if (list.length > 1) {
    const boxes = list.map((el) => boxRoot(el)).filter(Boolean);
    if (boxes.length) {
      const x = Math.min(...boxes.map((b) => b.x));
      const y = Math.min(...boxes.map((b) => b.y));
      const r = Math.max(...boxes.map((b) => b.x + b.w));
      const btm = Math.max(...boxes.map((b) => b.y + b.h));
      const s = Math.max(vb().width / 135, 8);
      const g = make("g", { "data-editor-overlay": "1", "pointer-events": "none" });
      g.append(make("rect", {
        x, y, width: Math.max(r - x, 2), height: Math.max(btm - y, 2),
        fill: "none", stroke: "#c9a54a", "stroke-width": Math.max(vb().width / 420, 2),
        "stroke-dasharray": `${s / 2} ${s / 3}`,
      }));
      svg.append(g);
    }
  }
  if (!selected || isHidden(selected)) return;
  const b = boxRoot(selected);
  if (!b || !Number.isFinite(b.x) || (b.w === 0 && b.h === 0)) return;
  const s = Math.max(vb().width / 135, 8);
  const g = make("g", { "data-editor-overlay": "1", "pointer-events": "none" });
  g.append(
    make("rect", {
      x: b.x,
      y: b.y,
      width: Math.max(b.w, 2),
      height: Math.max(b.h, 2),
      fill: "none",
      stroke: "#2d75e6",
      "stroke-width": Math.max(vb().width / 550, 2),
      "stroke-dasharray": s / 2 + " " + s / 3,
    }),
  );
  g.append(
    make("rect", {
      x: b.x + b.w - s / 2,
      y: b.y + b.h - s / 2,
      width: s,
      height: s,
      fill: "#fff",
      stroke: "#2d75e6",
      "stroke-width": s / 5,
      "data-editor-handle": "1",
      "pointer-events": "all",
    }),
  );
  svg.append(g);
}
function parentPoint(el, x, y) {
  return new DOMPoint(x, y).matrixTransform(
    el.parentNode.getScreenCTM().inverse(),
  );
}
function rootPoint(x, y) {
  return new DOMPoint(x, y).matrixTransform(svg.getScreenCTM().inverse());
}
function transform(el, part, base = el.getAttribute("transform") || "") {
  el.setAttribute("transform", part + " " + base);
}
function onCanvasContextMenu(e) {
  e.preventDefault();
  const el = e.target.closest("[data-edit-id]");
  if (el) select(el);
  if (!selected) {
    select(null);
    return;
  }
  const m = $("canvasMenu");
  m.classList.remove("hide");
  m.style.left = `${Math.min(e.clientX, window.innerWidth - 210)}px`;
  m.style.top = `${Math.min(e.clientY, window.innerHeight - 190)}px`;
}
function pointerDown(e) {
  if (e.button !== undefined && e.button !== 0) return;
  let handle = e.target.hasAttribute("data-editor-handle");
  let el = handle ? selected : e.target.closest("[data-edit-id]");
  if (!el) {
    select(null);
    return;
  }
  if (e.shiftKey) {
    addToMulti(el);
    return;
  }
  if (multiMode) {
    toggleMulti(el);
    return;
  }
  if (el === svg || isHidden(el)) return;
  if (isLocked(el)) {
    status("هذا العنصر مقفول. ألغِ القفل من لوحة التعديل أولًا.");
    return;
  }
  if (multi.size > 1) select(el);
  e.preventDefault();
  select(el);
  const old = snap(),
    pt = parentPoint(el, e.clientX, e.clientY);
  let b = el.getBBox(),
    matrix = el.transform.baseVal.consolidate()?.matrix || new DOMMatrix();
  let origin = new DOMPoint(b.x, b.y).matrixTransform(matrix),
    end = new DOMPoint(b.x + b.width, b.y + b.height).matrixTransform(matrix);
  drag = {
    id: e.pointerId,
    el,
    old,
    pt,
    base: el.getAttribute("transform") || "",
    handle,
    origin,
    end,
    moved: false,
  };
  svg.setPointerCapture(e.pointerId);
  outline();
}
function pointerMove(e) {
  if (!drag || drag.id !== e.pointerId) return;
  e.preventDefault();
  const d = drag,
    pt = parentPoint(d.el, e.clientX, e.clientY),
    dx = pt.x - d.pt.x,
    dy = pt.y - d.pt.y;
  if (Math.hypot(dx, dy) < 1 && !d.moved) return;
  d.moved = true;
  let nx = dx,
    ny = dy;
  if (snapOn && !d.handle) {
    const b = boxRoot(d.el);
    if (b) {
      const cx = vb().width / 2,
        cy = vb().height / 2;
      if (Math.abs(b.x + b.w / 2 + nx - cx) <= 4) nx = cx - (b.x + b.w / 2);
      else nx = Math.round(nx / 20) * 20;
      if (Math.abs(b.y + b.h / 2 + ny - cy) <= 4) ny = cy - (b.y + b.h / 2);
      else ny = Math.round(ny / 20) * 20;
    }
  }
  if (d.handle) {
    let bw = d.end.x - d.origin.x,
      bh = d.end.y - d.origin.y;
    let denom = Math.max(bw * bw + bh * bh, 1),
      scale = Math.max(0.08, Math.min(12, 1 + (dx * bw + dy * bh) / denom));
    transform(
      d.el,
      "translate(" +
        d.origin.x +
        " " +
        d.origin.y +
        ") scale(" +
        scale +
        ") translate(" +
        -d.origin.x +
        " " +
        -d.origin.y +
        ")",
      d.base,
    );
  } else transform(d.el, "translate(" + nx + " " + ny + ")", d.base);
  outline();
}
function pointerEnd(e) {
  if (!drag || drag.id !== e.pointerId) return;
  const d = drag;
  drag = null;
  if (d.moved) {
    history.push(d.old);
    if (history.length > 30) history.shift();
    future = [];
    changed(d.handle ? "تم تغيير الحجم" : "تم تحريك العنصر");
  } else outline();
}
function mutate(fn, msg) {
  if (!selected) return;
  before();
  fn(selected);
  changed(msg);
}
function attr(k, v, msg) {
  mutate((el) => el.setAttribute(k, v), msg);
}
function moveTo(k, n) {
  if (!selected || !Number.isFinite(n)) return;
  const b = boxRoot(selected);
  if (!b) return;
  const p0 = new DOMPoint(b.x, b.y).matrixTransform(
      selected.parentNode.getScreenCTM().inverse().multiply(svg.getScreenCTM()),
    ),
    p1 = new DOMPoint(k === "x" ? n : b.x, k === "y" ? n : b.y).matrixTransform(
      selected.parentNode.getScreenCTM().inverse().multiply(svg.getScreenCTM()),
    );
  mutate(
    (el) =>
      transform(el, "translate(" + (p1.x - p0.x) + " " + (p1.y - p0.y) + ")"),
    "تم ضبط الموضع",
  );
}
function scale(f) {
  mutate((el) => {
    let b = el.getBBox(),
      m = el.transform.baseVal.consolidate()?.matrix || new DOMMatrix();
    let c = new DOMPoint(b.x + b.width / 2, b.y + b.height / 2).matrixTransform(
      m,
    );
    transform(
      el,
      "translate(" +
        c.x +
        " " +
        c.y +
        ") scale(" +
        f +
        ") translate(" +
        -c.x +
        " " +
        -c.y +
        ")",
    );
  }, "تم تغيير الحجم");
}
function translateList(list, dx, dy) {
  list.forEach((el) =>
    transform(el, `translate(${dx} ${dy})`, el.getAttribute("transform") || ""),
  );
}
function groupSelected() {
  const list = targets().filter((el) => svg.contains(el) && !isHidden(el));
  if (list.length < 2) {
    status("حدد عنصرين أو أكثر لتجميها.");
    return;
  }
  before();
  const g = make("g", { "data-name": "مجموعة" });
  list.forEach((el) => {
    const p = el.parentNode;
    if (!p) return;
    p.removeChild(el);
    g.appendChild(el);
  });
  svg.append(g);
  tagEditable(g);
  select(g);
  changed("تم تجميع العناصر. استخدم فك التجميع للعودة.");
}
function ungroupSelected() {
  if (!selected || selected.tagName.toLowerCase() !== "g") {
    status("حدد مجموعة لتفك تجميعها.");
    return;
  }
  const kids = [...selected.childNodes].filter(
    (n) => n.nodeType === 1 && n.hasAttribute("data-edit-id"),
  );
  if (!kids.length) {
    status("لا توجد عناصر قابلة للتفكيك داخل المجموعة.");
    return;
  }
  before();
  const parent = selected.parentNode;
  kids.forEach((k) => parent.insertBefore(k, selected));
  selected.remove();
  select(kids[0]);
  changed("تم فك التجميع.");
}
function alignSelected(mode) {
  const list = targets();
  if (!list.length) return;
  const boxes = list.map((el) => ({ el, b: boxRoot(el) })).filter((x) => x.b);
  if (!boxes.length) return;
  const minX = Math.min(...boxes.map((x) => x.b.x));
  const maxX = Math.max(...boxes.map((x) => x.b.x + x.b.w));
  const minY = Math.min(...boxes.map((x) => x.b.y));
  const maxY = Math.max(...boxes.map((x) => x.b.y + x.b.h));
  let tx = 0, ty = 0;
  if (mode === "left") tx = minX;
  else if (mode === "center") tx = (minX + maxX) / 2;
  else if (mode === "right") tx = maxX;
  else if (mode === "top") ty = minY;
  else if (mode === "middle") ty = (minY + maxY) / 2;
  else if (mode === "bottom") ty = maxY;
  before();
  boxes.forEach(({ el, b }) => {
    const dx = (mode === "left" || mode === "center" || mode === "right"
      ? (mode === "left" ? minX : mode === "right" ? maxX - b.w : (minX + maxX) / 2 - b.w / 2)
      : 0) - b.x;
    const dy = (mode === "top" || mode === "middle" || mode === "bottom"
      ? (mode === "top" ? minY : mode === "bottom" ? maxY - b.h : (minY + maxY) / 2 - b.h / 2)
      : 0) - b.y;
    if (dx || dy) transform(el, `translate(${dx} ${dy})`, el.getAttribute("transform") || "");
  });
  changed("تم محاذاة العناصر.");
}
function distributeSelected() {
  const list = targets();
  if (list.length < 3) {
    status("حدد ثلاثة عناصر أو أكثر للتوزيع.");
    return;
  }
  const boxes = list.map((el) => ({ el, b: boxRoot(el) })).filter((x) => x.b);
  if (boxes.length < 3) return;
  const byX = [...boxes].sort((a, b) => a.b.x - b.b.x);
  const byY = [...boxes].sort((a, b) => a.b.y - b.b.y);
  const gapX = (Math.max(...byX.map((x) => x.b.x + x.b.w)) - Math.min(...byX.map((x) => x.b.x)) - byX.reduce((s, x) => s + x.b.w, 0)) / (byX.length - 1);
  const gapY = (Math.max(...byY.map((x) => x.b.y + x.b.h)) - Math.min(...byY.map((x) => x.b.y)) - byY.reduce((s, x) => s + x.b.h, 0)) / (byY.length - 1);
  let cx = Math.min(...byX.map((x) => x.b.x));
  let cy = Math.min(...byY.map((x) => x.b.y));
  const tx = new Map(), ty = new Map();
  byX.forEach((x) => { tx.set(x.el, cx); cx += x.b.w + gapX; });
  byY.forEach((x) => { ty.set(x.el, cy); cy += x.b.h + gapY; });
  before();
  boxes.forEach(({ el, b }) => {
    const dx = (tx.get(el) ?? b.x) - b.x;
    const dy = (ty.get(el) ?? b.y) - b.y;
    if (dx || dy) transform(el, `translate(${dx} ${dy})`, el.getAttribute("transform") || "");
  });
  changed("تم توزيع العناصر بالتساوي.");
}
function lockSelected() {
  const list = targets();
  if (!list.length) return;
  const allLocked = list.every(isLocked);
  before();
  list.forEach((el) => {
    if (allLocked) el.removeAttribute("data-lock");
    else el.setAttribute("data-lock", "true");
  });
  changed(allLocked ? "تم إلغاء قفل العناصر." : "تم قفل العناصر.");
}
function cloneEditable(el) {
  const c = el.cloneNode(true);
  c.querySelectorAll("[data-edit-id]").forEach((n) => {
    n.removeAttribute("data-edit-id");
    n.removeAttribute("id");
    tagEditable(n);
  });
  c.removeAttribute("data-edit-id");
  c.removeAttribute("id");
  tagEditable(c);
  return c;
}
function duplicateSelected() {
  const list = targets();
  if (!list.length) return;
  before();
  const dx = vb().width * 0.03, dy = vb().height * 0.03;
  const clones = list.map((el) => {
    const c = cloneEditable(el);
    el.parentNode?.appendChild(c);
    transform(c, `translate(${dx} ${dy})`, c.getAttribute("transform") || "");
    return c;
  });
  select(clones[0]);
  changed("تم نسخ العناصر المحددة.");
}
function deleteSelected() {
  const list = targets();
  if (!list.length) return;
  before();
  list.forEach((el) => el.remove());
  multi.clear();
  selected = null;
  changed("تم حذف العناصر المحددة. التراجع متاح.");
}
function nudgeSelected(dx, dy) {
  const list = targets();
  if (!list.length) return;
  before();
  translateList(list, dx, dy);
  changed("تم تحريك العناصر.");
}
function toggle() {
  const list = targets();
  if (!list.length) return;
  before();
  list.forEach((el) =>
    isHidden(el)
      ? el.removeAttribute("display")
      : el.setAttribute("display", "none"),
  );
  changed("تم تغيير الظهور");
}
function add(el, behind = false) {
  before();
  tagEditable(el);
  if (behind) svg.prepend(el);
  else svg.append(el);
  select(el);
  changed("تمت إضافة العنصر");
}
function addShape(kind) {
  const v = vb();
  let w = v.width * 0.25,
    h = v.height * 0.12,
    x = v.width * 0.37,
    y = v.height * 0.44;
  if (kind === "rect")
    add(
      make("rect", {
        x,
        y,
        width: w,
        height: h,
        rx: 6,
        fill: "#ffffff",
        stroke: "#c9a54a",
        "stroke-width": Math.max(v.width / 450, 2),
        "data-name": "مستطيل جديد",
      }),
    );
  else
    add(
      make("circle", {
        cx: v.width / 2,
        cy: v.height / 2,
        r: Math.min(v.width, v.height) * 0.1,
        fill: "#c9a54a",
        "data-name": "دائرة جديدة",
      }),
    );
}
function selectLogo(id) {
  let e = svg?.querySelector("#" + id);
  if (e) {
    select(e);
    status("يمكنك الآن استبدال الشعار أو تحريكه أو حذفه.");
  } else status("لا يوجد هذا الشعار في القالب. يمكنك إضافة صورة جديدة.");
}
function draftKey() {
  return "media-studio-v3:" + data[current].path;
}
function download(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}
function exportSVG() {
  clearOverlay();
  const copy = svg.cloneNode(true),
    v = vb(),
    w = v.width,
    h = v.height;
  copy
    .querySelectorAll("[data-edit-id]")
    .forEach((e) => e.removeAttribute("data-edit-id"));
  copy.setAttribute(
    "width",
    data[current].print ? (w < h ? "210mm" : "297mm") : w,
  );
  copy.setAttribute(
    "height",
    data[current].print ? (w < h ? "297mm" : "210mm") : h,
  );
  const st = make("style");
  st.textContent = fontCSS;
  copy.prepend(st);
  outline();
  return { xml: new XMLSerializer().serializeToString(copy), w, h };
}
$("save").onclick = () => {
  const x = exportSVG();
  download(
    new Blob([x.xml], { type: "image/svg+xml;charset=utf-8" }),
    "تصميم_" + data[current].id + ".svg",
  );
  status("تم طلب تنزيل SVG.");
};
$("png").onclick = async () => {
  try {
    status("جاري تجهيز PNG…");
    await document.fonts.ready;
    const x = exportSVG(),
      url = URL.createObjectURL(
        new Blob([x.xml], { type: "image/svg+xml;charset=utf-8" }),
      ),
      im = new Image();
    im.src = url;
    await im.decode();
    const c = document.createElement("canvas");
    c.width = x.w;
    c.height = x.h;
    c.getContext("2d").drawImage(im, 0, 0, x.w, x.h);
    c.toBlob((b) => {
      if (b) {
        download(b, "تصميم_" + data[current].id + ".png");
        status("تم طلب تنزيل PNG.");
      } else status("تعذر التصدير.");
    }, "image/png");
    URL.revokeObjectURL(url);
  } catch (e) {
    status("تعذر تصدير PNG. استخدم SVG أو أعد المحاولة.");
    console.error(e);
  }
};
$("back").onclick = () => {
  $("tab-editor").classList.remove("open");
  $("tab-catalog").classList.remove("hide");
  window.scrollTo(0, 0);
};
$("deselect").onclick = () => select(null);
$("undo").onclick = undo;
$("redo").onclick = redo;
$("reset").onclick = () => {
  before();
  const h = history;
  const f = future;
  openTemplate(current);
  history = h;
  future = f;
  buttons();
  status("تمت استعادة القالب الأصلي. يمكنك التراجع عن الاستعادة.");
};
$("selectParty").onclick = () => selectLogo("logo-humat-alwatan");
$("selectParl").onclick = () => selectLogo("logo-parliament");
$("textValue").oninput = () => {
  if (!selected || selected.tagName.toLowerCase() !== "text") return;
  if (!textStart) {
    textStart = snap();
    history.push(textStart);
    if (history.length > 30) history.shift();
    future = [];
  }
  selected.textContent = $("textValue").value;
  outline();
  renderLayers();
  buttons();
  status("تم تعديل النص");
};
$("textValue").onblur = () => {
  textStart = null;
  refresh();
};
$("fontSize").onchange = () =>
  attr(
    "font-size",
    Math.max(5, Math.min(1000, Number($("fontSize").value) || 32)),
  );
$("fontFamily").onchange = () =>
  attr("font-family", $("fontFamily").value + ", Noto Sans Arabic, sans-serif");
$("bold").onclick = () =>
  attr(
    "font-weight",
    Number(selected?.getAttribute("font-weight") || 400) >= 600 ? 400 : 700,
  );
$("alignRight").onclick = () => attr("text-anchor", "start");
$("alignCenter").onclick = () => attr("text-anchor", "middle");
$("alignLeft").onclick = () => attr("text-anchor", "end");
$("fillColor").onchange = () => attr("fill", $("fillColor").value);
$("noFill").onclick = () => attr("fill", "none");
$("strokeColor").onchange = () => attr("stroke", $("strokeColor").value);
$("strokeWidth").onchange = () =>
  attr("stroke-width", Math.max(0, Number($("strokeWidth").value) || 0));
$("opacity").onpointerdown = () => {
  rangeStart = snap();
};
$("opacity").oninput = () => {
  if (selected) {
    if (!rangeStart) rangeStart = snap();
    selected.setAttribute("opacity", Number($("opacity").value) / 100);
    outline();
  }
};
$("opacity").onchange = () => {
  if (rangeStart) {
    history.push(rangeStart);
    future = [];
    rangeStart = null;
    changed("تم ضبط الشفافية");
  }
};
$("posX").onchange = () => moveTo("x", Number($("posX").value));
$("posY").onchange = () => moveTo("y", Number($("posY").value));
$("scaleDown").onclick = () => scale(0.9);
$("scaleUp").onclick = () => scale(1.1);
$("rotate").onclick = () =>
  mutate((el) => {
    let b = el.getBBox(),
      m = el.transform.baseVal.consolidate()?.matrix || new DOMMatrix(),
      c = new DOMPoint(b.x + b.width / 2, b.y + b.height / 2).matrixTransform(
        m,
      );
    transform(el, "rotate(15 " + c.x + " " + c.y + ")");
  }, "تم التدوير");
$("toggle").onclick = toggle;
$("raise").onclick = () =>
  mutate((el) => {
    const n = el.parentNode;
    n.append(el);
  }, "تم تقديم العنصر");
$("lower").onclick = () =>
  mutate((el) => {
    el.parentNode.prepend(el);
  }, "تم إرجاع العنصر");
$("delete").onclick = deleteSelected;
$("duplicate").onclick = duplicateSelected;
$("multiGroup").onclick = groupSelected;
$("multiUngroup").onclick = ungroupSelected;
$("multiLock").onclick = lockSelected;
$("multiDuplicate").onclick = duplicateSelected;
$("multiDelete").onclick = deleteSelected;
$("multiAlign").onclick = () => alignSelected($("alignMode").value);
$("multiDistribute").onclick = distributeSelected;
$("multiToggle").onclick = () => {
  if (!multiMode) {
    multi.clear();
    selected = null;
  }
  multiMode = !multiMode;
  $("multiToggle").classList.toggle("active", multiMode);
  status(multiMode ? "تحديد متعدد نشط: اضغط/انقر على العناصر لإضافتها أو إزالتها." : "تحديد متعدد مغلق.");
};
$("snapToggle").onclick = () => {
  snapOn = !snapOn;
  $("snapToggle").classList.toggle("active", snapOn);
  status(snapOn ? "التقاط التشغيل مفعّل (شبكة 20 ومركز الصفحة)." : "التقاط التشغيل معطّل.");
};
$("rulersToggle").onclick = () => {
  rulersOn = !rulersOn;
  $("rulers").classList.toggle("hide", !rulersOn);
  $("rulersToggle").classList.toggle("active", rulersOn);
  status(rulersOn ? "المساطر مفعّلة." : "المساطر معطّلة.");
};
$("versionBtn").onclick = () => {
  renderVersions();
  $("versionDialog").classList.remove("hide");
};
$("closeVersions").onclick = () => $("versionDialog").classList.add("hide");
$("saveVersion").onclick = async () => {
  versions.push({ xml: serialize(), label: `إصدار ${versions.length + 1}`, date: new Date().toISOString() });
  if (versions.length > 20) versions.shift();
  const persisted = await persistProjectVersions();
  renderVersions();
  status(persisted ? "تم حفظ إصدار لهذا المشروع." : "تعذر حفظ الإصدار محلياً.");
};
$("versionList").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-version]");
  if (!btn) return;
  const v = versions[Number(btn.dataset.version)];
  if (!v) return;
  before();
  restore(v);
  changed("تمت استعادة الإصدار المختار. التراجع متاح.");
  $("versionDialog").classList.add("hide");
});
function renderVersions() {
  const list = $("versionList");
  list.replaceChildren();
  if (!versions.length) {
    const p = document.createElement("p");
    p.className = "mini";
    p.textContent = "لا توجد إصدارات محفوظة بعد.";
    list.append(p);
    return;
  }
  versions.slice().reverse().forEach((v, i) => {
    const row = document.createElement("div");
    row.className = "version-item";
    const info = document.createElement("div");
    info.innerHTML = `<b>${v.label}</b><small>${new Date(v.date).toLocaleString("ar-EG")}</small>`;
    const actions = document.createElement("div");
    actions.className = "row";
    const restore = document.createElement("button");
    restore.textContent = "استعادة";
    restore.dataset.version = String(versions.length - 1 - i);
    restore.onclick = () => {};
    const del = document.createElement("button");
    del.textContent = "حذف";
    del.className = "ghost";
    del.onclick = async () => {
      versions.splice(Number(restore.dataset.version), 1);
      await persistProjectVersions();
      renderVersions();
      status("تم حذف الإصدار.");
    };
    actions.append(restore, del);
    row.append(info, actions);
    list.append(row);
  });
}
$("addText").onclick = () => {
  const v = vb(),
    t = make("text", {
      x: v.width / 2,
      y: v.height / 2,
      "font-size": Math.max(24, v.width * 0.05),
      "font-family": "Cairo, PackArabic, sans-serif",
      "font-weight": 700,
      fill: "#061344",
      "text-anchor": "middle",
      direction: "rtl",
      "data-name": "نص جديد",
    });
  t.textContent = "نص جديد";
  add(t);
};
$("addRect").onclick = () => addShape("rect");
$("addCircle").onclick = () => addShape("circle");
$("addBg").onclick = () => {
  const bg = svg.querySelector("#layer-background");
  if (bg) {
    select(bg);
    attr("fill", "#ffffff");
  } else
    add(
      make("rect", {
        id: "layer-background",
        width: vb().width,
        height: vb().height,
        fill: "#ffffff",
      }),
      true,
    );
};
$("removeBg").onclick = () => {
  const bg = svg.querySelector("#layer-background");
  if (bg) {
    select(bg);
    mutate((el) => el.setAttribute("fill", "none"), "تم جعل الخلفية شفافة");
  } else status("الخلفية شفافة بالفعل.");
};
function pick(mode) {
  fileMode = mode;
  $("file").value = "";
  $("file").click();
}
$("addImage").onclick = () => pick("add");
$("replaceImage").onclick = () => pick("replace");
$("imageFit").onchange = () => attr("preserveAspectRatio", $("imageFit").value);
$("file").onchange = () => {
  const f = $("file").files[0];
  if (!f) return;
  if (
    !["image/png", "image/jpeg", "image/webp"].includes(f.type) ||
    f.size > 20 * 1024 * 1024
  ) {
    status("اختر صورة PNG أو JPG أو WebP لا تتجاوز 20 ميجابايت.");
    return;
  }
  const replacing = fileMode === "replace" ? selected : null;
  const reader = new FileReader();
  reader.onload = () => {
    if (replacing && svg.contains(replacing)) {
      select(replacing);
      mutate((el) => {
        el.setAttribute("href", reader.result);
        el.removeAttributeNS("http://www.w3.org/1999/xlink", "href");
        el.setAttribute("preserveAspectRatio", "xMidYMid meet");
      }, "تم استبدال الصورة مع الحفاظ على مكانها.");
    } else {
      const v = vb();
      add(
        make("image", {
          x: v.width * 0.25,
          y: v.height * 0.25,
          width: v.width * 0.5,
          height: v.height * 0.5,
          href: reader.result,
          preserveAspectRatio: "xMidYMid meet",
          "data-name": f.name.slice(0, 60),
        }),
      );
    }
  };
  reader.readAsDataURL(f);
};
$("saveDraft").onclick = () => {
  try {
    localStorage.setItem(draftKey(), JSON.stringify(snap()));
    outline();
    $("loadDraft").classList.remove("hide");
    status("تم حفظ المسودة على هذا المتصفح فقط.");
  } catch (e) {
    outline();
    status("مساحة الحفظ غير كافية؛ حمّل SVG للاحتفاظ بالتعديلات.");
  }
};
$("loadDraft").onclick = () => {
  try {
    const d = JSON.parse(localStorage.getItem(draftKey()));
    if (!d?.xml) return;
    before();
    restore(d);
    changed("تم فتح المسودة.");
  } catch (e) {
    status("تعذر فتح المسودة.");
  }
};
document.addEventListener("keydown", (e) => {
  const editorVisible = $("tab-editor").classList.contains("active") || $("tab-editor").classList.contains("open");
  if (!editorVisible || ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) return;
  if (e.key === "Escape") select(null);
  if (e.key === "Delete") deleteSelected();
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") {
    e.preventDefault();
    duplicateSelected();
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "g") {
    e.preventDefault();
    if (e.shiftKey) ungroupSelected();
    else groupSelected();
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") {
    e.preventDefault();
    select(editable()[0] || null);
  }
  if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
    e.preventDefault();
    const step = e.shiftKey ? 10 : 1;
    const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
    const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
    nudgeSelected(dx, dy);
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
    e.preventDefault();
    if (e.shiftKey) redo();
    else undo();
  }
});
function loadSvgText(text, keepHistory = false) {
  $("preview").innerHTML = text;
  svg = $("preview").querySelector("svg");
  uid = 0;
  if (!keepHistory) {
    history = [];
    future = [];
  }
  selected = null;
  initSvg();
  refresh();
}

async function resolveMediaDataUrls(svgText) {
  const doc = new DOMParser().parseFromString(svgText, "image/svg+xml");
  if (doc.querySelector("parsererror")) return svgText;
  const svg = doc.documentElement;
  const imgs = [...svg.querySelectorAll("image")];
  for (const img of imgs) {
    const href = img.getAttribute("href") || "";
    if (!href.startsWith("media:")) continue;
    const id = decodeURIComponent(href.slice(6));
    const url = mediaMap.get(id);
    if (!url) continue;
    try {
      const blob = await (await fetch(url)).blob();
      img.setAttribute("href", await U.blobToDataUrl(blob));
    } catch (_) { /* keep reference */ }
  }
  return new XMLSerializer().serializeToString(svg);
}

function cleanSvg() {
  if (!svg) return "";
  const copy = svg.cloneNode(true);
  copy.querySelectorAll("[data-edit-id]").forEach((e) => e.removeAttribute("data-edit-id"));
  copy.querySelectorAll("[data-editor-overlay]").forEach((e) => e.remove());
  const v = vb();
  copy.setAttribute("width", String(Math.round(v.width)));
  copy.setAttribute("height", String(Math.round(v.height)));
  return new XMLSerializer().serializeToString(copy);
}

async function exportSVG(options = {}) {
  if (!svg) return { xml: "", w: 0, h: 0 };
  clearOverlay();
  const copy = svg.cloneNode(true);
  copy.querySelectorAll("[data-edit-id]").forEach((e) => e.removeAttribute("data-edit-id"));
  copy.querySelectorAll("[data-editor-overlay]").forEach((e) => e.remove());
  const v = vb();
  const w = Math.round(v.width);
  const h = Math.round(v.height);
  if (options.printSizes && project && project.print) {
    copy.setAttribute("width", w < h ? "210mm" : "297mm");
    copy.setAttribute("height", w < h ? "297mm" : "210mm");
  } else {
    copy.setAttribute("width", String(w));
    copy.setAttribute("height", String(h));
  }
  const st = make("style");
  st.textContent = fontCSS;
  copy.prepend(st);
  const raw = new XMLSerializer().serializeToString(copy);
  const xml = await resolveMediaDataUrls(raw);
  return { xml, w, h };
}

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

async function downloadSVG() {
  const x = await exportSVG({ printSizes: true });
  download(new Blob([x.xml], { type: "image/svg+xml;charset=utf-8" }), "تصميم_" + (project?.templateId || "design") + ".svg");
  status("تم تنزيل SVG (مع الوسائط المضمنة).");
}

async function downloadPNG() {
  try {
    status("جاري تجهيز PNG…");
    await document.fonts.ready;
    const x = await exportSVG();
    const url = URL.createObjectURL(new Blob([x.xml], { type: "image/svg+xml;charset=utf-8" }));
    const im = new Image();
    im.src = url;
    await im.decode();
    const c = document.createElement("canvas");
    c.width = x.w;
    c.height = x.h;
    const ctx = c.getContext("2d");
    ctx.drawImage(im, 0, 0, x.w, x.h);
    const blob = await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("empty"))), "image/png"));
    URL.revokeObjectURL(url);
    download(blob, "تصميم_" + (project?.templateId || "design") + ".png");
    status("تم تنزيل PNG.");
  } catch (e) {
    status("تعذر تصدير PNG. استخدم SVG أو أعد المحاولة.");
    console.error(e);
  }
}

function scheduleSave() {
  if (!project) return;
  clearTimeout(saveTimer);
  $("saveStatus").textContent = "جاري الحفظ المحلي…";
  saveTimer = setTimeout(() => saveProject({ silent: true }), 1200);
}

function safeBatchName(name, id) {
  const base = String(name || id || "design").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").trim().slice(0, 120);
  return base || String(id || "design");
}

async function exportProjectsBatch(ids, options = {}) {
  const format = options.format === "png" ? "png" : "svg";
  const maxDimension = Math.max(16, Math.min(8192, Number(options.maxDimension) || 4096));
  const list = Array.isArray(ids) && ids.length ? ids : (await ST.listProjects()).map((p) => p.id);
  if (!list.length) throw new Error("لا توجد مشاريع لتصديرها.");
  if (list.length > 100) throw new Error("عدد المشاريع كبير جداً (الحد 100).");
  const entries = [];
  const usedPaths = new Set();
  const uniqueBatchPath = (base, ext) => {
    let candidate = `projects/${base}.${ext}`;
    let n = 2;
    while (usedPaths.has(candidate)) {
      candidate = `projects/${base}-${n}.${ext}`;
      n += 1;
    }
    usedPaths.add(candidate);
    return candidate;
  };
  const manifest = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    format,
    maxDimension,
    count: 0,
    projects: []
  };
  if (format === "png") await document.fonts.ready;
  for (const id of list) {
    const p = await ST.loadProjectAssets(id);
    if (!p) continue;
    const oldSvg = svg;
    const oldProject = project;
    const oldMedia = mediaMap;
    const urls = [];
    try {
      project = p;
      mediaMap = new Map((p.media || []).filter((m) => m.blob).map((m) => {
        const url = URL.createObjectURL(m.blob);
        urls.push(url);
        return [m.id, url];
      }));
      const host = document.createElement("div");
      host.innerHTML = p.svg || "";
      svg = host.querySelector("svg");
      if (!svg) continue;
      const x = await exportSVG({});
      let data;
      let ext = "svg";
      let bytes = x.xml.length;
      let outW = p.width;
      let outH = p.height;
      if (format === "png") {
        if (!(p.width > 0 && p.height > 0)) throw new Error("مقاس المشروع غير صالح للـPNG.");
        const scale = Math.min(1, maxDimension / Math.max(p.width, p.height));
        outW = Math.max(1, Math.round(p.width * scale));
        outH = Math.max(1, Math.round(p.height * scale));
        const url = URL.createObjectURL(new Blob([x.xml], { type: "image/svg+xml;charset=utf-8" }));
        try {
          const img = new Image();
          img.src = url;
          await img.decode();
          const c = document.createElement("canvas");
          c.width = outW;
          c.height = outH;
          const ctx = c.getContext("2d");
          if (!ctx) throw new Error("تعذر الحصول على سياق canvas.");
          ctx.drawImage(img, 0, 0, outW, outH);
          const png = await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("PNG فارغ"))), "image/png"));
          data = new Uint8Array(await png.arrayBuffer());
          bytes = data.length;
        } finally {
          URL.revokeObjectURL(url);
        }
        ext = "png";
      } else {
        data = x.xml;
      }
      const path = uniqueBatchPath(safeBatchName(p.name, p.id), ext);
      entries.push({ path, data });
      manifest.projects.push({
        id: p.id,
        name: p.name || p.id,
        templateId: p.templateId || null,
        width: outW,
        height: outH,
        bytes,
        file: path,
        mime: format === "png" ? "image/png" : "image/svg+xml"
      });
    } finally {
      mediaMap = oldMedia;
      svg = oldSvg;
      project = oldProject;
      for (const url of urls) URL.revokeObjectURL(url);
    }
  }
  if (!entries.length) throw new Error("لا توجد وسائط صالحة للتصدير.");
  manifest.count = entries.length;
  entries.push({ path: "manifest.json", data: JSON.stringify(manifest, null, 2) });
  const blob = await window.MediaPackZip.createZip(entries);
  if (options.download !== false) {
    download(new Blob([blob], { type: "application/zip" }), `mediapack-batch-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.zip`);
    status(`تم تصدير ${entries.length} مشروعاً (${format}) في ملف ZIP.`);
  }
  return { count: manifest.count, manifest, entries: entries.map((e) => e.path), zip: blob };
}

async function saveProject(options = {}) {
  if (!project) return null;
  project.svg = cleanSvg();
  project.updatedAt = new Date().toISOString();
  try {
    const record = await ST.saveProject(project);
    const when = U.fmtDate(record.updatedAt);
    $("saveStatus").textContent = "تم الحفظ المحلي · " + when;
    if (!options.silent) toast("تم حفظ المشروع على هذا الجهاز.", "ok");
    return record;
  } catch (e) {
    const quota = e && (e.name === "QuotaExceededError" || /quota|مساحة|capacity/i.test(String(e.message || "")));
    $("saveStatus").textContent = quota ? "مساحة التخزين ممتلئة" : "تعذر الحفظ المحلي";
    status(quota
      ? "مساحة التخزين ممتلئة: لم يُحفظ المشروع. صدّر .mediapack أو حرّر مساحة، ثم حاول مرة أخرى. التعديلات تبقى في المعاينة."
      : "تعذر حفظ المشروع محلياً: " + e.message + " — حمّل SVG للاحتفاظ بالتعديلات.");
    console.error(e);
    return null;
  }
}

function changed(msg = "تم التعديل") {
  refresh();
  status(msg);
  scheduleSave();
}

function mutate(fn, msg) {
  if (!selected) return;
  before();
  fn(selected);
  changed(msg);
}

function resetProject() {
  if (!project) return;
  before();
  loadSvgText(currentBaseSvg, true);
  project.width = baseWidth;
  project.height = baseHeight;
  project.svg = currentBaseSvg;
  $("dimensions").textContent = `${baseWidth} × ${baseHeight}` + (project.print ? " · طباعة" : "");
  selected = null;
  changed("تمت استعادة نسخة المشروع الأصلية. يمكنك التراجع.");
}

function changeDimensions(newW, newH) {
  if (!project) return;
  const oldW = Number(project.width) || 1;
  const oldH = Number(project.height) || 1;
  newW = Math.round(Number(newW));
  newH = Math.round(Number(newH));
  if (!(newW > 0 && newH > 0) || (newW === oldW && newH === oldH)) return;
  before();
  const sx = newW / oldW;
  const sy = newH / oldH;
  svg.setAttribute("width", String(newW));
  svg.setAttribute("height", String(newH));
  svg.setAttribute("viewBox", `0 0 ${newW} ${newH}`);
  const bg = svg.querySelector("#layer-background");
  const content = [...svg.querySelectorAll(":scope > *")].filter((el) => el !== bg);
  if (content.length) {
    const g = make("g", {
      id: "layer-scale",
      transform: `translate(${newW / 2} ${newH / 2}) scale(${sx} ${sy}) translate(${-oldW / 2} ${-oldH / 2})`
    });
    content.forEach((el) => g.append(el));
    svg.append(g);
  }
  if (bg) {
    bg.setAttribute("width", String(newW));
    bg.setAttribute("height", String(newH));
  }
  project.width = newW;
  project.height = newH;
  project.svg = serialize();
  $("dimensions").textContent = `${newW} × ${newH}` + (project.print ? " · طباعة" : "");
  refresh();
  status("تم تغيير المقاس إلى " + newW + " × " + newH + " (المحتوى مُحجّم).");
}

async function loadProjectVersionsForCurrent() {
  if (!project?.id) return;
  try {
    const rec = await ST.loadProjectVersions(project.id);
    versions = rec?.versions || [];
    renderVersions();
  } catch (_) {
    versions = [];
  }
}
async function persistProjectVersions() {
  if (!project?.id) return false;
  try {
    await ST.saveProjectVersions(project.id, versions);
    return true;
  } catch (_) {
    return false;
  }
}

async function enterProject(p, options = {}) {
  project = p;
  $("versionDialog")?.classList.add("hide");
  mediaMap.forEach((u) => URL.revokeObjectURL(u));
  mediaMap = new Map();
  for (const m of p.media || []) if (m.blob) mediaMap.set(m.id, URL.createObjectURL(m.blob));
  current = data.findIndex((x) => String(x.id) === String(p.templateId));
  currentBaseSvg = p.svg;
  baseWidth = p.width;
  baseHeight = p.height;
  $("tab-catalog").classList.add("hide");
  $("tab-editor").classList.add("active", "open");
  $("tab-catalog").classList.remove("active");
  document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("active", b.dataset.tab === "editor"));
  $("name").value = p.name || "مشروع";
  $("dimensions").textContent = p.width + " × " + p.height + (p.print ? " · طباعة" : "");
  $("saveStatus").textContent = "جاهز للعمل";
  await loadProjectVersionsForCurrent();
  loadSvgText(p.svg);
  $("loadDraft")?.classList.add("hide");
  refresh();
  status("حدد أي عنصر من المعاينة أو قائمة الطبقات.");
  window.scrollTo({ top: 0, behavior: "instant" });
  if (!options.silent) saveProject({ silent: true });
}

async function openTemplate(i, options = {}) {
  const x = data[i];
  if (!x) return;
  const dim = sizeOf(x);
  const p = {
    id: options.projectId || U.uid("proj"),
    name: options.name || templateTitle(x),
    templateId: x.id,
    templateTitle: x.title,
    width: dim.width,
    height: dim.height,
    print: isPrint(x),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    svg: source(x),
    media: [],
    settings: {},
    previewUrl: null
  };
  await enterProject(p);
}

async function openStoredProject(id) {
  const full = await ST.loadProjectAssets(id);
  if (!full) {
    toast("المشروع غير موجود أو تعذر قراءته.", "danger");
    return null;
  }
  await enterProject(full);
  return full;
}

async function onRelinkFiles(event) {
  const files = Array.from(event.target.files || []);
  const slots = Array.from(document.querySelectorAll("#preview g[data-missing-id]"));
  if (!files.length || !slots.length) {
    event.target.value = "";
    return;
  }
  let done = 0;
  let failed = 0;
  for (let i = 0; i < Math.min(files.length, slots.length); i += 1) {
    const file = files[i];
    const slot = slots[i];
    if (!file.type.startsWith("image/")) {
      failed += 1;
      continue;
    }
    try {
      const bmp = await U.decodeImage(file);
      const id = slot.dataset.missingId || U.uid("med");
      let media = project.media.find((m) => m.id === id);
      if (!media) {
        media = { id, name: file.name, type: file.type, size: file.size, blob: null, width: bmp.width, height: bmp.height };
        project.media.push(media);
      } else {
        media.name = file.name;
        media.type = file.type;
        media.size = file.size;
        media.width = bmp.width;
        media.height = bmp.height;
        media.blob = file;
      }
      const url = URL.createObjectURL(file);
      mediaMap.set(id, url);
      const rect = slot.querySelector("rect");
      const x = Number(rect?.getAttribute("x") || 0);
      const y = Number(rect?.getAttribute("y") || 0);
      const w = Number(rect?.getAttribute("width") || 120);
      const h = Number(rect?.getAttribute("height") || 80);
      const img = document.createElementNS("http://www.w3.org/2000/svg", "image");
      img.setAttribute("href", `media:${id}`);
      img.setAttribute("x", String(x));
      img.setAttribute("y", String(y));
      img.setAttribute("width", String(w));
      img.setAttribute("height", String(h));
      img.setAttribute("preserveAspectRatio", "xMidYMid meet");
      slot.replaceWith(img);
      done += 1;
      bmp.close?.();
    } catch (err) {
      failed += 1;
      console.warn("relink failed", file.name, err);
    }
  }
  project.svg = cleanSvg();
  const remaining = document.querySelectorAll("#preview g[data-missing-id]").length;
  project.missingMedia = Array.from(document.querySelectorAll("#preview g[data-missing-id]")).map((g) => g.dataset.missingFile || g.dataset.missingId || "");
  project.warnings = Array.isArray(project.warnings) ? project.warnings : [];
  if (remaining) project.warnings.push(`تبقّى ${remaining} وسط ناقص.`);
  await saveProject({ silent: true });
  event.target.value = "";
  toast(done ? `تم ربط ${done} وسط${done > 1 ? "ا" : ""}.${failed ? ` فشل ${failed}.` : ""}` : "تعذر ربط الوسائط المختارة.", failed ? "warn" : "ok", 6000);
}

async function importMediapackFile(file) {
  let res;
  try {
    res = await MP.importMediapack(file, {
      onProgress: (p) => { $("saveStatus").textContent = "جاري استيراد الحزمة… " + Math.round(p * 100) + "%"; }
    });
  } catch (e) {
    $("saveStatus").textContent = "تعذر الاستيراد.";
    toast("تعذر استيراد الحزمة: " + e.message, "danger", 9000);
    return null;
  }
  // Never overwrite an existing project that already uses the imported id.
  let target = res.project;
  const existing = await ST.getProject(target.id);
  if (existing) {
    const base = target.id;
    let id = base;
    let n = 1;
    while (await ST.getProject(id)) {
      id = `${base}_imp_${Date.now().toString(36)}_${n}`;
      n += 1;
      if (n > 200) throw new Error('تعذر إنشاء معرف مستورد غير حصري.');
    }
    target = {
      ...res.project,
      id,
      name: `${res.project.name} (استيراد)`,
      importedFromId: res.project.id,
      importedAt: new Date().toISOString()
    };
    res.warnings = (res.warnings || []).concat(`تم الاستيراد كنسخة جديدة (${id}) للحفاظ على المشروع القديم.`);
  }
  await enterProject(target);
  try { await ST.saveProject(target); } catch (_) { /* non-blocking */ }
  const missingCount = (res.missing || []).length;
  if (missingCount) {
    toast(`تم استيراد المشروع مع ${missingCount} وسط ناقص. اضغط «ربط الناقص» لربط ملفاتك.`, "warn", 9000);
  } else if (res.warnings && res.warnings.length) {
    toast(res.warnings.join(" "), "warn", 6000);
  } else {
    toast("تم استيراد المشروع واستعادة جميع العناصر.", "ok");
  }
  return res;
}

async function exportMediapackProject(full) {
  if (!project) return null;
  project.svg = cleanSvg();
  const { blob, manifest } = await MP.exportMediapack(project, { full });
  download(blob, MP.exportFileName(project.name, full));
  await ST.saveProject(project).catch(() => { /* non-blocking */ });
  toast(full ? "تم تصدير المشروع الكامل (.mediapack)." : "تم تصدير المشروع الخفيف (بلا وسائط).", "ok");
  return manifest;
}

function printHtmlEscape(s) {
  return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

async function buildPrintHtml() {
  if (!project) return "";
  const x = await exportSVG({ printSizes: true });
  const isPrint = !!project.print;
  const pageW = isPrint ? (project.width < project.height ? "210mm" : "297mm") : x.w + "px";
  const pageH = isPrint ? (project.width < project.height ? "297mm" : "210mm") : x.h + "px";
  const fontFace = [
    ["400", "Cairo-400.ttf"],
    ["700", "Cairo-700.ttf"],
    ["900", "Cairo-900.ttf"]
  ].map(([w, f]) => `@font-face{font-family:'Cairo';src:url('fonts/${f}') format('truetype');font-weight:${w};font-display:block}`).join("\n");
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<title>${printHtmlEscape(project.name)}</title>
<base href="${location.href}">
<style>
${fontFace}
${fontCSS}
@page{size:${pageW} ${pageH};margin:0}
html,body{margin:0;padding:0;background:#fff}
.sheet{width:${pageW};height:${pageH};display:block;background:#fff;overflow:hidden}
.sheet svg{width:100%;height:100%;display:block}
</style></head><body><div class="sheet">${x.xml}</div></body></html>`;
}

function openPrintPreview() {
  if (!project) return;
  $("printModal").classList.remove("hide");
  $("printFrame").srcdoc = "";
  buildPrintHtml().then((html) => { $("printFrame").srcdoc = html; });
  status("جاري تجهيز معاينة الطباعة…");
}

function closePrint() { $("printModal").classList.add("hide"); }

function doPrint() {
  try {
    const w = $("printFrame").contentWindow;
    w.focus();
    w.print();
  } catch (e) {
    status("تعذر فتح طباعة المتصفح.");
  }
}

function init(catalog) {
  data = catalog.records || [];
  assets = catalog.assets || {};
  fontCSS = catalog.fontCSS || "";
  if (fontCSS && !document.getElementById("v3-font-style")) {
    const st = document.createElement("style");
    st.id = "v3-font-style";
    st.textContent = fontCSS;
    document.head.append(st);
  }
  // Image picker now stores blobs as media records instead of data URLs.
  $("file").onchange = async () => {
    const f = $("file").files[0];
    if (!f) return;
    if (!["image/png", "image/jpeg", "image/webp", "image/avif"].includes(f.type) || f.size > 40 * 1024 * 1024) {
      status("اختر صورة PNG/JPG/WebP/AVIF لا تتجاوز 40 ميجابايت.");
      return;
    }
    const replacing = fileMode === "replace" ? selected : null;
    try {
      const bmp = await U.decodeImage(f);
      const media = {
        id: U.uid("med"),
        name: f.name,
        type: f.type,
        size: f.size,
        sha256: await U.sha256Hex(f),
        blob: f,
        width: bmp.width,
        height: bmp.height
      };
      bmp.close?.();
      mediaMap.set(media.id, URL.createObjectURL(f));
      if (project) project.media.push(media);
      if (replacing && svg.contains(replacing)) {
        select(replacing);
        mutate((el) => {
          el.setAttribute("href", "media:" + media.id);
          el.removeAttributeNS("http://www.w3.org/1999/xlink", "href");
          el.setAttribute("preserveAspectRatio", "xMidYMid meet");
        }, "تم استبدال الصورة مع الحفاظ على مكانها.");
      } else {
        const v = vb();
        add(make("image", {
          x: v.width * 0.25,
          y: v.height * 0.25,
          width: v.width * 0.5,
          height: v.height * 0.5,
          href: "media:" + media.id,
          preserveAspectRatio: "xMidYMid meet",
          "data-name": f.name.slice(0, 60)
        }));
      }
    } catch (e) {
      status("تعذر قراءة الصورة: " + e.message);
    }
  };
  $("save").onclick = downloadSVG;
  $("png").onclick = downloadPNG;
  $("reset").onclick = resetProject;
  $("saveDraft")?.classList.add("hide");
  $("loadDraft")?.classList.add("hide");
  $("sizeBtn")?.addEventListener("click", () => {
    if (!project) return;
    $("sizeW").value = project.width;
    $("sizeH").value = project.height;
    $("sizeModal")?.classList.remove("hide");
  });
  $("sizeClose")?.addEventListener("click", () => $("sizeModal")?.classList.add("hide"));
  $("sizeCancel")?.addEventListener("click", () => $("sizeModal")?.classList.add("hide"));
  $("sizeApply")?.addEventListener("click", () => {
    const w = Number($("sizeW").value);
    const h = Number($("sizeH").value);
    if (!(w >= 16 && h >= 16 && w <= 8192 && h <= 8192)) {
      toast("أدخل مقاساً صالحاً (16–8192px).", "warn");
      return;
    }
    changeDimensions(w, h);
    $("sizeModal")?.classList.add("hide");
  });
  $("saveProject")?.addEventListener("click", () => saveProject());
  $("exportFull")?.addEventListener("click", () => exportMediapackProject(true));
  $("exportLight")?.addEventListener("click", () => exportMediapackProject(false));
  $("batchExport")?.addEventListener("click", async () => {
    const format = $("batchFormat")?.value === "png" ? "png" : "svg";
    if (!confirm(`تصدير جميع المشاريع المحفوظة إلى ملف ZIP (${format.toUpperCase()})؟`)) return;
    try {
      const r = await exportProjectsBatch(undefined, { format });
      toast(`تم تصدير ${r.count} مشروعاً إلى ZIP.`, "ok");
    } catch (e) {
      toast("تعذر تصدير الدفعة: " + e.message, "danger");
    }
  });
  $("openProject")?.addEventListener("click", () => window.MediaPackApp?.openProjectPicker());
  $("importProject")?.addEventListener("click", () => $("importFile")?.click());
  $("relinkBtn")?.addEventListener("click", () => {
    const slots = document.querySelectorAll("#preview g[data-missing-id]");
    if (!slots.length) {
      toast("لا توجد وسائط ناقصة في هذا المشروع.", "ok");
      return;
    }
    $("relinkInput")?.click();
  });
  $("relinkInput")?.addEventListener("change", onRelinkFiles);
  $("importFile")?.addEventListener("change", (e) => {
    const f = e.target.files?.[0];
    if (f) importMediapackFile(f);
    e.target.value = "";
  });
  $("pdf")?.addEventListener("click", (e) => { e.preventDefault(); openPrintPreview(); });
  $("printDo")?.addEventListener("click", doPrint);
  $("printClose")?.addEventListener("click", closePrint);
  $("printFrame")?.addEventListener("load", () => {
    const w = $("printFrame").contentWindow;
    if (w?.document?.fonts?.ready) w.document.fonts.ready.then(() => { $("printDo").disabled = false; }).catch(() => {});
  });
  $("textValue")?.addEventListener("input", () => scheduleSave());
  return {
    init,
    openTemplate,
    openStoredProject,
    importMediapackFile,
    saveProject,
    exportMediapackProject,
    exportSVG,
    downloadSVG,
    downloadPNG,
    buildPrintHtml,
    openPrintPreview,
    getProject: () => project,
    getMediaMap: () => mediaMap,
    exportProjectsBatch
  };
}
window.MediaPackEditor = {
  init,
  openTemplate,
  openStoredProject,
  importMediapackFile,
  saveProject,
  exportMediapackProject,
  buildPrintHtml,
  openPrintPreview,
  exportProjectsBatch,
  getProject: () => project,
  getMediaMap: () => mediaMap
};
