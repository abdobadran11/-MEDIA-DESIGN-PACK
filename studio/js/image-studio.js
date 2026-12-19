/* image-studio.js — browser-only image editing: crop, rotate, flip, resize,
   frames, text watermarks, merging and batch export. No uploads. */
'use strict';

(function () {
  const U = window.MediaPackUtil;
  const ZIP = window.MediaPackZip;
  const $ = (id) => document.getElementById(id);

  const images = [];
  const MAX_FILES = 200;
  const MAX_DIM = 12000;
  const MAX_PIXELS = 120000000;
  let currentId = null;
  let undoStack = [];
  let cropMode = false;
  let drag = null;
  let cropRect = null;

  function current() {
    return images.find((i) => i.id === currentId) || images[0] || null;
  }

  function pushUndo() {
    undoStack.push(
      images.map((i) => ({
        id: i.id, crop: { ...i.crop }, rotation: i.rotation,
        flipH: i.flipH, flipV: i.flipV, frame: i.frame ? { ...i.frame } : null,
        watermark: i.watermark ? { ...i.watermark } : null,
        resizeW: i.resizeW, resizeH: i.resizeH
      })).concat([{ __current: currentId }])
    );
    if (undoStack.length > 40) undoStack.shift();
  }

  function undo() {
    if (!undoStack.length) return;
    const snap = undoStack.pop();
    const last = snap.pop();
    currentId = last.__current;
    for (const s of snap) {
      const img = images.find((i) => i.id === s.id);
      if (!img) continue;
      img.crop = { ...s.crop };
      img.rotation = s.rotation;
      img.flipH = s.flipH;
      img.flipV = s.flipV;
      img.frame = s.frame ? { ...s.frame } : null;
      img.watermark = s.watermark ? { ...s.watermark } : null;
      img.resizeW = s.resizeW;
      img.resizeH = s.resizeH;
    }
    renderList();
    renderCurrent();
    U.toast("تم التراجع.", "ok");
  }

  function resetImage(img) {
    img.crop = { x: 0, y: 0, w: img.bmp.width, h: img.bmp.height };
    img.rotation = 0;
    img.flipH = false;
    img.flipV = false;
    img.frame = null;
    img.watermark = null;
    img.resizeW = 0;
    img.resizeH = 0;
  }

  function makeWork(img) {
    const c = img.crop;
    const rot90 = img.rotation === 90 || img.rotation === 270;
    const w = Math.max(1, Math.round(c.w));
    const h = Math.max(1, Math.round(c.h));
    const outW = rot90 ? h : w;
    const outH = rot90 ? w : h;
    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext("2d");
    ctx.translate(outW / 2, outH / 2);
    ctx.rotate((img.rotation * Math.PI) / 180);
    if (img.flipH) ctx.scale(-1, 1);
    if (img.flipV) ctx.scale(1, -1);
    ctx.drawImage(img.bmp, c.x, c.y, c.w, c.h, -outW / 2, -outH / 2, outW, outH);
    return canvas;
  }

  function roundRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function drawWatermark(ctx, W, H, wm) {
    const text = String(wm.text || "").trim();
    if (!text) return;
    const size = Math.max(6, (wm.size || 48) * (W / 1000));
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, Number(wm.opacity ?? 1)));
    ctx.font = `700 ${size}px Cairo, "Noto Sans Arabic", sans-serif`;
    ctx.fillStyle = wm.color || "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const margin = Math.max(8, W * 0.035);
    const wmW = ctx.measureText(text).width;
    const x = wm.position === "top" ? margin + wmW / 2 : wm.position === "bottom" ? W - margin - wmW / 2 : W / 2;
    const y = wm.position === "bottom" ? H - margin : wm.position === "top" ? margin + size : H / 2;
    if (wm.tile) {
      const step = Math.max(size * 3, wmW * 1.6);
      for (let yy = size; yy < H; yy += step) {
        for (let xx = size; xx < W; xx += step) {
          ctx.save();
          ctx.translate(xx, yy);
          ctx.rotate(-Math.PI / 18);
          ctx.fillText(text, 0, 0);
          ctx.restore();
        }
      }
    } else {
      ctx.fillText(text, x, y);
    }
    ctx.restore();
  }

  function compose(img, work) {
    const fr = img.frame;
    const pad = fr ? Number(fr.padding || 0) + Number(fr.width || 0) : 0;
    const padB = fr ? Number(fr.paddingBottom || fr.padding || 0) + Number(fr.width || 0) : 0;
    const W = Math.max(1, work.width + pad * 2);
    const H = Math.max(1, work.height + pad + padB);
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (fr) {
      ctx.fillStyle = fr.color || "#ffffff";
      ctx.fillRect(0, 0, W, H);
      if (Number(fr.radius || 0) > 0) {
        ctx.save();
        roundRect(ctx, 0, 0, W, H, Number(fr.radius));
        ctx.clip();
        ctx.fillStyle = fr.color || "#ffffff";
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }
    }
    const dx = pad;
    const dy = pad + padB;
    if (fr && Number(fr.radius || 0) > 0) {
      ctx.save();
      roundRect(ctx, dx, dy, work.width, work.height, Math.max(0, Number(fr.radius) - Number(fr.width || 0)));
      ctx.clip();
    }
    ctx.drawImage(work, dx, dy, work.width, work.height);
    if (fr && Number(fr.radius || 0) > 0) ctx.restore();
    if (img.watermark && img.watermark.enabled) drawWatermark(ctx, W, H, img.watermark);
    return canvas;
  }

  function renderCanvas(img, maxDim = 2400) {
    const work = makeWork(img);
    const composed = compose(img, work);
    let W = composed.width;
    let H = composed.height;
    if (img.resizeW || img.resizeH) {
      if (img.resizeW && img.resizeH) {
        W = Math.max(1, Math.round(img.resizeW));
        H = Math.max(1, Math.round(img.resizeH));
      } else if (img.resizeW) {
        W = Math.max(1, Math.round(img.resizeW));
        H = Math.max(1, Math.round((W * composed.height) / composed.width));
      } else {
        H = Math.max(1, Math.round(img.resizeH));
        W = Math.max(1, Math.round((H * composed.width) / composed.height));
      }
    }
    const scale = Math.min(1, maxDim / Math.max(W, H));
    W = Math.max(1, Math.round(W * scale));
    H = Math.max(1, Math.round(H * scale));
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(composed, 0, 0, W, H);
    return { canvas, work, composed, W, H, scale, pad: img.frame ? Number(img.frame.padding || 0) + Number(img.frame.width || 0) : 0, padB: img.frame ? Number(img.frame.paddingBottom || img.frame.padding || 0) + Number(img.frame.width || 0) : 0 };
  }

  function renderCurrent() {
    const img = current();
    const canvas = $("imgCanvas");
    if (!img) {
      canvas.width = 800;
      canvas.height = 600;
      $("imgInfo").textContent = "لا توجد صور. أضف صورة أولاً.";
      return;
    }
    const maxDim = Number($("imgMaxDim").value) || 2400;
    const r = renderCanvas(img, maxDim);
    canvas.width = r.W;
    canvas.height = r.H;
    canvas.getContext("2d").drawImage(r.canvas, 0, 0);
    img.layout = {
      offsetX: r.pad * r.scale,
      offsetY: (r.pad + r.padB) * r.scale,
      mediaW: r.work.width * r.scale,
      mediaH: r.work.height * r.scale,
      scale: r.scale,
      canvasW: r.W,
      canvasH: r.H
    };
    $("imgInfo").textContent = `${img.name} · ${img.bmp.width}×${img.bmp.height} → ${r.W}×${r.H}px`;
  }

  function renderList() {
    const wrap = $("imgList");
    wrap.replaceChildren();
    if (!images.length) {
      wrap.innerHTML = '<p class="mini">لا توجد صور بعد.</p>';
      return;
    }
    for (const img of images) {
      const item = document.createElement("div");
      item.className = "thumb-item" + (img.id === currentId ? " active" : "");
      const url = URL.createObjectURL(img.blob);
      const im = document.createElement("img");
      im.src = url;
      im.alt = img.name;
      im.loading = "lazy";
      const name = document.createElement("div");
      name.className = "tname";
      name.textContent = img.name;
      const acts = document.createElement("div");
      acts.className = "tacts";
      const sel = document.createElement("button");
      sel.textContent = "تعديل";
      sel.onclick = () => { currentId = img.id; cropMode = false; renderList(); renderCurrent(); };
      const del = document.createElement("button");
      del.textContent = "حذف";
      del.onclick = () => {
        pushUndo();
        URL.revokeObjectURL(url);
        images.splice(images.indexOf(img), 1);
        if (!images.length) currentId = null;
        else currentId = images[Math.min(images.indexOf(img), images.length - 1)].id;
        renderList();
        renderCurrent();
      };
      acts.append(sel, del);
      item.append(im, name, acts);
      wrap.append(item);
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    }
  }

  async function loadFiles(fileList) {
    const all = Array.from(fileList || []).filter((f) => f.type && f.type.startsWith("image/"));
    if (!all.length) return U.toast("لا توجد صور صالحة.", "warn");
    if (images.length + all.length > MAX_FILES) {
      return U.toast(`عدد الصور يتجاوز الحد (${MAX_FILES}). أزل صوراً أولاً.`, "warn");
    }
    const accepted = [];
    let rejected = 0;
    for (const f of all) {
      try {
        const bmp = await U.decodeImage(f);
        if (bmp.width > MAX_DIM || bmp.height > MAX_DIM || bmp.width * bmp.height > MAX_PIXELS) {
          rejected++;
          continue;
        }
        accepted.push({
          id: U.uid("img"),
          file: f,
          blob: f,
          bmp,
          name: f.name,
          crop: { x: 0, y: 0, w: bmp.width, h: bmp.height },
          rotation: 0,
          flipH: false,
          flipV: false,
          frame: null,
          watermark: null,
          resizeW: 0,
          resizeH: 0,
          layout: null
        });
      } catch (_) {
        rejected++;
      }
    }
    if (!accepted.length) return U.toast("تعذر قراءة أي صورة.", "warn");
    pushUndo();
    for (const img of accepted) images.push(img);
    if (rejected) U.toast(`تم تجاهل ${rejected} ملف/ملفات غير صالحة أو كبيرة.`, "warn");
    currentId = images[images.length - 1].id;
    renderList();
    renderCurrent();
  }

  function mediaPointToOriginal(x, y, img, r) {
    // Convert a canvas point (in output canvas pixels) to original image coordinates.
    const mediaX = (x - r.offsetX) / r.scale;
    const mediaY = (y - r.offsetY) / r.scale;
    // Work is the cropped+rotated+flattened image. Invert rotation/flip.
    const rot = ((-img.rotation * Math.PI) / 180);
    const cx = r.work.width / 2;
    const cy = r.work.height / 2;
    let dx = mediaX - cx;
    let dy = mediaY - cy;
    let rx = dx * Math.cos(rot) - dy * Math.sin(rot);
    let ry = dx * Math.sin(rot) + dy * Math.cos(rot);
    if (img.flipH) rx = -rx;
    if (img.flipV) ry = -ry;
    rx += cx;
    ry += cy;
    const crop = img.crop;
    const origX = crop.x + (rx / r.work.width) * crop.w;
    const origY = crop.y + (ry / r.work.height) * crop.h;
    return { x: origX, y: origY };
  }

  function pointerPos(e) {
    const canvas = $("imgCanvas");
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (canvas.width / rect.width),
      y: (e.clientY - rect.top) * (canvas.height / rect.height)
    };
  }

  function setupCrop() {
    const canvas = $("imgCanvas");
    if (canvas.dataset.cropBound === "1") return;
    canvas.dataset.cropBound = "1";
    canvas.addEventListener("pointerdown", (e) => {
      if (!cropMode) return;
      const img = current();
      if (!img) return;
      if (img.rotation !== 0 || img.flipH || img.flipV) {
        U.toast("أنجز التدوير/العكس أولاً ثم استخدم القص.", "warn");
        return;
      }
      e.preventDefault();
      const p = pointerPos(e);
      drag = { x: p.x, y: p.y, x2: p.x, y2: p.y };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!drag) return;
      const p = pointerPos(e);
      drag.x2 = p.x;
      drag.y2 = p.y;
      const img = current();
      if (!img || !img.layout) return;
      const r = renderCanvas(img, Number($("imgMaxDim").value) || 2400);
      const c = $("imgCanvas");
      c.width = r.W;
      c.height = r.H;
      c.getContext("2d").drawImage(r.canvas, 0, 0);
      img.layout = {
        offsetX: r.pad * r.scale, offsetY: (r.pad + r.padB) * r.scale,
        mediaW: r.work.width * r.scale, mediaH: r.work.height * r.scale,
        scale: r.scale, canvasW: r.W, canvasH: r.H
      };
      const ctx = c.getContext("2d");
      ctx.strokeStyle = "#c9a54a";
      ctx.lineWidth = 3;
      ctx.strokeRect(Math.min(drag.x, drag.x2), Math.min(drag.y, drag.y2), Math.abs(drag.x2 - drag.x), Math.abs(drag.y2 - drag.y));
    });
    canvas.addEventListener("pointerup", (e) => {
      if (!drag) return;
      const img = current();
      const p = pointerPos(e);
      drag.x2 = p.x;
      drag.y2 = p.y;
      const x = Math.min(drag.x, drag.x2);
      const y = Math.min(drag.y, drag.y2);
      const w = Math.abs(drag.x2 - drag.x);
      const h = Math.abs(drag.y2 - drag.y);
      drag = null;
      if (w < 8 || h < 8) {
        renderCurrent();
        return;
      }
      const r = img.layout;
      const a = mediaPointToOriginal(x, y, img, r);
      const b = mediaPointToOriginal(x + w, y + h, img, r);
      const nx = Math.min(a.x, b.x);
      const ny = Math.min(a.y, b.y);
      const nw = Math.abs(b.x - a.x);
      const nh = Math.abs(b.y - a.y);
      pushUndo();
      img.crop = {
        x: Math.max(0, Math.min(img.bmp.width - 1, nx)),
        y: Math.max(0, Math.min(img.bmp.height - 1, ny)),
        w: Math.max(1, Math.min(img.bmp.width - nx, nw)),
        h: Math.max(1, Math.min(img.bmp.height - ny, nh))
      };
      cropMode = false;
      canvas.classList.remove("crop");
      $("imgCrop").textContent = "قص (سحب)";
      renderCurrent();
      U.toast("تم القص. استخدم تراجع للعودة.", "ok");
    });
    canvas.addEventListener("pointercancel", () => { drag = null; renderCurrent(); });
  }

  function setToolTitle(t) { $("imgToolTitle").textContent = t; }
  function showTool(html) { $("imgToolBody").innerHTML = html; $("imgToolPanel").classList.remove("hide"); }
  function hideTool() { $("imgToolPanel").classList.add("hide"); }

  function framePanel() {
    showTool(`
      <label for="fPreset">نوع الإطار</label>
      <select id="fPreset">
        <option value="none">بدون إطار</option>
        <option value="border">حدود</option>
        <option value="rounded">زوايا مستديرة</option>
        <option value="polaroid">بولارويد</option>
      </select>
      <label for="fWidth">سمك الحد (px)</label>
      <input id="fWidth" type="number" min="0" max="200" value="16">
      <label for="fColor">لون الإطار</label>
      <input id="fColor" type="color" value="#061344">
      <label for="fPadding">حشوة داخلية (px)</label>
      <input id="fPadding" type="number" min="0" max="200" value="16">
      <label for="fPaddingB">هامش سفلي (px)</label>
      <input id="fPaddingB" type="number" min="0" max="300" value="0">
      <div class="row"><button id="fApply" class="primary">تطبيق الإطار</button></div>
    `);
    $("fApply").onclick = () => {
      const img = current();
      if (!img) return;
      const preset = $("fPreset").value;
      if (preset === "none") {
        img.frame = null;
      } else {
        const width = Number($("fWidth").value) || 0;
        let padding = Number($("fPadding").value) || 0;
        let padB = Number($("fPaddingB").value) || 0;
        if (preset === "polaroid") { padding = 40; padB = 90; }
        if (preset === "border" || preset === "rounded") { padding = padding || width; }
        img.frame = {
          preset,
          width,
          color: $("fColor").value,
          radius: preset === "rounded" ? Math.max(18, width * 2) : 0,
          padding,
          paddingBottom: padB
        };
      }
      pushUndo();
      renderCurrent();
      U.toast("تم تطبيق الإطار.", "ok");
    };
  }

  function watermarkPanel() {
    showTool(`
      <label for="wmText">نص العلامة المائية</label>
      <input id="wmText" type="text" value="MEDIAPACK">
      <div class="two">
        <div><label for="wmSize">الحجم</label><input id="wmSize" type="number" min="4" max="400" value="64"></div>
        <div><label for="wmOpacity">الشفافية</label><input id="wmOpacity" type="number" min="0" max="1" step="0.05" value="0.8"></div>
      </div>
      <div class="two">
        <div><label for="wmColor">اللون</label><input id="wmColor" type="color" value="#ffffff"></div>
        <div><label for="wmPosition">الموضع</label>
          <select id="wmPosition">
            <option value="bottom">أسفل</option>
            <option value="top">أعلى</option>
            <option value="center">وسط</option>
          </select>
        </div>
      </div>
      <label class="check"><input type="checkbox" id="wmTile"> تكرار (تيل)</label>
      <div class="row"><button id="wmApply" class="primary">تطبيق العلامة المائية</button></div>
    `);
    $("wmApply").onclick = () => {
      const img = current();
      if (!img) return;
      img.watermark = {
        enabled: true,
        text: $("wmText").value,
        size: Number($("wmSize").value) || 48,
        color: $("wmColor").value,
        opacity: Number($("wmOpacity").value),
        position: $("wmPosition").value,
        tile: $("wmTile").checked
      };
      pushUndo();
      renderCurrent();
      U.toast("تمت إضافة العلامة المائية.", "ok");
    };
  }

  function resizePanel() {
    showTool(`
      <label for="rsW">العرض (0 = تلقائي)</label>
      <input id="rsW" type="number" min="0" max="8192" value="0">
      <label for="rsH">الارتفاع (0 = تلقائي)</label>
      <input id="rsH" type="number" min="0" max="8192" value="0">
      <div class="row"><button id="rsApply" class="primary">تطبيق التحجيم</button></div>
    `);
    $("rsApply").onclick = () => {
      const img = current();
      if (!img) return;
      img.resizeW = Number($("rsW").value) || 0;
      img.resizeH = Number($("rsH").value) || 0;
      pushUndo();
      renderCurrent();
      U.toast("تم التطبيق.", "ok");
    };
  }

  function renderToCanvas(img, maxDim = 2000) {
    return renderCanvas(img, maxDim).canvas;
  }

  async function buildExport(img, opts = {}) {
    if (!img) throw new Error("لا توجد صورة.");
    const format = opts.format || $("imgFormat").value;
    const quality = opts.quality ?? Number($("imgQuality").value);
    const maxDim = opts.maxDim ?? (Number($("imgMaxDim").value) || 2400);
    const c = renderCanvas(img, maxDim).canvas;
    const blob = await U.canvasBlob(c, format, quality);
    const ext = format === "image/jpeg" ? "jpg" : format === "image/webp" ? "webp" : "png";
    const base = String(img.name || "image").replace(/\.[^.]+$/, "");
    return { blob, width: c.width, height: c.height, ext, name: `${base}_${c.width}x${c.height}.${ext}` };
  }

  async function exportCurrent() {
    const img = current();
    if (!img) return U.toast("أضف صورة أولاً.", "warn");
    const out = await buildExport(img);
    U.download(out.blob, out.name);
    U.toast("تم تنزيل الصورة.", "ok");
  }

  async function buildBatch(opts = {}) {
    const applyAll = opts.applyAll ?? $("batchApply").checked;
    const format = opts.format || $("imgFormat").value;
    const quality = opts.quality ?? Number($("imgQuality").value);
    const maxDim = opts.maxDim ?? (Number($("imgMaxDim").value) || 2400);
    const base = opts.base || current();
    const entries = [];
    let n = 0;
    for (const img of images) {
      const work = {
        ...img,
        crop: { ...img.crop },
        rotation: img.rotation,
        flipH: img.flipH,
        flipV: img.flipV,
        resizeW: img.resizeW,
        resizeH: img.resizeH
      };
      if (applyAll && base) {
        work.crop = { ...base.crop };
        work.rotation = base.rotation;
        work.flipH = base.flipH;
        work.flipV = base.flipV;
        work.resizeW = base.resizeW;
        work.resizeH = base.resizeH;
        work.frame = base.frame ? { ...base.frame } : null;
        work.watermark = base.watermark ? { ...base.watermark } : null;
      }
      const c = renderCanvas(work, maxDim).canvas;
      const blob = await U.canvasBlob(c, format, quality);
      const ext = format === "image/jpeg" ? "jpg" : format === "image/webp" ? "webp" : "png";
      n++;
      entries.push({ path: `image_${String(n).padStart(3, "0")}_${c.width}x${c.height}.${ext}`, data: blob, width: c.width, height: c.height, ext });
    }
    return entries;
  }

  async function batchRun() {
    if (images.length < 1) return U.toast("لا توجد صور.", "warn");
    const applyAll = $("batchApply").checked;
    const base = current();
    const format = $("imgFormat").value;
    const quality = Number($("imgQuality").value);
    const maxDim = Number($("imgMaxDim").value) || 2400;
    const entries = await buildBatch({ applyAll, format, quality, maxDim });
    const zip = await ZIP.createZip(entries);
    U.download(zip, `صور_معالجة_${images.length}.zip`);
    U.toast(`تمت معالجة ${images.length} صورة وتصديرها كـ ZIP.`, "ok");
  }

  function combine() {
    if (images.length < 2) return U.toast("أضف صورتين على الأقل للدمج.", "warn");
    const cols = 2;
    const rows = Math.ceil(images.length / cols);
    const gap = 24;
    const pad = 24;
    const rendered = images.map((img) => renderToCanvas(img, 1200));
    const tw = Math.max(...rendered.map((c) => c.width));
    const th = Math.max(...rendered.map((c) => c.height));
    const W = pad * 2 + cols * tw + (cols - 1) * gap;
    const H = pad * 2 + rows * th + (rows - 1) * gap;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);
    rendered.forEach((c, i) => {
      const x = pad + (i % cols) * (tw + gap) + (tw - c.width) / 2;
      const y = pad + Math.floor(i / cols) * (th + gap) + (th - c.height) / 2;
      ctx.drawImage(c, x, y);
    });
    const blob = new Promise((res) => canvas.toBlob(res, "image/png"));
    blob.then(async (b) => {
      const bmp = await createImageBitmap(b);
      images.push({
        id: U.uid("img"), file: null, blob: b, bmp,
        name: `دمج_${images.length + 1}.png`,
        crop: { x: 0, y: 0, w: bmp.width, h: bmp.height },
        rotation: 0, flipH: false, flipV: false, frame: null, watermark: null,
        resizeW: 0, resizeH: 0, layout: null
      });
      currentId = images[images.length - 1].id;
      renderList();
      renderCurrent();
      U.toast("تم دمج الصور في صورة جديدة.", "ok");
    });
  }

  function init() {
    setupCrop();
    $("imgFiles").addEventListener("change", (e) => loadFiles(e.target.files));
    $("imgCrop").onclick = () => {
      cropMode = !cropMode;
      $("imgCanvas").classList.toggle("crop", cropMode);
      $("imgCrop").textContent = cropMode ? "إلغاء القص" : "قص (سحب)";
      if (cropMode) U.toast("اسحب على الصورة لاختيار منطقة القص.", "ok");
    };
    $("imgRotate90").onclick = () => { const img = current(); if (!img) return; pushUndo(); img.rotation = (img.rotation + 90) % 360; renderCurrent(); };
    $("imgRotate180").onclick = () => { const img = current(); if (!img) return; pushUndo(); img.rotation = (img.rotation + 180) % 360; renderCurrent(); };
    $("imgFlipH").onclick = () => { const img = current(); if (!img) return; pushUndo(); img.flipH = !img.flipH; renderCurrent(); };
    $("imgFlipV").onclick = () => { const img = current(); if (!img) return; pushUndo(); img.flipV = !img.flipV; renderCurrent(); };
    $("imgResize").onclick = resizePanel;
    $("imgFrame").onclick = framePanel;
    $("imgWatermark").onclick = watermarkPanel;
    $("imgReset").onclick = () => { const img = current(); if (!img) return; pushUndo(); resetImage(img); renderCurrent(); U.toast("تمت إعادة تعيين الصورة.", "ok"); };
    $("imgUndo").onclick = undo;
    $("imgApplyCurrent").onclick = () => { renderCurrent(); U.toast("تم تحديث المعاينة.", "ok"); };
    $("imgExport").onclick = exportCurrent;
    $("batchRun").onclick = batchRun;
    $("imgExportBatch").onclick = batchRun;
    $("imgCombine").onclick = combine;
    $("imgQuality").addEventListener("input", (e) => { $("imgQualityLabel").textContent = Number(e.target.value).toFixed(2); });
    $("imgMaxDim").addEventListener("change", renderCurrent);
    renderCurrent();
  }

  window.MediaPackImage = { init, images, getCurrent: current, buildExport, buildBatch };
})();