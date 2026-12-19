/* mediapack.js — .mediapack (ZIP) export/import with integrity checks.
   Design: the document SVG stores user images as media:<id>. Export rewrites them to
   media/<file>; import rewrites them back and verifies SHA-256. No code is executed. */
'use strict';

const ZipLib = window.MediaPackZip;
const U2 = window.MediaPackUtil;
const mpReadZip = (buf, limits) => ZipLib.readZip(buf, limits);
const mpCreateZip = (entries) => ZipLib.createZip(entries);
const mpSha256 = U2.sha256Hex;
const mpSafeName = U2.safeFilename;
const mpExt = U2.extOf;
const mpDataUrlToBlob = U2.dataUrlToBlob;
const mpBlobToDataUrl = U2.blobToDataUrl;
const mpDecodeImage = U2.decodeImage;
const mpFmtBytes = U2.fmtBytes;

const FORMAT = 'mediapack';
const VERSION = 1;
const APP = 'Media Design Pack V4';

const LIMITS = {
  maxEntries: 400,
  maxFile: 120 * 1024 * 1024,
  maxTotal: 350 * 1024 * 1024,
  maxRatio: 120,
  maxSvgText: 20 * 1024 * 1024,
  maxSvgNodes: 20000,
  maxManifestBytes: 8 * 1024 * 1024,
  maxMedia: 200,
  maxPixels: 120_000_000,
  maxDimension: 20000
};

const MEDIA_EXT = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm'
};

const ALLOWED_EXT = new Set(['png', 'jpg', 'jpeg', 'webp', 'avif', 'gif', 'mp4', 'mov', 'webm']);
const ALLOWED_IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'webp', 'avif', 'gif']);

const MEDIA_TYPES = new Set(Object.keys(MEDIA_EXT));

function fail(message) {
  const e = new Error(message);
  e.code = 'MEDIAPACK_ERROR';
  throw e;
}

function warnList() { return []; }

function isSafePath(name) {
  if (typeof name !== 'string' || !name) return false;
  if (name.startsWith('/') || name.startsWith('\\')) return false;
  if (/^[a-zA-Z]:/.test(name)) return false;
  if (name.includes('\\')) return false;
  const parts = name.split('/');
  return parts.every(p => p && p !== '.' && p !== '..' && !p.includes('\0'));
}

function safeMediaId(id) {
  return `m_${String(id || 'media').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60)}`;
}

function extForType(type) {
  return MEDIA_EXT[type] || 'bin';
}

function parseSvg(text) {
  if (typeof text !== 'string' || text.length > LIMITS.maxSvgText) fail('ملف التصميم أكبر من الحد المسموح أو غير نصي.');
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  if (doc.querySelector('parsererror')) fail('ملف التصميم (SVG) تالف أو غير صالح.');
  const svg = doc.documentElement;
  if (!svg || svg.nodeName.toLowerCase() !== 'svg') fail('الملف لا يحتوي على عنصر SVG جذري.');
  if (svg.querySelectorAll('*').length + 1 > LIMITS.maxSvgNodes) fail('ملف SVG يحتوي على عناصر أكثر من الحد المسموح.');
  return svg;
}

function svgDimension(svg) {
  const vb = svg.viewBox && svg.viewBox.baseVal;
  let w = Number(svg.getAttribute('width'));
  let h = Number(svg.getAttribute('height'));
  if (!Number.isFinite(w) || w <= 0) w = vb && vb.width ? vb.width : 0;
  if (!Number.isFinite(h) || h <= 0) h = vb && vb.height ? vb.height : 0;
  if (!w || !h) fail('لا يمكن تحديد مقاس التصميم.');
  if (w > LIMITS.maxDimension || h > LIMITS.maxDimension) fail('مقاس التصميم أكبر من الحد المسموح (20000 بكسل).');
  return { width: w, height: h };
}

/* Remove executable / external content from imported SVG. Returns {text, removed}. */
function sanitizeSvg(svgText) {
  const svg = parseSvg(svgText);
  const removed = { script: 0, eventHandlers: 0, external: 0, foreignObject: 0, javascript: 0 };
  const all = [svg, ...svg.querySelectorAll('*')];

  for (const el of all) {
    const tag = el.nodeName.toLowerCase();
    if (tag === 'script' || tag === 'foreignobject' || tag === 'handler') {
      el.remove();
      if (tag === 'script') removed.script++; else if (tag === 'foreignobject') removed.foreignObject++; else removed.script++;
      continue;
    }
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const value = attr.value || '';
      if (name.startsWith('on')) {
        el.removeAttribute(attr.name);
        removed.eventHandlers++;
        continue;
      }
      if (name === 'href' || name === 'xlink:href') {
        const v = value.trim();
        if (/^\s*javascript:/i.test(v)) {
          el.removeAttribute(attr.name);
          removed.javascript++;
        } else if (/^\s*(https?:)?\/\//i.test(v) || /^\s*https?:/i.test(v)) {
          el.removeAttribute(attr.name);
          removed.external++;
        }
      }
      if (/^(src|data)$/i.test(name) && /^\s*https?:/i.test(value)) {
        el.removeAttribute(attr.name);
        removed.external++;
      }
    }
  }

  // Strip CSS imports/remote URLs inside <style>.
  svg.querySelectorAll('style').forEach(style => {
    const css = style.textContent || '';
    if (/@import|url\(\s*['"]?\s*https?:/i.test(css)) {
      style.textContent = css.replace(/@import[^;]*;/gi, '').replace(/url\(\s*['"]?\s*https?:[^)]*\)/gi, 'none');
      removed.external++;
    }
  });

  const out = new XMLSerializer().serializeToString(svg);
  if (/<script[\s>]/i.test(out) || /<foreignobject/i.test(out)) fail('تعذر تنقية الملف من أكواد تنفيذية.');
  for (const el of svg.querySelectorAll('*')) {
    for (const attr of Array.from(el.attributes)) {
      const n = attr.name.toLowerCase();
      const v = (attr.value || '').trim();
      if (/^on/i.test(n)) fail('تعذر تنقية الملف من معالجات الأحداث.');
      if ((n === 'href' || n === 'xlink:href') && /^\s*(javascript:|https?:\/\/|\/\/)/i.test(v)) fail('تعذر تنقية الملف من روابط خارجية/تنفيذية.');
    }
  }
  return { text: out, removed };
}

function collectImages(svg) {
  const out = [];
  svg.querySelectorAll('image').forEach(img => {
    const href = img.getAttribute('href') || img.getAttributeNS('http://www.w3.org/1999/xlink', 'href') || '';
    out.push({ el: img, href: href.trim() });
  });
  return out;
}

function mediaIdFromRef(href) {
  const m = /^media:([^/]+)$/.exec(href || '');
  return m ? decodeURIComponent(m[1]) : null;
}

function fileFromRef(href) {
  const m = /^media\/(.+)$/.exec(href || '');
  return m ? decodeURIComponent('media/' + m[1]) : null;
}

function extensionForMedia(media) {
  return extForType(media.type) === 'bin' ? (mpExt(media.name) || 'bin') : extForType(media.type);
}

function mediaFileName(media, index) {
  const ext = extensionForMedia(media);
  return `${safeMediaId(media.id)}_${String(index + 1).padStart(3, '0')}.${ext}`;
}

function summarizeElements(svg, limit = 1500) {
  const items = [];
  const nodes = [svg, ...svg.querySelectorAll('*')];
  for (const el of nodes) {
    if (items.length >= limit) break;
    const tag = el.nodeName.toLowerCase();
    if (!/^(text|image|rect|circle|ellipse|line|path|polygon|polyline|g|use|iframe)$/.test(tag)) continue;
    let bbox = null;
    try {
      const b = el.getBBox();
      if (Number.isFinite(b.x) && Number.isFinite(b.width)) bbox = { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) };
    } catch (_) { /* not rendered */ }
    const item = { tag, id: el.id || null, name: el.getAttribute('data-name') || null };
    if (tag === 'text') item.text = (el.textContent || '').trim().slice(0, 300);
    if (tag === 'image') item.href = (el.getAttribute('href') || '').slice(0, 300);
    if (bbox) item.bbox = bbox;
    items.push(item);
  }
  return items;
}

function mediaRecordFromBlob(blob, name, type, extra = {}) {
  return {
    id: extra.id || `med_${Math.random().toString(36).slice(2, 10)}`,
    name: name || 'media',
    type: type || blob.type || 'application/octet-stream',
    size: blob.size,
    sha256: extra.sha256 || null,
    blob,
    width: extra.width || null,
    height: extra.height || null
  };
}

async function hashBlob(blob) {
  return mpSha256(blob);
}

function validateManifest(manifest, hasDocument) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) fail('manifest.json غير صالح.');
  if (manifest.format !== FORMAT) fail('الملف ليس حزمة mediapack (format غير صحيح).');
  if (Number(manifest.version) !== VERSION) {
    fail(manifest.version > VERSION
      ? `إصدار الحزمة (${manifest.version}) أحدث من المسموح (${VERSION}). حدّث التطبيق للاستيراد.`
      : 'إصدار الحزمة غير مدعوم.');
  }
  if (typeof manifest.name !== 'string' || !manifest.name.trim()) fail('اسم المشروع مفقود.');
  if (manifest.name.length > 160) fail('اسم المشروع طويل جداً.');
  if (manifest.id != null && (typeof manifest.id !== 'string' || manifest.id.length > 200)) fail('معرف المشروع غير صالح.');
  if (!hasDocument) fail('document.svg مفقود من الحزمة.');
  if (!Array.isArray(manifest.media)) fail('بيانات الوسائط مفقودة.');
  if (manifest.media.length > LIMITS.maxMedia) fail('عدد الوسائط أكبر من الحد المسموح.');
  for (const m of manifest.media) {
    if (!m || typeof m !== 'object') fail('بيان وسط غير صالح.');
    if (typeof m.id !== 'string' || !m.id || m.id.length > 200) fail('معرف وسط غير صالح.');
    if (!isSafePath(m.file || '')) fail('مسار وسط غير آمن.');
    if (m.type && !MEDIA_TYPES.has(m.type)) fail(`نوع وسط غير مسموح: ${m.type}`);
    if (m.bytes != null && (!Number.isFinite(m.bytes) || m.bytes < 0)) fail('حجم الوسيط غير صالح.');
    if (m.sha256 != null && !/^[a-f0-9]{64}$/i.test(m.sha256)) fail('بصمة SHA-256 غير صالحة.');
    if (m.file) {
      const ext = mpExt(m.file);
      if (!ALLOWED_EXT.has(ext)) fail(`امتداد ملف غير مسموح في المشروع: ${ext}`);
    }
  }
  if (manifest.preview && manifest.preview.file && !isSafePath(manifest.preview.file)) fail('مسار المعاينة غير آمن.');
  return manifest;
}

async function buildPreview(svgText, mediaById, maxWidth = 900) {
  const blobUrl = URL.createObjectURL(new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const img = new Image();
    img.src = blobUrl;
    await img.decode();
    const scale = Math.min(1, maxWidth / img.width);
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.width * scale));
    c.height = Math.max(1, Math.round(img.height * scale));
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((resolve, reject) => c.toBlob(b => b ? resolve(b) : reject(new Error('تعذر إنشاء المعاينة')), 'image/png'));
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}

function makePlaceholder(el, label) {
  let b = null;
  try { b = el.getBBox(); } catch (_) { b = null; }
  const x = b ? b.x : Number(el.getAttribute('x')) || 0;
  const y = b ? b.y : Number(el.getAttribute('y')) || 0;
  const w = b ? b.width : 120;
  const h = b ? b.height : 80;
  const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  rect.setAttribute('x', x); rect.setAttribute('y', y);
  rect.setAttribute('width', w); rect.setAttribute('height', h);
  rect.setAttribute('fill', '#fff3cd'); rect.setAttribute('stroke', '#b7791f');
  rect.setAttribute('stroke-width', 2); rect.setAttribute('stroke-dasharray', '8 6');
  g.append(rect);
  const t = document.createElementNS('http://www.w3.org/2000/svg', 'text');
  t.setAttribute('x', x + 8);
  t.setAttribute('y', y + h / 2);
  t.setAttribute('font-size', Math.max(11, Math.min(28, h / 6)));
  t.setAttribute('fill', '#7a4b10');
  t.textContent = label || 'وسيط ناقص';
  g.append(t);
  el.replaceWith(g);
}

async function exportMediapack(project, { full = true, getMediaBlob = null } = {}) {
  if (!project || !project.svg) fail('لا يوجد تصميم للتصدير.');
  if (project.svg.length > LIMITS.maxSvgText) fail('تصميم أكبر من حد التصدير (SVG).');
  const dim0 = svgDimension(parseSvg(project.svg));
  if (!dim0 || dim0.width > LIMITS.maxDimension || dim0.height > LIMITS.maxDimension) fail('مقاس التصميم أكبر من حد التصدير.');
  if ((project.media || []).length > LIMITS.maxMedia) fail('عدد الوسائط أكبر من حد التصدير.');
  const mediaBytes = (project.media || []).reduce((s, m) => s + (m.blob?.size || m.size || 0), 0);
  if (mediaBytes > LIMITS.maxTotal) fail('حجم الوسائط أكبر من حد التصدير الكلي.');
  const mediaById = new Map();
  for (const m of project.media || []) mediaById.set(m.id, m);

  // Rewrite media:<id> to media/<file> and collect the bytes to embed.
  const entries = [];
  const mediaEntries = [];
  const usedFiles = new Set();

  const work = parseSvg(project.svg);
  const images = collectImages(work);
  for (const { el, href } of images) {
    const id = mediaIdFromRef(href);
    if (!id) continue;
    const media = mediaById.get(id);
    if (!media) fail('يوجد وسط غير معروف في المشروع؛ أعد فتح المشروع وجرّب التصدير مرة أخرى.');
    let file = null;
    for (let attempt = 0; attempt < 500 && !file; attempt++) {
      const candidate = mediaFileName(media, mediaEntries.length);
      if (!usedFiles.has(candidate)) file = candidate;
    }
    if (!file) fail('لا يمكن إنشاء أسماء ملفات وسائط فريدة.');
    usedFiles.add(file);
    el.setAttribute('href', `media/${file}`);
    el.removeAttributeNS('http://www.w3.org/1999/xlink', 'href');

    let blob = media.blob;
    if (!blob && getMediaBlob) blob = await getMediaBlob(media.id);
    if (!blob) fail('تعذر قراءة بيانات الوسيط من التخزين المحلي.');
    mediaEntries.push({
      id: media.id,
      file: `media/${file}`,
      name: media.name || file,
      type: media.type || blob.type || 'application/octet-stream',
      bytes: blob.size,
      sha256: media.sha256 || await hashBlob(blob),
      width: media.width || null,
      height: media.height || null,
      included: full
    });
    if (full) entries.push({ path: `media/${file}`, data: blob });
  }

  const cleaned = sanitizeSvg(new XMLSerializer().serializeToString(work));
  const documentSvg = cleaned.text;
  const dim = svgDimension(parseSvg(documentSvg));

  // Preview: resolve media to object URLs (full) or placeholders (light).
  const previewWork = parseSvg(documentSvg);
  const previewUrls = [];
  const available = new Map();
  if (full) {
    for (const m of mediaEntries) {
      const blob = entries.find(e => e.path === m.file)?.data;
      if (blob) {
        const u = URL.createObjectURL(blob);
        previewUrls.push(u);
        available.set(m.file, u);
      }
    }
  }
  for (const { el, href } of collectImages(previewWork)) {
    const file = fileFromRef(href);
    const u = available.get(file);
    if (u) el.setAttribute('href', u);
    else makePlaceholder(el, 'وسيط غير مشمول في النسخة الخفيفة');
  }
  const previewBlob = await buildPreview(new XMLSerializer().serializeToString(previewWork), null, 900);
  previewUrls.forEach(u => URL.revokeObjectURL(u));
  const previewSha = await hashBlob(previewBlob);

  const summary = summarizeElements(parseSvg(documentSvg));
  const manifest = {
    format: FORMAT,
    version: VERSION,
    app: APP,
    kind: full ? 'full' : 'light',
    id: project.id || `proj_${Date.now()}`,
    name: String(project.name || 'مشروع').slice(0, 160),
    createdAt: project.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    template: {
      id: project.templateId ?? null,
      title: project.templateTitle || '',
      width: dim.width,
      height: dim.height,
      print: !!project.print
    },
    settings: project.settings || {},
    document: {
      width: dim.width,
      height: dim.height,
      elements: summary.length,
      texts: summary.filter(e => e.tag === 'text').length,
      images: summary.filter(e => e.tag === 'image').length,
      summary
    },
    media: mediaEntries,
    preview: { file: 'preview.png', bytes: previewBlob.size, sha256: previewSha },
    security: { sanitized: true, script: 0, eventHandlers: 0, external: 0 }
  };

  const zipEntries = [
    { path: 'manifest.json', data: new TextEncoder().encode(JSON.stringify(manifest, null, 2)) },
    { path: 'document.svg', data: documentSvg },
    { path: 'preview.png', data: previewBlob }
  ];
  if (full) zipEntries.push(...entries);

  const blob = await mpCreateZip(zipEntries);
  return { blob, manifest, size: blob.size };
}

async function importMediapack(file, { onProgress = null } = {}) {
  const progress = p => { if (onProgress) onProgress(p); };
  if (!(file instanceof Blob) || file.size === 0) fail('اختر ملف .mediapack صالحاً.');
  if (file.size > LIMITS.maxFile + 1024 * 1024) fail('حجم الملف أكبر من الحد المسموح (120 ميجابايت).');

  progress(0.05);
  const raw = await file.arrayBuffer();
  const zipEntries = await mpReadZip(raw, {
    maxEntries: LIMITS.maxEntries,
    maxFile: LIMITS.maxFile,
    maxTotal: LIMITS.maxTotal,
    maxRatio: LIMITS.maxRatio
  });
  progress(0.15);

  const map = new Map(zipEntries.map(e => [e.name, e.data]));
  if (!map.has('manifest.json')) fail('manifest.json مفقود؛ ليست هذه حزمة mediapack.');
  if (!map.has('document.svg')) fail('document.svg مفقود من الحزمة.');

  const manifestEntry = map.get('manifest.json');
  if (manifestEntry.byteLength > LIMITS.maxManifestBytes) fail('manifest.json أكبر من الحد المسموح.');
  let manifest;
  try {
    manifest = JSON.parse(new TextDecoder().decode(manifestEntry));
  } catch (_) {
    fail('manifest.json غير قابل للقراءة.');
  }
  validateManifest(manifest, map.has('document.svg'));
  const declaredBytes = (manifest.media || []).reduce((s, m) => s + (Number(m.bytes) || 0), 0);
  if (declaredBytes > LIMITS.maxTotal) fail('حجم الوسائط المعلن أكبر من حد الحزمة الكلي.');
  progress(0.3);

  // Security: reject scripts/event handlers in embedded SVG and unsafe asset paths.
  const assetFiles = ['document.svg', 'preview.svg', ...(manifest.media || []).map((m) => m.file)];
  for (const f of assetFiles) {
    if (!f) fail('مسار وسيط فارغ في manifest.json.');
    if (String(f).includes('..') || /^[a-z]+:/i.test(f) || String(f).startsWith('/')) fail(`مسار غير صالح في manifest.json: ${f}`);
  }
  for (const n of ['document.svg', 'preview.svg']) {
    if (!map.has(n)) continue;
    const txt = new TextDecoder().decode(map.get(n));
    if (/<script[\s>]/i.test(txt) || /\son[a-z]+\s*=/i.test(txt)) fail(`أمان الحزمة: ${n} يحتوي على سكربت أو معالج حدث.`);
  }

  let svgText = new TextDecoder().decode(map.get('document.svg'));
  const cleaned = sanitizeSvg(svgText);
  svgText = cleaned.text;
  progress(0.45);

  const svg = parseSvg(svgText);
  const dim = svgDimension(svg);
  const images = collectImages(svg);
  if (images.length > LIMITS.maxMedia * 4) fail('عدد الصور في التصميم أكبر من الحد المسموح');

  const mediaById = new Map();
  const missing = [];
  const warnings = [];
  const usedFiles = new Set();

  // Load media declared in the manifest and referenced by the document.
  const declared = new Map(manifest.media.map(m => [m.id, m]));
  for (const m of manifest.media) {
    if (usedFiles.has(m.file)) { warnings.push(`مكرر: ${m.file}`); continue; }
    usedFiles.add(m.file);
    const entry = map.get(m.file);
    if (!entry) {
      // Light packs omit media files; those references must become placeholders, not "unused".
      missing.push(m);
      continue;
    }
    const ext = mpExt(m.file);
    if (!ALLOWED_EXT.has(ext)) { warnings.push(`استبعاد امتداد غير مسموح: ${m.file}`); continue; }
    if (entry.length !== m.bytes) { fail(`تعذر التحقق من الحجم: ${m.file}`); }
    const blob = new Blob([entry], { type: m.type || 'application/octet-stream' });
    const sha = await hashBlob(blob);
    if (m.sha256 && sha.toLowerCase() !== m.sha256.toLowerCase()) fail(`تعذر التحقق من البصمة: ${m.file}`);
    let width = null, height = null;
    if (ALLOWED_IMAGE_EXT.has(ext)) {
      try {
        const bmp = await mpDecodeImage(blob, LIMITS.maxPixels);
        width = bmp.width; height = bmp.height; bmp.close?.();
        if (width > LIMITS.maxDimension || height > LIMITS.maxDimension) fail('أبعاد الوسيط أكبر من الحد المسموح.');
      } catch (e) {
        if (e.code === 'MEDIAPACK_ERROR') throw e;
        warnings.push(`تعذر قراءة الصورة: ${m.file}`);
      }
    }
    const record = mediaRecordFromBlob(blob, m.name || m.file, m.type || blob.type, { id: m.id, sha256: sha, width, height });
    mediaById.set(record.id, record);
  }

  // Rewrite every document media reference. Embedded data URIs are kept as-is.
  const missingRefs = new Set();
  for (const { el, href } of images) {
    if (/^data:image\//i.test(href)) continue;
    const file = fileFromRef(href);
    let id = mediaIdFromRef(href);
    if (!id && file) {
      // Light packs often reference files rather than media:<id>; reuse the manifest id.
      const byFile = manifest.media.find((m) => m.file === file);
      if (byFile) id = byFile.id;
    }
    let media = null;
    if (id && mediaById.has(id)) media = mediaById.get(id);
    else if (file) {
      const entry = manifest.media.find(m => m.file === file);
      if (entry && mediaById.has(entry.id)) media = mediaById.get(entry.id);
    }
    if (media) {
      el.setAttribute('href', `media:${media.id}`);
      el.removeAttributeNS('http://www.w3.org/1999/xlink', 'href');
    } else {
      missingRefs.add(file || id || 'unknown');
      // Replace with a visible placeholder so the structure is not silently lost.
      const b = (() => { try { return el.getBBox(); } catch (_) { return null; } })();
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.setAttribute('data-missing-id', id || '');
      g.setAttribute('data-missing-file', file || '');
      g.setAttribute('data-missing-kind', 'image');
      const x = b ? b.x : Number(el.getAttribute('x')) || 0;
      const y = b ? b.y : Number(el.getAttribute('y')) || 0;
      const w = b ? b.width : 120;
      const h = b ? b.height : 80;
      const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      rect.setAttribute('x', x);
      rect.setAttribute('y', y);
      rect.setAttribute('width', w);
      rect.setAttribute('height', h);
      rect.setAttribute('fill', '#fff3cd');
      rect.setAttribute('stroke', '#b7791f');
      rect.setAttribute('stroke-width', 2);
      rect.setAttribute('stroke-dasharray', '8 6');
      g.append(rect);
      const t = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      t.setAttribute('x', x + 8);
      t.setAttribute('y', y + h / 2);
      t.setAttribute('font-size', Math.max(11, Math.min(28, h / 6)));
      t.setAttribute('fill', '#7a4b10');
      t.textContent = 'وسيط ناقص: ' + (file || id || 'المشروع');
      g.append(t);
      el.replaceWith(g);
    }
  }
  if (missing.length) warnings.push(`وسائط ناقصة (${missing.length}) — أُبديت كصناديق متسقة.`);

  // Verify that every declared media is either loaded or explicitly missing.
  for (const m of manifest.media) {
    if (!mediaById.has(m.id) && !missing.some(x => x.id === m.id)) {
      warnings.push(`وسيط غير مستخدم في التصميم: ${m.file}`);
    }
  }

  const finalSvg = new XMLSerializer().serializeToString(svg);
  const previewEntry = map.get('preview.png');
  let preview = null;
  if (previewEntry) {
    try {
      const bmp = await mpDecodeImage(new Blob([previewEntry]), LIMITS.maxPixels);
      bmp.close?.();
      preview = URL.createObjectURL(new Blob([previewEntry], { type: 'image/png' }));
    } catch (_) { /* preview is optional */ }
  }

  const project = {
    id: (typeof manifest.id === 'string' && manifest.id.length <= 200) ? manifest.id : `proj_${Date.now()}`,
    name: manifest.name,
    templateId: manifest.template?.id ?? null,
    templateTitle: manifest.template?.title || '',
    width: manifest.template?.width || dim.width,
    height: manifest.template?.height || dim.height,
    print: !!manifest.template?.print,
    createdAt: manifest.createdAt || new Date().toISOString(),
    updatedAt: manifest.updatedAt || new Date().toISOString(),
    svg: finalSvg,
    media: Array.from(mediaById.values()),
    settings: manifest.settings || {},
    previewUrl: preview,
    missingMedia: missing.map(m => m.file || m.id),
    warnings
  };

  progress(1);
  return { project, manifest, warnings, missing: missing.map(m => m.file || m.id), removed: cleaned.removed };
}

function exportFileName(projectName, full = true) {
  const base = mpSafeName(projectName, 'project');
  return `${base}_${full ? 'كامل' : 'خفيف'}.mediapack`;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { exportMediapack, importMediapack, sanitizeSvg, validateManifest, LIMITS, FORMAT, VERSION, exportFileName };
}
window.MediaPackMediapack = { exportMediapack, importMediapack, sanitizeSvg, validateManifest, LIMITS, FORMAT, VERSION, exportFileName };
