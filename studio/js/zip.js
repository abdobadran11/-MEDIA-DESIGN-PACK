/* zip.js — dependency-free ZIP reader/writer (stored or deflate-raw).
   Security limits are enforced by the caller (mediapack.js). */
'use strict';

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

async function deflateRaw(bytes) {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const stream = new CompressionStream('deflate-raw');
    const out = await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer();
    return new Uint8Array(out);
  } catch (_) {
    return null;
  }
}

async function inflateRaw(bytes) {
  if (typeof DecompressionStream === 'undefined') throw new Error('المتصفح لا يدعم فك ضغط ZIP');
  try {
    const stream = new DecompressionStream('deflate-raw');
    const out = await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer();
    return new Uint8Array(out);
  } catch (_) {
    throw new Error('تعذر فك ضغط ملف ZIP (ضغط غير مدعوم أو تالف)');
  }
}

function concat(parts) {
  const total = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) { out.set(p, off); off += p.length; }
  return out;
}

/**
 * Create a ZIP archive. entries: [{ path, data: Uint8Array | Blob | string }]
 * Paths must already be safe (no .., no absolute, no backslashes).
 */
async function createZip(entries) {
  const enc = new TextEncoder();
  const chunks = [];
  const central = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = enc.encode(entry.path);
    const data = entry.data instanceof Blob
      ? new Uint8Array(await entry.data.arrayBuffer())
      : entry.data instanceof Uint8Array ? entry.data : enc.encode(String(entry.data));
    const compressed = await deflateRaw(data);
    const useDeflate = compressed && compressed.length < data.length;
    const payload = useDeflate ? compressed : data;
    const method = useDeflate ? 8 : 0;
    const crc = crc32(data);

    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 names
    lv.setUint16(8, method, true);
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x21, true); // 1980-01-01
    lv.setUint32(14, crc, true);
    lv.setUint32(18, payload.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    local.set(nameBytes, 30);

    chunks.push(local, payload);
    central.push({ nameBytes, crc, method, csize: payload.length, usize: data.length, offset });
    offset += local.length + payload.length;
  }

  const centralStart = offset;
  const centralParts = central.map(c => {
    const h = new Uint8Array(46 + c.nameBytes.length);
    const v = new DataView(h.buffer);
    v.setUint32(0, 0x02014b50, true);
    v.setUint16(4, 20, true);
    v.setUint16(6, 20, true);
    v.setUint16(8, 0x0800, true);
    v.setUint16(10, c.method, true);
    v.setUint16(12, 0, true);
    v.setUint16(14, 0x21, true);
    v.setUint32(16, c.crc, true);
    v.setUint32(20, c.csize, true);
    v.setUint32(24, c.usize, true);
    v.setUint16(28, c.nameBytes.length, true);
    v.setUint16(30, 0, true);
    v.setUint16(32, 0, true);
    v.setUint16(34, 0, true);
    v.setUint16(36, 0, true);
    v.setUint32(38, 0, true);
    v.setUint32(42, c.offset, true);
    h.set(c.nameBytes, 46);
    return h;
  });
  const centralSize = centralParts.reduce((s, h) => s + h.length, 0);

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, central.length, true);
  ev.setUint16(10, central.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, centralStart, true);

  return new Blob([concat([...chunks, ...centralParts, eocd])]);
}

const DEFAULT_LIMITS = {
  maxEntries: 2000,
  maxFile: 200 * 1024 * 1024,
  maxTotal: 400 * 1024 * 1024,
  maxRatio: 200
};

/**
 * Read a ZIP. Throws on corruption, unsupported methods, ZIP64 or limits.
 * Returns [{ name, data: Uint8Array }] in central-directory order.
 */
async function readZip(buffer, limits = {}) {
  const lim = { ...DEFAULT_LIMITS, ...limits };
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 22) throw new Error('الملف ليس ZIP صالحاً');

  let eocd = -1;
  const searchEnd = Math.max(0, bytes.length - 22);
  for (let i = bytes.length - 22; i >= searchEnd; i--) {
    if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06) {
      eocd = i; break;
    }
  }
  if (eocd < 0) throw new Error('لم يتم العثور على نهاية ملف ZIP');

  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = dv.getUint16(eocd + 10, true);
  const cdSize = dv.getUint32(eocd + 12, true);
  const cdOffset = dv.getUint32(eocd + 16, true);
  const commentLen = dv.getUint16(eocd + 20, true);

  if (count === 0xffff) throw new Error('الملف يستخدم ZIP64 غير المدعوم في هذه النسخة');
  if (cdOffset + cdSize + commentLen > bytes.length) throw new Error('هيكل ZIP تالف');
  if (count > lim.maxEntries) throw new Error('عدد ملفات ZIP أكبر من الحد المسموح');

  const entries = [];
  let p = cdOffset;
  for (let i = 0; i < count; i++) {
    if (p + 46 > bytes.length || dv.getUint32(p, true) !== 0x02014b50) throw new Error('الملف الرئيسي في ZIP تالف');
    const method = dv.getUint16(p + 10, true);
    const crc = dv.getUint32(p + 16, true);
    const csize = dv.getUint32(p + 20, true);
    const usize = dv.getUint32(p + 24, true);
    const fnLen = dv.getUint16(p + 28, true);
    const extLen = dv.getUint16(p + 30, true);
    const cmtLen = dv.getUint16(p + 32, true);
    const lho = dv.getUint32(p + 42, true);
    if (usize === 0xffffffff || csize === 0xffffffff || lho === 0xffffffff) {
      throw new Error('الملف يستخدم ZIP64 غير المدعوم في هذه النسخة');
    }
    if (csize > lim.maxFile || usize > lim.maxFile) throw new Error('ملف داخلي أكبر من الحد المسموح');
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + fnLen));
    entries.push({ name, method, crc, csize, usize, lho });
    p += 46 + fnLen + extLen + cmtLen;
  }

  const total = entries.reduce((s, e) => s + e.usize, 0);
  if (total > lim.maxTotal) throw new Error('الحجم الكلي للملفات أكبر من الحد المسموح');
  for (const e of entries) {
    if (e.csize > 0 && e.usize / e.csize > lim.maxRatio) throw new Error('مخاطرة انفجار ضغط (zip bomb) — أوقف الاستيراد');
  }

  const out = [];
  for (const e of entries) {
    if (e.lho + 30 > bytes.length || dv.getUint32(e.lho, true) !== 0x04034b50) {
      throw new Error('هيكل ZIP تالف في ملف: ' + e.name);
    }
    const fnLen = dv.getUint16(e.lho + 26, true);
    const extLen = dv.getUint16(e.lho + 28, true);
    const start = e.lho + 30 + fnLen + extLen;
    if (start + e.csize > bytes.length) throw new Error('بيانات ZIP تالف: ' + e.name);
    const raw = bytes.subarray(start, start + e.csize);
    const data = e.method === 0 ? raw : e.method === 8 ? await inflateRaw(raw) : (() => { throw new Error('طريقة ضغط غير مدعومة: ' + e.method); })();
    if (crc32(data) !== e.crc) throw new Error('تعذر التحقق من سلامة الملف: ' + e.name);
    out.push({ name: e.name, data });
  }
  return out;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { createZip, readZip, crc32, DEFAULT_LIMITS };
}
window.MediaPackZip = { createZip, readZip, crc32, DEFAULT_LIMITS };
