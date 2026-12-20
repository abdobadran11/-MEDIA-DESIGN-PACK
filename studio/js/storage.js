/* storage.js — Local-First persistence: IndexedDB for projects, OPFS for media when
   available, IndexedDB blobs as fallback, in-memory as last resort. No uploads. */
'use strict';

const MEDIA_STORE = 'media';
const PROJECT_STORE = 'projects';
const META_STORE = 'meta';
const VERSIONS_STORE = 'versions';
const DB_VERSION = 2;

const memory = { projects: new Map(), media: new Map() };
let db = null;
let dbName = 'mediapack-studio';
let namespaceReady = false;
let opfsRoot = null;
let opfsNamespace = 'default';
let opfsOK = false;
let mode = 'pending'; // pending | idb | opfs | memory
let bootPromise = null;

function safeNamespace(value) {
  const cleaned = String(value || 'default').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48);
  return cleaned || 'default';
}

async function ensureNamespace() {
  if (namespaceReady) return;
  const WL = window.MediaPackWhiteLabel;
  if (WL && typeof WL.ready === 'function') await WL.ready();
  const requested = WL?.config?.storage?.namespace;
  if (WL?.isBlocked?.() || !requested) {
    throw new Error('تعذر تحديد مساحة التخزين: راجع إعدادات النشر أو استعدها.');
  }
  opfsNamespace = safeNamespace(requested);
  dbName = opfsNamespace === 'default' ? 'mediapack-studio' : `mediapack-studio-${opfsNamespace}`;
  namespaceReady = true;
}

const openDB = () => new Promise((resolve, reject) => {
    const req = indexedDB.open(dbName, DB_VERSION);
  req.onupgradeneeded = () => {
    const d = req.result;
    if (!d.objectStoreNames.contains(PROJECT_STORE)) d.createObjectStore(PROJECT_STORE, { keyPath: 'id' });
    if (!d.objectStoreNames.contains(MEDIA_STORE)) {
      const store = d.createObjectStore(MEDIA_STORE, { keyPath: 'id' });
      if (!store.indexNames.contains('projectId')) store.createIndex('projectId', 'projectId', { unique: false });
    }
    if (!d.objectStoreNames.contains(META_STORE)) d.createObjectStore(META_STORE, { keyPath: 'key' });
    if (!d.objectStoreNames.contains(VERSIONS_STORE)) {
      const vs = d.createObjectStore(VERSIONS_STORE, { keyPath: 'id' });
      if (!vs.indexNames.contains('projectId')) vs.createIndex('projectId', 'projectId', { unique: false });
    }
  };
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error || new Error('IndexedDB error'));
  req.onblocked = () => reject(new Error('IndexedDB blocked'));
});

function tx(store, modeName, fn) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, modeName);
    const s = t.objectStore(store);
    let result;
    const req = fn(s);
    if (req) req.onsuccess = () => { result = req.result; };
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error || new Error('transaction failed'));
    t.onabort = () => reject(t.error || new Error('transaction aborted'));
  });
}

async function initStorage() {
  if (bootPromise) return bootPromise;
  bootPromise = (async () => {
    // A blocked deployment must never silently fall back to the default
    // namespace or to in-memory storage with another institution's data.
    await ensureNamespace();
    try {
      if (!('indexedDB' in window)) throw new Error('IndexedDB غير متاح');
      db = await openDB();
      mode = 'idb';
    } catch (e) {
      db = null;
      mode = 'memory';
      console.warn('IndexedDB unavailable; using memory:', e.message);
    }
    try {
      if (navigator.storage && navigator.storage.getDirectory) {
        const root = await navigator.storage.getDirectory();
        opfsRoot = opfsNamespace === 'default' ? root : await root.getDirectoryHandle(opfsNamespace, { create: true });
        // Probe writability without leaving user data behind.
        const fh = await opfsRoot.getFileHandle('__mediapack_probe', { create: true });
        const w = await fh.createWritable();
        await w.write(new Blob(['ok']));
        await w.close();
        await opfsRoot.removeEntry('__mediapack_probe');
        opfsOK = true;
      } else {
        opfsOK = false;
      }
    } catch (e) {
      opfsOK = false;
      opfsRoot = null;
    }
    return { mode: db ? 'idb' : 'memory', opfs: opfsOK };
  })();
  return bootPromise;
}

const isIDB = () => !!db && mode !== 'memory';

function mediaKey(projectId, mediaId) { return `${projectId}::${mediaId}`; }

function safePart(s, fallback = 'media') {
  const cleaned = String(s || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60);
  return cleaned || fallback;
}

function extForType(type, name = '') {
  const map = {
    'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/avif': 'avif',
    'image/gif': 'gif', 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm'
  };
  if (map[type]) return map[type];
  const m = /\.([a-z0-9]+)$/i.exec(name || '');
  return m ? m[1] : 'bin';
}

async function opfsWriteMedia(projectId, media) {
  if (!opfsOK) return false;
  try {
    const dir = await opfsRoot.getDirectoryHandle('projects', { create: true });
    const pd = await dir.getDirectoryHandle(projectId, { create: true });
    const md = await pd.getDirectoryHandle('media', { create: true });
    const ext = extForType(media.type, media.name);
    const file = `${safePart(media.id, 'media')}.${ext}`;
    const fh = await md.getFileHandle(file, { create: true });
    const writable = await fh.createWritable();
    await writable.write(media.blob);
    await writable.close();
    media.file = file;
    media.storage = 'opfs';
    return true;
  } catch (e) {
    opfsOK = false;
    return false;
  }
}

async function opfsReadMedia(projectId, media) {
  if (!opfsOK || !media.file) return null;
  try {
    const dir = await opfsRoot.getDirectoryHandle('projects');
    const pd = await dir.getDirectoryHandle(projectId);
    const md = await pd.getDirectoryHandle('media');
    const fh = await md.getFileHandle(media.file);
    return await fh.getFile();
  } catch (_) {
    return null;
  }
}

async function opfsDeleteProject(projectId) {
  if (!opfsOK) return;
  try {
    const dir = await opfsRoot.getDirectoryHandle('projects');
    await dir.removeEntry(projectId, { recursive: true });
  } catch (_) { /* ignore */ }
}

async function sha256Hex(blob) {
  const buf = await blob.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function opfsReadFile(projectId, name) {
  if (!opfsOK || !opfsRoot) return null;
  try {
    const root = await opfsRoot.getDirectoryHandle('projects');
    const pd = await root.getDirectoryHandle(projectId);
    const md = await pd.getDirectoryHandle('media');
    const fh = await md.getFileHandle(name);
    return await fh.getFile();
  } catch (_) {
    return null;
  }
}

async function opfsMediaFiles(projectId) {
  if (!opfsOK || !opfsRoot) return [];
  try {
    const root = await opfsRoot.getDirectoryHandle('projects');
    const pd = await root.getDirectoryHandle(projectId);
    const md = await pd.getDirectoryHandle('media');
    const files = [];
    for await (const [name, handle] of md.entries()) {
      if (handle.kind === 'file') files.push(name);
    }
    return files.sort();
  } catch (_) {
    return [];
  }
}

function mediaStem(file) {
  const base = String(file || '').split('/').pop() || '';
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(0, dot) : base;
}

// Recover media that still exists in OPFS but whose project/media records lost
// file/storage (older builds, partial writes, or a corrupted metadata record).
// Exact id/extension is identity; without SHA-256 we never use size alone to
// pick a non-exact file. When a hash exists it must match; a hash mismatch on
// the exact name is not enough to attach the wrong bytes.
async function findOpfsMediaFile(projectId, media) {
  const files = await opfsMediaFiles(projectId);
  if (!files.length) return null;
  const stem = safePart(media.id, 'media');
  const ext = extForType(media.type, media.name);
  const sha = media.sha256 ? String(media.sha256).toLowerCase() : null;
  const size = media.size ? Number(media.size) : null;

  const inspect = async (name) => {
    const file = await opfsReadFile(projectId, name);
    if (!file) return false;
    if (size && file.size !== size) return false;
    if (!sha) return 'unknown';
    return (await sha256Hex(file)) === sha;
  };

  const exact = files.find((f) => mediaStem(f) === stem && f.toLowerCase().endsWith(`.${ext}`));
  if (exact) {
    const state = await inspect(exact);
    if (state === true) return exact;
    if (sha) {
      // The exact name may be stale; if exactly one other file has the
      // recorded hash, that is the authoritative asset.
      const matches = [];
      for (const f of files) {
        if (f === exact) continue;
        if ((await inspect(f)) === true) matches.push(f);
      }
      return matches.length ? matches[0] : null;
    }
    // No hash: exact id/extension is still identity; accept only when size
    // agrees or is unknown, never by a bare size match elsewhere.
    return state === 'unknown' ? exact : null;
  }

  // No exact id/extension: size alone is not sufficient evidence. Require a
  // SHA-256 match, and reject ambiguity rather than guessing.
  if (!sha) return null;
  const matches = [];
  for (const f of files) {
    if ((await inspect(f)) === true) matches.push(f);
  }
  return matches.length === 1 ? matches[0] : null;
}

async function recoverProjectOpfsMedia(projectId) {
  if (!opfsOK) return { recovered: 0, project: null };
  const project = await getProject(projectId);
  if (!project) return { recovered: 0, project: null };

  // Media keys are projectId::mediaId. Collapse duplicate ids before touching
  // either store so recovery can never write the same key twice or leave a
  // project record containing duplicate media identities.
  const seen = new Set();
  const uniqueMedia = [];
  const duplicateIds = new Set();
  for (const m of project.media || []) {
    if (!m || !m.id) continue;
    if (seen.has(m.id)) {
      duplicateIds.add(m.id);
      continue;
    }
    seen.add(m.id);
    uniqueMedia.push(m);
  }
  const dedupedProject = duplicateIds.size ? { ...project, media: uniqueMedia } : project;
  if (duplicateIds.size) {
    await tx(PROJECT_STORE, 'readwrite', (s) => s.put(dedupedProject));
  }

  const updates = new Map();
  for (const m of dedupedProject.media || []) {
    if (!m || !m.id) continue;
    if (m.storage === 'idb') continue;
    if (m.storage === 'opfs' && m.file) continue;
    if (m.file && m.storage !== 'opfs') {
      const existing = await opfsReadMedia(projectId, m);
      if (existing) {
        updates.set(m.id, { file: m.file, storage: 'opfs' });
        continue;
      }
    }
    const match = await findOpfsMediaFile(projectId, m);
    if (!match) continue;
    updates.set(m.id, { file: match, storage: 'opfs' });
  }
  if (!updates.size) return { recovered: 0, project: dedupedProject, duplicateIds: [...duplicateIds] };
  const updated = {
    ...dedupedProject,
    media: dedupedProject.media.map((m) => updates.has(m.id) ? { ...m, ...updates.get(m.id) } : m)
  };
  await tx(PROJECT_STORE, 'readwrite', (s) => s.put(updated));
  for (const [id, patch] of updates) {
    const existing = await loadMediaRecord(projectId, id);
    const base = existing || updated.media.find((m) => m.id === id) || {};
    await putMediaRecord(projectId, { ...base, ...patch, blob: undefined });
  }
  return { recovered: updates.size, project: updated, duplicateIds: [...duplicateIds] };
}

async function putMediaRecord(projectId, media) {
  if (!isIDB()) {
    memory.media.set(mediaKey(projectId, media.id), { ...media, projectId });
    return;
  }
  const record = { ...media, projectId, id: mediaKey(projectId, media.id) };
  await tx(MEDIA_STORE, 'readwrite', s => s.put(record));
}

async function loadMediaRecord(projectId, mediaId) {
  if (!isIDB()) return memory.media.get(mediaKey(projectId, mediaId)) || null;
  return tx(MEDIA_STORE, 'readonly', s => s.get(mediaKey(projectId, mediaId)));
}

async function saveProjectRecord(project) {
  await initStorage();
  const now = new Date().toISOString();
  const record = {
    ...project,
    updatedAt: now,
    createdAt: project.createdAt || now,
    media: (project.media || []).map(m => ({
      id: m.id, name: m.name, type: m.type, size: m.size, sha256: m.sha256,
      width: m.width || null, height: m.height || null,
      file: m.file || null, storage: m.storage || 'idb'
    }))
  };
  if (!isIDB()) {
    memory.projects.set(record.id, record);
    for (const m of project.media || []) memory.media.set(mediaKey(record.id, m.id), { ...m, projectId: record.id });
    return record;
  }

  // Persist media first (OPFS when available, else IndexedDB blobs).
  for (const m of project.media || []) {
    if (!m.blob) continue;
    let stored = false;
    try { stored = await opfsWriteMedia(record.id, m); } catch (_) { stored = false; }
    if (stored) {
      await putMediaRecord(record.id, { ...m, blob: undefined, file: m.file, storage: 'opfs' });
    } else {
      await putMediaRecord(record.id, m);
    }
  }
  record.media = (project.media || []).map(m => ({
    id: m.id, name: m.name, type: m.type, size: m.size, sha256: m.sha256,
    width: m.width || null, height: m.height || null,
    file: m.file || null, storage: m.storage || 'idb'
  }));

  await tx(PROJECT_STORE, 'readwrite', s => s.put(record));
  // Keep a lightweight meta pointer to the last project (used for resume).
  try { await tx(META_STORE, 'readwrite', s => s.put({ key: 'lastProject', value: record.id })); } catch (_) {}
  return record;
}

async function listProjects() {
  await initStorage();
  if (!isIDB()) return Array.from(memory.projects.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const all = await tx(PROJECT_STORE, 'readonly', s => s.getAll());
  return all.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
}

async function getProject(id) {
  await initStorage();
  if (!isIDB()) return memory.projects.get(id) || null;
  return tx(PROJECT_STORE, 'readonly', s => s.get(id));
}

async function loadProjectAssets(id) {
  const initial = await getProject(id);
  if (!initial) return null;
  const recovered = await recoverProjectOpfsMedia(id);
  const project = recovered.project || await getProject(id);
  if (!project) return null;
  const media = [];
  for (const m of project.media || []) {
    let blob = null;
    if (m.storage === 'opfs' || (!m.blob && opfsOK)) blob = await opfsReadMedia(id, m);
    if (!blob && isIDB()) {
      const rec = await loadMediaRecord(id, m.id);
      blob = rec?.blob || null;
    }
    if (blob) media.push({ ...m, blob });
  }
  return { ...project, media };
}

function newProjectId() {
  return (crypto.randomUUID?.() || `proj_${Date.now()}_${Math.random().toString(36).slice(2)}`).replace(/[^a-zA-Z0-9_-]/g, "");
}

async function copyProject(id, newName) {
  const src = await loadProjectAssets(id);
  if (!src) throw new Error("المشروع غير موجود.");
  const now = new Date().toISOString();
  const copy = {
    ...src,
    id: newProjectId(),
    name: String(newName || `${src.name || "مشروع"} (نسخة)`).slice(0, 200),
    importedFromId: id,
    importedAt: now,
    createdAt: src.createdAt || now,
    updatedAt: now
  };
  await saveProjectRecord(copy);
  const versions = await loadProjectVersions(id);
  if (versions?.versions?.length) {
    await saveProjectVersions(copy.id, versions.versions.map((v, i) => ({
      ...v,
      id: `${copy.id}::${i}`,
      projectId: copy.id
    })));
  }
  return copy;
}

async function renameProject(id, name) {
  const p = await loadProjectAssets(id);
  if (!p) throw new Error("المشروع غير موجود.");
  const clean = String(name || "").trim().slice(0, 200);
  if (!clean) throw new Error("اسم المشروع مطلوب.");
  p.name = clean;
  p.updatedAt = new Date().toISOString();
  await saveProjectRecord(p);
  return p;
}

async function deleteProject(id) {
  await initStorage();
  if (isIDB()) {
    await tx(PROJECT_STORE, 'readwrite', s => s.delete(id));
    const media = await tx(MEDIA_STORE, 'readonly', s => s.getAll());
    const keys = media.filter(m => m.projectId === id).map(m => m.id);
    if (keys.length) {
      await tx(MEDIA_STORE, 'readwrite', s => { for (const k of keys) s.delete(k); });
    }
  } else {
    memory.projects.delete(id);
    for (const k of Array.from(memory.media.keys())) if (k.startsWith(id + '::')) memory.media.delete(k);
  }
  await opfsDeleteProject(id);
  await deleteProjectVersions(id);
}

async function clearProjectMedia(id) {
  if (isIDB()) {
    const media = await tx(MEDIA_STORE, 'readonly', s => s.getAll());
    const keys = media.filter(m => m.projectId === id).map(m => m.id);
    if (keys.length) await tx(MEDIA_STORE, 'readwrite', s => { for (const k of keys) s.delete(k); });
  }
  for (const k of Array.from(memory.media.keys())) if (k.startsWith(id + '::')) memory.media.delete(k);
  await opfsDeleteProject(id);
  await deleteProjectVersions(id);
}

async function storageInfo() {
  await initStorage();
  let estimate = { usage: 0, quota: 0 };
  try { estimate = await navigator.storage.estimate() || estimate; } catch (_) {}
  let persisted = false;
  try { persisted = await navigator.storage.persisted ? await navigator.storage.persisted() : false; } catch (_) {}
  let projects = 0, media = 0;
  try {
    if (isIDB()) {
      projects = (await tx(PROJECT_STORE, 'readonly', s => s.count())) || 0;
      media = (await tx(MEDIA_STORE, 'readonly', s => s.count())) || 0;
    } else {
      projects = memory.projects.size;
      media = memory.media.size;
    }
  } catch (_) {}
  const usage = estimate.usage || 0;
  const quota = estimate.quota || 0;
  const usageRatio = quota > 0 ? Math.min(1, usage / quota) : 0;
  return {
    mode: isIDB() ? 'indexedDB' : 'memory',
    opfs: opfsOK,
    namespace: opfsNamespace,
    dbName,
    opfsNamespace,
    persisted,
    usage,
    quota,
    usageRatio,
    nearFull: usageRatio >= 0.9,
    full: usageRatio >= 1,
    projects,
    media,
    canPersist: !!(navigator.storage && navigator.storage.persist)
  };
}

async function requestPersistent() {
  try {
    if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist();
  } catch (_) {}
  return false;
}

async function saveMeta(key, value) {
  await initStorage();
  if (!isIDB()) { memory.meta = memory.meta || new Map(); memory.meta.set(key, value); return; }
  await tx(META_STORE, 'readwrite', s => s.put({ key, value }));
}

async function loadMeta(key) {
  await initStorage();
  if (!isIDB()) return (memory.meta || new Map()).get(key) || null;
  return tx(META_STORE, 'readonly', s => s.get(key)).then(r => r?.value ?? null);
}

async function saveProjectVersions(projectId, versions) {
  const id = String(projectId || '');
  if (!id) throw new Error('معرّف مشروع مطلوب لحفظ الإصدارات.');
  const clean = (Array.isArray(versions) ? versions : []).map((v, i) => ({
    id: String(v?.id || `${id}::v${i + 1}`),
    projectId: id,
    label: String(v?.label || `إصدار ${i + 1}`).slice(0, 120),
    date: String(v?.date || new Date().toISOString()),
    xml: String(v?.xml || '')
  })).slice(-20);
  const record = { id, projectId: id, versions: clean, updatedAt: new Date().toISOString() };
  if (!isIDB()) {
    memory.versions = memory.versions || new Map();
    memory.versions.set(id, record);
    return record;
  }
  await tx(VERSIONS_STORE, 'readwrite', s => s.put(record));
  return record;
}

async function loadProjectVersions(projectId) {
  const id = String(projectId || '');
  if (!id) return null;
  if (!isIDB()) return (memory.versions || new Map()).get(id) || null;
  return tx(VERSIONS_STORE, 'readonly', s => s.get(id)) || null;
}

async function deleteProjectVersions(projectId) {
  const id = String(projectId || '');
  if (!id) return;
  if (!isIDB()) {
    (memory.versions || new Map()).delete(id);
    return;
  }
  await tx(VERSIONS_STORE, 'readwrite', s => s.delete(id));
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { initStorage, listProjects, getProject, loadProjectAssets,
    deleteProject, clearProjectMedia, copyProject, renameProject, storageInfo, requestPersistent, saveMeta, loadMeta,
    saveProject: saveProjectRecord, saveProjectVersions, loadProjectVersions, deleteProjectVersions,
    recoverProjectOpfsMedia };
}
window.MediaPackStorage = {
  initStorage, listProjects, getProject, loadProjectAssets,
  deleteProject, clearProjectMedia, copyProject, renameProject, storageInfo, requestPersistent, saveMeta, loadMeta,
  saveProject: saveProjectRecord, saveProjectVersions, loadProjectVersions, deleteProjectVersions,
  recoverProjectOpfsMedia
};
