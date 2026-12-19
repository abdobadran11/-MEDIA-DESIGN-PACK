/* video-studio.js — local video assembly (trim, transparent frame, text, logo,
   intro/outro) with MediaRecorder/WebCodecs device capability detection. */
'use strict';

(function () {
  const U = window.MediaPackUtil;
  const ST = window.MediaPackStorage;
  const $ = (id) => document.getElementById(id);

  const state = {
    file: null,
    url: null,
    video: null,
    duration: 0,
    width: 0,
    height: 0,
    frame: null, // HTMLImageElement | null
    logo: null, // HTMLImageElement | null
    mime: "",
    mimeLabel: "",
    recording: false,
    active: false,
    raf: 0,
    startedAt: 0,
    total: 0,
    intro: 0,
    segDur: 0,
    outro: 0,
    start: 0,
    end: 0,
    chunks: [],
    recorder: null,
    audioCtx: null,
    audioSource: null,
    audioDest: null,
    resolveDone: null,
    cancelled: false
  };

  let catalog = null;

  function video() {
    return $("vidVideo");
  }

  function canvas() {
    return $("vidCanvas");
  }

  function setBusy(busy, msg) {
    const btn = $("vidExport");
    if (btn) btn.disabled = busy;
    const prev = $("vidPreview");
    if (prev) prev.disabled = busy;
    if (msg) $("vidStatus").textContent = msg;
  }

  function pickMime() {
    if (!window.MediaRecorder) return "";
    const candidates = [
      "video/mp4;codecs=avc1.42E01E",
      "video/mp4;codecs=h264",
      "video/mp4",
      "video/webm;codecs=vp9",
      "video/webm;codecs=vp8",
      "video/webm"
    ];
    for (const t of candidates) {
      try {
        if (MediaRecorder.isTypeSupported(t)) return t;
      } catch (_) { /* ignore */ }
    }
    return "";
  }

  function mimeExt(mime) {
    return String(mime || "").includes("mp4") ? "mp4" : "webm";
  }

  function updateMimeInfo() {
    const mime = pickMime();
    state.mime = mime;
    state.mimeLabel = mime ? (mime.includes("mp4") ? "MP4" : "WebM") : "الصيغة الافتراضية";
    const el = $("vidMeta");
    if (el) {
      el.textContent = state.width && state.height
        ? `الفيديو: ${state.width}×${state.height} · ${state.duration.toFixed(2)} ثانية · مخرج ${state.mimeLabel}`
        : "اختر ملف فيديو للبدء.";
    }
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("تعذر تحميل الصورة"));
      img.src = src;
    });
  }

  async function svgToPng(svgText, w, h) {
    const blob = new Blob([svgText], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    try {
      const img = await loadImage(url);
      const c = document.createElement("canvas");
      c.width = Math.max(1, w);
      c.height = Math.max(1, h);
      const ctx = c.getContext("2d");
      const scale = Math.min(c.width / img.width, c.height / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      ctx.drawImage(img, (c.width - dw) / 2, (c.height - dh) / 2, dw, dh);
      return c.toDataURL("image/png");
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function applyAssets(svg) {
    let s = svg;
    for (const [k, v] of Object.entries(catalog?.assets || {})) s = s.split(k).join(v);
    return s;
  }

  async function loadFrame(index) {
    if (!index) {
      state.frame = null;
      return;
    }
    const record = catalog.records[Number(index)];
    if (!record) return;
    const svg = applyAssets(record.svg);
    const w = Math.max(1280, state.width || 1280);
    const h = Math.max(720, state.height || 720);
    const dataUrl = await svgToPng(svg, w, h);
    state.frame = await loadImage(dataUrl);
  }

  function loadLogo(file) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = async () => {
        try { resolve(await loadImage(fr.result)); } catch (e) { reject(e); }
      };
      fr.onerror = () => reject(new Error("read error"));
      fr.readAsDataURL(file);
    });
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

  function drawText(ctx, W, H) {
    const text = $("vidText").value.trim();
    if (!text) return;
    const size = Math.max(8, (Number($("vidTextSize").value) || 64) * (W / 1280));
    const color = $("vidTextColor").value;
    const pos = $("vidTextPos").value;
    const lines = text.split("\n");
    ctx.save();
    ctx.font = `700 ${size}px Cairo, "Noto Sans Arabic", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const pad = size * 0.65;
    let maxW = 0;
    for (const line of lines) maxW = Math.max(maxW, ctx.measureText(line).width);
    const boxW = Math.min(W * 0.92, maxW + pad * 2);
    const lineH = size * 1.35;
    const boxH = lineH * lines.length + pad * 1.2;
    const margin = Math.max(12, W * 0.04);
    let x = W / 2;
    let y = pos === "bottom" ? H - margin - boxH / 2 : pos === "top" ? margin + boxH / 2 : H / 2;
    if ($("vidTextBg").checked) {
      ctx.fillStyle = "rgba(6,19,68,0.82)";
      roundRect(ctx, x - boxW / 2, y - boxH / 2, boxW, boxH, Math.min(24, size * 0.4));
      ctx.fill();
    }
    ctx.fillStyle = color;
    lines.forEach((line, i) => {
      ctx.fillText(line, x, y - (lines.length - 1) * lineH / 2 + i * lineH + size * 0.1);
    });
    ctx.restore();
  }

  function drawLogo(ctx, W, H) {
    if (!state.logo) return;
    const scale = Math.min(80, Number($("vidLogoScale").value) || 22) / 100;
    const margin = Math.max(10, W * 0.035);
    let w = W * scale;
    let h = (state.logo.height / state.logo.width) * w;
    if (h > H * 0.45) { h = H * 0.45; w = (state.logo.width / state.logo.height) * h; }
    const pos = $("vidLogoPos").value;
    const x = pos === "tl" ? margin : pos === "tr" ? W - margin - w : pos === "bl" ? margin : W - margin - w;
    const y = pos === "tl" || pos === "tr" ? margin : H - margin - h;
    ctx.save();
    ctx.globalAlpha = 0.96;
    ctx.drawImage(state.logo, x, y, w, h);
    ctx.restore();
  }

  function drawFrame(ctx, W, H) {
    if (!state.frame) return;
    const scale = Math.min(W / state.frame.width, H / state.frame.height);
    const w = state.frame.width * scale;
    const h = state.frame.height * scale;
    ctx.drawImage(state.frame, (W - w) / 2, (H - h) / 2, w, h);
  }

  function identityColors() {
    const id = window.MediaPackIdentity?.get?.() || {};
    return { primary: id.primary || "#061344", accent: id.accent || "#c9a54a" };
  }

  function drawCard(ctx, W, H, title, subtitle, withLogo) {
    const { primary, accent } = identityColors();
    ctx.fillStyle = primary;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = accent;
    ctx.fillRect(W * 0.08, H * 0.40, W * 0.22, Math.max(6, H * 0.012));
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffffff";
    ctx.font = `900 ${Math.round(W * 0.065)}px Cairo, "Noto Sans Arabic", sans-serif`;
    ctx.fillText(title, W / 2, H * 0.47);
    ctx.font = `700 ${Math.round(W * 0.032)}px Cairo, "Noto Sans Arabic", sans-serif`;
    ctx.fillStyle = "#f3e9d2";
    ctx.fillText(subtitle, W / 2, H * 0.56);
    if (withLogo && state.logo) {
      const w = W * 0.22;
      const h = (state.logo.height / state.logo.width) * w;
      ctx.drawImage(state.logo, (W - w) / 2, H * 0.68, w, Math.min(h, H * 0.18));
    }
  }

  function drawFrameFor(seg, W, H) {
    const ctx = canvas().getContext("2d");
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (seg === "intro") {
      drawCard(ctx, W, H, "MEDIAPACK", "مقدمة", true);
      return;
    }
    if (seg === "outro") {
      drawCard(ctx, W, H, "شكراً لك", "شكراً على مشاهدتكم", true);
      return;
    }
    const v = video();
    if (v && v.readyState >= 2) {
      ctx.drawImage(v, 0, 0, W, H);
    } else {
      ctx.fillStyle = "#0b1120";
      ctx.fillRect(0, 0, W, H);
    }
    drawFrame(ctx, W, H);
    drawText(ctx, W, H);
    drawLogo(ctx, W, H);
  }

  function targetSize() {
    const q = $("vidQuality").value;
    const isVertical = state.height > state.width;
    const maxW = q === "high" ? 1920 : q === "medium" ? 1280 : 854;
    const maxH = q === "high" ? (isVertical ? 1920 : 1080) : q === "medium" ? (isVertical ? 1440 : 720) : (isVertical ? 960 : 480);
    const scale = Math.min(1, maxW / Math.max(1, state.width), maxH / Math.max(1, state.height));
    return {
      w: Math.max(2, Math.round(state.width * scale)),
      h: Math.max(2, Math.round(state.height * scale))
    };
  }

  function bitrate() {
    const q = $("vidQuality").value;
    return q === "high" ? 8_000_000 : q === "medium" ? 4_500_000 : 2_200_000;
  }

  function setupAudio() {
    if (!state.audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      state.audioCtx = new Ctx();
    }
    if (!state.audioSource) {
      try {
        state.audioSource = state.audioCtx.createMediaElementSource(video());
        state.audioDest = state.audioCtx.createMediaStreamDestination();
        state.audioSource.connect(state.audioDest);
        state.audioSource.connect(state.audioCtx.destination);
      } catch (e) {
        return null;
      }
    }
    if (state.audioCtx.state === "suspended") state.audioCtx.resume().catch(() => {});
    return state.audioDest ? state.audioDest.stream.getAudioTracks()[0] : null;
  }

  function tickLoop(record, rec, finish) {
    const v = video();
    const elapsed = (performance.now() - state.startedAt) / 1000;
    const wrap = $("vidProgressWrap");
    const bar = $("vidProgress");
    if (wrap) wrap.classList.remove("hide");
    if (bar) bar.style.width = `${Math.max(0, Math.min(100, (elapsed / state.total) * 100))}%`;

    let seg = "intro";
    if (elapsed >= state.intro) seg = elapsed < state.intro + state.segDur ? "video" : "outro";
    drawFrameFor(seg, canvas().width, canvas().height);

    if (seg === "video" && v && v.paused) v.play().catch(() => {});
    if (seg === "video" && v) {
      const expected = state.start + (elapsed - state.intro);
      if (Math.abs(v.currentTime - expected) > 0.4) {
        try { v.currentTime = expected; } catch (_) { /* ignore */ }
      }
    }

    if (state.cancelled) {
      $("vidStatus").textContent = "تم الإلغاء.";
      finish(false);
      return;
    }
    if (elapsed >= state.total) {
      if (record) $("vidStatus").textContent = "جاري إتمام الملف…";
      finish(true);
      return;
    }
    state.raf = requestAnimationFrame(() => tickLoop(record, rec, finish));
  }

  function readTimeline() {
    const duration = Number(state.duration) || 0;
    const start = Math.max(0, Math.min(duration, Number($("vidStart").value) || 0));
    const endRaw = Number($("vidEnd").value);
    const end = Math.max(0, Math.min(duration, Number.isFinite(endRaw) ? endRaw : duration));
    if (duration <= 0) return { ok: false, start, end, error: "فيديو غير صالح أو بلا مدة." };
    if (end <= start + 0.2) return { ok: false, start, end, error: "مدة القص أقل من 0.2 ثانية." };
    return { ok: true, start, end, error: "" };
  }

  function canExport() {
    return !!state.file && Number(state.duration) > 0 && Number(state.width) > 0 && Number(state.height) > 0 && !!window.MediaRecorder;
  }

  function runTimeline(record) {
    return new Promise((resolve) => {
      const timeline = readTimeline();
      if (!timeline.ok) {
        U.toast(timeline.error, "warn");
        $("vidStatus").textContent = timeline.error;
        setBusy(false);
        return false;
      }
      if (record && !window.MediaRecorder) {
        U.toast("المتصفح لا يدعم تسجيل الفيديو.", "warn");
        $("vidStatus").textContent = "المتصفح لا يدعم التسجيل.";
        setBusy(false);
        return false;
      }
      const start = timeline.start;
      const end = timeline.end;
      const intro = Math.max(0, Math.min(60, Number($("vidIntro").value) || 0));
      const outro = Math.max(0, Math.min(60, Number($("vidOutro").value) || 0));
      const segDur = Math.max(0.2, end - start);
      state.start = start;
      state.end = end;
      state.intro = intro;
      state.segDur = segDur;
      state.outro = outro;
      state.total = intro + segDur + outro;
      state.cancelled = false;
      state.active = true;
      state.startedAt = performance.now();

      const { w, h } = targetSize();
      const c = canvas();
      c.width = w;
      c.height = h;
      const stream = c.captureStream(30);
      let audioTrack = null;
      if (record) audioTrack = setupAudio();
      if (audioTrack) stream.addTrack(audioTrack);

      let rec = null;
      if (record) {
        const options = { videoBitsPerSecond: bitrate() };
        if (state.mime) options.mimeType = state.mime;
        try {
          rec = new MediaRecorder(stream, options);
        } catch (e) {
          rec = new MediaRecorder(stream);
        }
        state.recorder = rec;
        state.chunks = [];
        rec.ondataavailable = (e) => { if (e.data && e.data.size) state.chunks.push(e.data); };
        rec.onstop = () => {
          if (state.cancelled) {
            $("vidStatus").textContent = "تم الإلغاء.";
            setBusy(false);
            resolve(false);
            return;
          }
          const blob = new Blob(state.chunks, { type: rec.mimeType || state.mime || "video/webm" });
          if (blob.size) {
            const ext = mimeExt(blob.type);
            const base = (state.file?.name || "video").replace(/\.[^.]+$/, "");
            U.download(blob, `${base}_معدل.${ext}`);
            $("vidStatus").textContent = `تم التصدير (${blob.type || ext}) · ${U.fmtBytes(blob.size)}`;
            U.toast("تم تصدير الفيديو محلياً.", "ok");
          } else {
            $("vidStatus").textContent = "تعذر إنشاء الملف، جرّب جودة أقل.";
          }
          setBusy(false);
          resolve(true);
        };
        rec.start(200);
      }

      const v = video();
      v.pause();
      try { v.currentTime = start; } catch (_) { /* ignore */ }
      v.play().catch(() => {});

      setBusy(false, record ? "جاري التسجيل/التصدير…" : "جاري المعاينة…");

      const finish = (ok) => {
        state.active = false;
        cancelAnimationFrame(state.raf);
        v.pause();
        if (rec && rec.state !== "inactive") rec.stop();
        else if (!record) {
          setBusy(false);
          $("vidStatus").textContent = "انتهت المعاينة.";
          resolve(ok);
        }
      };

      state.raf = requestAnimationFrame(() => tickLoop(record, rec, finish));
    });
  }

  function resetVideoObjectURL() {
    if (state.url) URL.revokeObjectURL(state.url);
    state.url = null;
    state.file = null;
    state.duration = 0;
    state.width = 0;
    state.height = 0;
    state.frame = null;
    const v = video();
    v.pause();
    v.removeAttribute("src");
    v.load();
    $("vidMeta").textContent = "اختر ملف فيديو للبدء.";
    $("vidStart").max = 0;
    $("vidEnd").max = 0;
    $("vidStart").value = 0;
    $("vidEnd").value = 0;
    setBusy(false);
  }

  async function loadFile(file) {
    if (!file) return;
    if (!file.type.startsWith("video/")) return U.toast("اختر ملف فيديو صالحاً.", "warn");
    resetVideoObjectURL();
    resetVideoObjectURL();
    state.file = file;
    state.url = URL.createObjectURL(file);
    const v = video();
    v.src = state.url;
    v.load();
    $("vidStatus").textContent = "جاري قراءة الفيديو…";
    const loaded = await new Promise((resolve) => {
      let settled = false;
      const done = (ok) => {
        if (settled) return;
        settled = true;
        resolve(ok);
      };
      v.addEventListener("loadedmetadata", () => done(true), { once: true });
      v.addEventListener("error", () => done(false), { once: true });
      setTimeout(() => done(false), 8000);
    });
    state.duration = isFinite(v.duration) ? v.duration : 0;
    state.width = v.videoWidth || 0;
    state.height = v.videoHeight || 0;
    if (!loaded || state.duration <= 0 || state.width <= 0 || state.height <= 0) {
      resetVideoObjectURL();
      $("vidStatus").textContent = "تعذر قراءة الفيديو، اختر ملفاً صالحاً.";
      U.toast("تعذر قراءة الفيديو، اختر ملفاً صالحاً.", "warn");
      if ($("vidFile")) $("vidFile").value = "";
      return;
    }
    $("vidStart").max = String(state.duration);
    $("vidEnd").max = String(state.duration);
    $("vidStart").value = "0";
    $("vidEnd").value = String(Math.max(0, state.duration - 0.2));
    $("vidMeta").textContent = `${state.width}×${state.height} · ${state.duration.toFixed(2)} ثانية`;
    updateMimeInfo();
    $("vidStatus").textContent = "جاهز للمعاينة أو التصدير.";
  }

  async function init(catalogArg) {
    catalog = catalogArg;
    const v = video();
    v.muted = false;
    v.playsInline = true;

    // Frame library from the 21 catalog frames.
    const sel = $("vidFrame");
    if (sel && catalog) {
      sel.replaceChildren();
      const none = document.createElement("option");
      none.value = "";
      none.textContent = "بدون إطار";
      sel.append(none);
      catalog.records.filter((r) => r.id === "إطار").forEach((r, i) => {
        const opt = document.createElement("option");
        opt.value = String(i);
        opt.textContent = r.title;
        sel.append(opt);
      });
    }
    $("vidFrame").addEventListener("change", async (e) => {
      setBusy(true, "جاري تجهيز الإطار…");
      try {
        await loadFrame(e.target.value);
        $("vidStatus").textContent = "تم تجهيز الإطار.";
      } catch (err) {
        $("vidStatus").textContent = "تعذر تجهيز الإطار: " + err.message;
      } finally {
        setBusy(false);
      }
    });
    $("vidFrameFile").addEventListener("change", async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try { state.frame = await loadImage(URL.createObjectURL(f)); $("vidStatus").textContent = "تم تحميل الإطار الملف."; }
      catch (err) { $("vidStatus").textContent = "تعذر تحميل الإطار."; }
    });
    $("vidLogo").addEventListener("change", async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try { state.logo = await loadLogo(f); $("vidStatus").textContent = "تم تحميل الشعار."; }
      catch (err) { $("vidStatus").textContent = "تعذر تحميل الشعار."; }
    });
    $("vidFile").addEventListener("change", (e) => loadFile(e.target.files[0]));
    $("vidPreview").addEventListener("click", async () => {
      if (!state.file) return U.toast("اختر فيديو أولاً.", "warn");
      if (!Number(state.duration) || !Number(state.width) || !Number(state.height)) return U.toast("الفيديو غير جاهز للمعاينة.", "warn");
      await document.fonts.ready;
      setBusy(true, "جاري المعاينة…");
      const ok = await runTimeline(false);
      if (!ok) setBusy(false);
    });
    $("vidExport").addEventListener("click", async () => {
      if (!state.file) return U.toast("اختر فيديو أولاً.", "warn");
      if (!canExport()) return U.toast("الفيديو غير جاهز للتصدير.", "warn");
      await document.fonts.ready;
      state.mime = pickMime();
      updateMimeInfo();
      setBusy(true, "جاري التسجيل…");
      try {
        const ok = await runTimeline(true);
        if (!ok) setBusy(false);
      } catch (e) {
        $("vidStatus").textContent = "تعذر التصدير: " + e.message;
        setBusy(false);
      }
    });
    $("vidCancel").addEventListener("click", () => {
      state.cancelled = true;
      state.active = false;
      const v = video();
      v.pause();
      $("vidStatus").textContent = "تم الإلغاء.";
      setBusy(false);
    });
    updateMimeInfo();
  }

  window.MediaPackVideo = { init, getState: () => state, readTimeline, canExport, pickMime, targetSize, bitrate };
})();