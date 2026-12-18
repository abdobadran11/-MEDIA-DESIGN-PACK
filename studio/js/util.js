/* util.js — small DOM/binary helpers for the V4 studio. No network calls. */
'use strict';

const $u = (sel, root = document) => root.querySelector(sel);
const $$u = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const makeId = (prefix = 'id') =>
  `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

function fmtBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  const units = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  let n = bytes;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(n >= 10 || i === 0 ? 0 : 1)} ${units[i]}`;
}

function fmtDate(iso) {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('ar-AR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
  } catch (_) {
    return iso;
  }
}

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function safeFilename(name, fallback = 'project') {
  const cleaned = String(name || '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return cleaned || fallback;
}

function extOf(name = '') {
  const m = /\.([a-z0-9]+)$/i.exec(name);
  return m ? m[1].toLowerCase() : '';
}

function dataUrlToBlob(dataUrl) {
  const comma = dataUrl.indexOf(',');
  if (comma < 0) throw new Error('data URL صالح');
  const meta = dataUrl.slice(0, comma);
  const payload = dataUrl.slice(comma + 1);
  const isBase64 = /;base64/i.test(meta);
  const mime = (meta.match(/data:([^;]+)/) || [])[1] || 'application/octet-stream';
  const bytes = isBase64 ? Uint8Array.from(atob(payload), c => c.charCodeAt(0)) : new TextEncoder().decode(payload);
  return new Blob([bytes], { type: mime });
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result));
    fr.onerror = () => reject(fr.error || new Error('read error'));
    fr.readAsDataURL(blob);
  });
}

async function sha256Hex(blobOrBytes) {
  const buf = blobOrBytes instanceof Blob ? await blobOrBytes.arrayBuffer() : blobOrBytes;
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

function toast(message, kind = 'info', ms = 3200) {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.setAttribute('role', 'status');
    document.body.append(el);
  }
  el.className = `toast show ${kind}`;
  el.textContent = message;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('show'), ms);
}

function wait(ms) {
  return new Promise(r => setTimeout(r, ms));
}

/* Resize an image bitmap safely: rejects absurd pixel counts before decoding. */
async function decodeImage(blob, maxPixels = 120_000_000) {
  const bmp = await createImageBitmap(blob);
  const pixels = bmp.width * bmp.height;
  if (pixels > maxPixels) {
    bmp.close?.();
    throw new Error(`صورة كبيرة جداً (${bmp.width}×${bmp.height}). الحد الأقصى 120 ملايين بكسل.`);
  }
  return bmp;
}

/* Draw a bitmap to a canvas and return a blob in the requested format/quality. */
function canvasBlob(canvas, type = 'image/png', quality = 0.92) {
  return new Promise((resolve, reject) => {
    if (canvas.toBlob) {
      canvas.toBlob(b => (b ? resolve(b) : reject(new Error('تعذر تجميع الصورة'))), type, quality);
    } else {
      reject(new Error('المتصفح لا يدعم toBlob'));
    }
  });
}

/* Convert a canvas/blob to a PNG data URL (used by print/PDF documents). */
async function canvasToPngDataUrl(canvas) {
  return new Promise((resolve, reject) => canvas.toBlob(
    b => (b ? blobToDataUrl(b).then(resolve).catch(reject) : reject(new Error('empty canvas'))),
    'image/png'
  ));
}

/* Fetch a local file as a data URL (only same-origin, never remote). */
async function fileToDataUrl(file) {
  return blobToDataUrl(file);
}

/* Read an image and report dimensions without drawing it. */
async function imageSize(blob) {
  const bmp = await decodeImage(blob);
  const size = { width: bmp.width, height: bmp.height };
  bmp.close?.();
  return size;
}

/* Small promise queue for serializing local writes. */
function createQueue() {
  let tail = Promise.resolve();
  return task => {
    const run = tail.then(() => task());
    tail = run.catch(() => {});
    return run;
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { $: $u, $$: $$u, uid: makeId, clamp, fmtBytes, fmtDate, download, safeFilename, extOf,
    dataUrlToBlob, blobToDataUrl, sha256Hex, toast, wait, decodeImage, canvasBlob,
    canvasToPngDataUrl, fileToDataUrl, imageSize, createQueue };
}
/* Global bridge for the classic scripts (app/editor/mediapack). */
window.MediaPackUtil = {
  $: $u, $$: $$u, uid: makeId, clamp, fmtBytes, fmtDate, download, safeFilename, extOf,
  dataUrlToBlob, blobToDataUrl, sha256Hex, toast, wait, decodeImage, canvasBlob,
  canvasToPngDataUrl, fileToDataUrl, imageSize, createQueue
};
