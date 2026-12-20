/* white-label.js — runtime white-label configuration.
   The engine stays shared; each deployment supplies a small settings file for
   name, logo, colors, catalog scope, storage namespace and cache namespace.
   No institution data is sent anywhere. */
'use strict';

(function () {
  const DEFAULT_CONFIG = {
    schemaVersion: 1,
    slug: 'default',
    name: 'MEDIA STUDIO OS',
    shortName: 'MEDIA STUDIO OS',
    developer: 'BADRAN TECH',
    description: 'استوديو تصميم محلي الأول.',
    tagline: 'BADRAN TECH · Local-First · محفوظ على جهازك',
    engine: { version: '4.1' },
    logo: null,
    brandInitials: 'MS',
    colors: { primary: '#061344', accent: '#c9a54a', font: 'Cairo' },
    storage: { namespace: 'default' },
    serviceWorker: {
      cacheName: 'media-studio-os-v4.1',
      cachePrefix: 'media-studio-os-',
      scriptVersion: '4.1'
    },
    catalog: {},
    rights: { developer: 'BADRAN TECH' }
  };

  let readyPromise = null;

  const $ = (id) => document.getElementById(id);
  const hex = (value, fallback) => (/^#[0-9a-f]{6}$/i.test(String(value || '')) ? String(value) : fallback);
  const CONFIG_SNAPSHOT_KEY = 'mediapack.white-label.config.v1';
  const REGISTRY_KEY = 'mediapack.white-label.registry.v1';
  const SNAPSHOT_LIMIT = 262144;

  function initials(name) {
    const cleaned = String(name || '').replace(/[^\p{L}\p{N}]/gu, '').slice(0, 2);
    return cleaned || 'MS';
  }

  function normalizeConfig(raw) {
    const r = raw || {};
    const colors = r.colors || {};
    const engine = r.engine || {};
    const sw = r.serviceWorker || {};
    const storage = r.storage || {};
    return {
      schemaVersion: Number(r.schemaVersion || 1),
      slug: String(r.slug || 'default').slice(0, 80),
      name: String(r.name || 'MEDIA STUDIO OS').slice(0, 120),
      shortName: String(r.shortName || r.name || 'MEDIA STUDIO OS').slice(0, 48),
      developer: String(r.developer || 'BADRAN TECH').slice(0, 120),
      description: String(r.description || '').slice(0, 500),
      tagline: String(r.tagline || 'Local-First · محفوظ على جهازك').slice(0, 240),
      engine: { version: String(engine.version || '4.1') },
      logo: r.logo ? String(r.logo) : null,
      brandInitials: String(r.brandInitials || initials(r.name) || 'MS').slice(0, 8),
      colors: {
        primary: hex(colors.primary, '#061344'),
        accent: hex(colors.accent, '#c9a54a'),
        font: String(colors.font || 'Cairo')
      },
      storage: { namespace: String(storage.namespace || 'default').slice(0, 80) },
      strictConfig: Boolean(r.strictConfig),
      serviceWorker: {
        cacheName: String(sw.cacheName || 'media-studio-os-v4.1').slice(0, 120),
        cachePrefix: String(sw.cachePrefix || 'media-studio-os-').slice(0, 120),
        scriptVersion: String(sw.scriptVersion || '4.1').slice(0, 120)
      },
      catalog: r.catalog && typeof r.catalog === 'object' ? r.catalog : {},
      rights: {
        developer: String((r.rights && r.rights.developer) || 'BADRAN TECH').slice(0, 120),
        notice: String((r.rights && r.rights.notice) || '').slice(0, 2000),
        engineLicense: String((r.rights && r.rights.engineLicense) || '').slice(0, 500)
      }
    };
  }

  let config = normalizeConfig(DEFAULT_CONFIG);

  function applyBranding() {
    const set = (selector, value) => {
      const el = document.querySelector(selector);
      if (el) el.textContent = value;
    };

    const mark = document.querySelector('.brand-mark');
    if (mark) {
      mark.replaceChildren();
      if (config.logo) {
        const img = document.createElement('img');
        img.src = config.logo;
        img.alt = '';
        img.className = 'brand-logo-img';
        mark.append(img);
      } else {
        mark.textContent = config.brandInitials;
      }
    }

    set('.brand h1', config.name);
    set('.brand p', config.tagline);

    const appMark = document.querySelector('.app-mark');
    if (appMark) {
      appMark.replaceChildren();
      if (config.logo) {
        const img = document.createElement('img');
        img.src = config.logo;
        img.alt = '';
        img.className = 'app-logo-img';
        appMark.append(img);
      } else {
        appMark.textContent = config.brandInitials;
      }
    }
    set('.app-card strong', config.name);
    set('.app-card .mini', `هوية البرنامج · ${config.developer} · ${config.engine.version} · ثابتة`);

    const root = document.documentElement;
    root.style.setProperty('--navy', config.colors.primary);
    root.style.setProperty('--gold', config.colors.accent);
    root.style.setProperty('--app-font', config.colors.font);
  }

  function applyMeta() {
    document.title = config.name;
    const setMeta = (name, content) => {
      let meta = document.querySelector(`meta[name="${CSS.escape(name)}"]`);
      if (!meta) {
        meta = document.createElement('meta');
        meta.name = name;
        document.head.append(meta);
      }
      meta.content = content;
    };
    setMeta('description', config.description);
    setMeta('theme-color', config.colors.primary);
    setMeta('application-name', config.shortName);
    setMeta('apple-mobile-web-app-title', config.shortName);
  }

  function snapshotKey() {
    return `${CONFIG_SNAPSHOT_KEY}:${location.pathname.replace(/\/index\.html$/, '')}`;
  }

  function validateConfigObject(raw) {
    const errors = [];
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, errors: ['config must be a JSON object'] };
    }
    const req = (path, value) => {
      if (value === undefined || value === null || (typeof value === 'string' && !value.trim())) {
        errors.push(`${path} is required`);
      }
    };
    req('slug', raw.slug);
    req('name', raw.name);
    req('developer', raw.developer);
    req('engine.version', raw.engine?.version);

    const colors = raw.colors || {};
    req('colors.primary', colors.primary);
    req('colors.accent', colors.accent);
    req('colors.font', colors.font);
    if (!/^#[0-9a-f]{6}$/i.test(String(colors.primary || ''))) errors.push('colors.primary must be #rrggbb');
    if (!/^#[0-9a-f]{6}$/i.test(String(colors.accent || ''))) errors.push('colors.accent must be #rrggbb');

    req('storage.namespace', raw.storage?.namespace);
    const namespace = String(raw.storage?.namespace || '');
    if (namespace && !/^[A-Za-z0-9_-]{1,48}$/.test(namespace)) {
      errors.push('storage.namespace contains unsupported characters');
    }

    req('serviceWorker.cacheName', raw.serviceWorker?.cacheName);
    req('serviceWorker.cachePrefix', raw.serviceWorker?.cachePrefix);
    const prefix = String(raw.serviceWorker?.cachePrefix || '');
    if (prefix && !prefix.endsWith('-')) errors.push('serviceWorker.cachePrefix must end with "-"');

    req('rights.developer', raw.rights?.developer);
    req('rights.notice', raw.rights?.notice);
    return { ok: errors.length === 0, errors };
  }

  function blockConfig(message) {
    config = normalizeConfig(DEFAULT_CONFIG);
    config.strictConfig = true;
    config.storage.namespace = '';
    config.missing = true;
    config.status = 'missing';
    config.error = message;
    applyBranding();
    applyMeta();
    return config;
  }

  function readSnapshot() {
    try {
      const raw = localStorage.getItem(snapshotKey());
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!validateConfigObject(parsed).ok) return null;
      return normalizeConfig(parsed);
    } catch (err) {
      return null;
    }
  }

  function saveSnapshot(value) {
    try {
      const raw = JSON.stringify(value);
      if (raw.length > SNAPSHOT_LIMIT) return false;
      localStorage.setItem(snapshotKey(), raw);
      return true;
    } catch (err) {
      return false;
    }
  }

  function readRegistry() {
    try {
      const parsed = JSON.parse(localStorage.getItem(REGISTRY_KEY) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
      return [];
    }
  }

  function writeRegistry(list) {
    try {
      localStorage.setItem(REGISTRY_KEY, JSON.stringify(list));
      return true;
    } catch (err) {
      return false;
    }
  }

  // Per-origin registry is a last-resort guard for same-origin deployments.
  // It is not a security boundary: institutional isolation requires separate
  // origins. It catches accidental duplicate namespace/cache names before the
  // app opens either storage or registers a service worker.
  function registerDeployment(cfg) {
    const registry = readRegistry();
    const same = registry.find((e) => e && e.slug === cfg.slug);
    const other = registry.find((e) =>
      e && e.slug !== cfg.slug &&
      (e.namespace === cfg.storage.namespace ||
       e.cacheName === cfg.serviceWorker.cacheName ||
       e.cachePrefix === cfg.serviceWorker.cachePrefix)
    );

    if ((same && (same.namespace !== cfg.storage.namespace || same.cacheName !== cfg.serviceWorker.cacheName)) || other) {
      config.conflict = true;
      config.conflictWith = other || same;
      return false;
    }

    const next = registry.filter((e) => !e || e.slug !== cfg.slug);
    next.push({
      slug: cfg.slug,
      namespace: cfg.storage.namespace,
      cacheName: cfg.serviceWorker.cacheName,
      cachePrefix: cfg.serviceWorker.cachePrefix,
      engineVersion: cfg.engine.version,
      updatedAt: Date.now()
    });
    writeRegistry(next);
    return true;
  }

  async function load() {
    let raw = null;
    let loadError = null;
    let loaded = null;
    let source = 'file';

    try {
      const url = new URL('white-label.config.json', document.baseURI);
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      raw = await res.json();
    } catch (err) {
      loadError = err;
    }

    if (raw !== null) {
      // Valid JSON is not valid configuration: missing/empty required fields
      // must be rejected instead of being silently completed from defaults.
      const check = validateConfigObject(raw);
      if (!check.ok) {
        const snapshot = readSnapshot();
        if (snapshot) {
          loaded = snapshot;
          source = 'snapshot';
        } else {
          return blockConfig(`Invalid settings: ${check.errors.join('; ')}`);
        }
      } else {
        loaded = normalizeConfig(raw);
      }
    } else {
      const snapshot = readSnapshot();
      if (snapshot) {
        loaded = snapshot;
        source = 'snapshot';
      } else {
        return blockConfig(loadError?.message || 'Unable to read settings');
      }
    }

    config = loaded;
    config.status = source === 'snapshot' ? 'restored' : 'ok';
    if (source === 'snapshot') {
      config.warning = 'تم استعادة إعدادات النشر من نسخة محفوظة؛ تأكد من صحة ملف الإعدادات.';
    }
    if (!registerDeployment(config)) {
      config.status = 'conflict';
    } else if (source === 'file') {
      saveSnapshot(config);
    }
    applyBranding();
    applyMeta();
    return config;
  }

  function ready() {
    if (!readyPromise) readyPromise = load();
    return readyPromise;
  }

  function getAppIdentity() {
    return {
      id: 'app',
      name: config.name,
      kind: 'app',
      logo: config.logo,
      primary: config.colors.primary,
      accent: config.colors.accent,
      font: config.colors.font,
      frame: '',
      developer: config.developer,
      engineVersion: config.engine.version
    };
  }

  async function applyCatalog(catalog) {
    const CAT = window.MediaPackCatalog;
    const cfg = config.catalog || {};
    let records = Array.isArray(catalog.records) ? catalog.records.slice() : [];

    if (Array.isArray(cfg.includeIds) && cfg.includeIds.length) {
      const allowed = new Set(cfg.includeIds.map(String));
      records = records.filter((r) => allowed.has(String(r.id)));
    }
    if (Array.isArray(cfg.excludeIds)) {
      const excluded = new Set(cfg.excludeIds.map(String));
      records = records.filter((r) => !excluded.has(String(r.id)));
    }

    if (cfg.customPackUrl) {
      const url = new URL(cfg.customPackUrl, document.baseURI);
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) throw new Error(`تعذر تحميل قوالب إضافية: HTTP ${res.status}`);
      const pack = await res.json();
      const extra = Array.isArray(pack) ? pack : (pack.records || []);
      const seen = new Set(records.map((r) => String(r.id)));
      for (const item of extra) {
        if (!item || !item.id) continue;
        const id = String(item.id);
        if (seen.has(id)) continue;
        records.push(item);
        seen.add(id);
      }
    }

    const templates = records.filter((r) => r.id !== 'إطار');
    const frames = records.filter((r) => r.id === 'إطار');
    const categories = (catalog.categories || []).filter((c) =>
      records.some((r) => CAT && CAT.categoryOf ? CAT.categoryOf(r) === c.id : false)
    );
    return { ...catalog, records, templates, frames, categories };
  }

  window.MediaPackWhiteLabel = {
    ready,
    load,
    get config() { return config; },
    isBlocked() { return config.status === 'missing' || config.status === 'conflict' || config.missing === true; },
    getConfigStatus() { return config.status; },
    getAppIdentity,
    applyCatalog
  };
})();