'use strict';
// Seiten übersetzen – direkt auf dem eigenen Rechner.
// Die Übersetzung läuft mit Bergamot, derselben Technik wie die Übersetzung in Firefox.
// Die Sprachpakete kommen einmalig von Mozilla und liegen danach im Ordner „sprachpakete“.
// Der Seitentext selbst verlässt den Rechner nie.
const { app, BrowserWindow, ipcMain, net, session } = require('electron');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');

const RECORDS_URL = 'https://firefox.settings.services.mozilla.com/v1/buckets/main/collections/translations-models/records';
const ATTACHMENTS = 'https://firefox-settings-attachments.cdn.mozilla.net/';
const RECORDS_MAX_AGE = 7 * 24 * 60 * 60 * 1000;
const IDLE_CLOSE = 5 * 60 * 1000;

// Sprachen, die Katti in der Oberfläche mit Namen kennt (Mozilla-Kürzel).
const LANGUAGE_NAMES = {
  de: 'Deutsch', en: 'Englisch', fr: 'Französisch', es: 'Spanisch', it: 'Italienisch', nl: 'Niederländisch',
  pt: 'Portugiesisch', pl: 'Polnisch', cs: 'Tschechisch', sk: 'Slowakisch', sl: 'Slowenisch', hr: 'Kroatisch',
  sr: 'Serbisch', bs: 'Bosnisch', bg: 'Bulgarisch', ro: 'Rumänisch', hu: 'Ungarisch', el: 'Griechisch',
  da: 'Dänisch', sv: 'Schwedisch', nb: 'Norwegisch', nn: 'Norwegisch (Nynorsk)', fi: 'Finnisch', et: 'Estnisch',
  lv: 'Lettisch', lt: 'Litauisch', is: 'Isländisch', ga: 'Irisch', mt: 'Maltesisch', sq: 'Albanisch',
  ru: 'Russisch', uk: 'Ukrainisch', be: 'Belarussisch', tr: 'Türkisch', az: 'Aserbaidschanisch', ka: 'Georgisch',
  ar: 'Arabisch', fa: 'Persisch', he: 'Hebräisch', hi: 'Hindi', bn: 'Bengalisch', ur: 'Urdu', ta: 'Tamil',
  te: 'Telugu', ml: 'Malayalam', kn: 'Kannada', mr: 'Marathi', gu: 'Gujarati', th: 'Thailändisch',
  vi: 'Vietnamesisch', id: 'Indonesisch', ms: 'Malaiisch', tl: 'Tagalog', ja: 'Japanisch', ko: 'Koreanisch',
  'zh-Hans': 'Chinesisch (vereinfacht)', 'zh-Hant': 'Chinesisch (traditionell)', ca: 'Katalanisch',
  gl: 'Galicisch', eu: 'Baskisch', af: 'Afrikaans', ug: 'Uigurisch', sw: 'Suaheli'
};

let hooks = { registerProtocol: () => {}, onChange: () => {} };
let records = null;
let registry = null;
let win = null;
let ready = null;
let readyResolve = null;
let idleTimer = null;
let serial = 0;
const jobs = new Map();
const inFlight = new Map();
const download = { active: false, received: 0, total: 0, label: '' };
let lastError = null;

const dir = () => path.join(app.getPath('userData'), 'sprachpakete');

// ── Sprachkürzel ──────────────────────────────────────────────
function normalizeLang(value) {
  const raw = String(value || '').trim().replace('_', '-');
  if (!raw) return '';
  const lower = raw.toLowerCase();
  if (/^zh(-|$)/.test(lower)) return /hant|tw|hk|mo/.test(lower) ? 'zh-Hant' : 'zh-Hans';
  const base = lower.split('-')[0];
  if (base === 'no') return 'nb';
  if (base === 'iw') return 'he';
  if (base === 'in') return 'id';
  if (base === 'fil') return 'tl';
  return base;
}

const name = (code) => LANGUAGE_NAMES[code] || code;

// ── Verzeichnis der Sprachpakete (von Mozilla) ────────────────
function compareVersion(a, b) {
  const pa = String(a).split('.').map((x) => parseInt(x, 10) || 0);
  const pb = String(b).split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  }
  return 0;
}

async function loadRecords() {
  if (records) return records;
  const file = path.join(dir(), 'verzeichnis.json');
  let cached = null;
  try {
    const st = fs.statSync(file);
    cached = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (Date.now() - st.mtimeMs < RECORDS_MAX_AGE && Array.isArray(cached)) return (records = cached);
  } catch { /* noch nichts da */ }
  try {
    const res = await net.fetch(RECORDS_URL, { cache: 'no-store' });
    if (!res.ok) throw new Error('Verzeichnis: HTTP ' + res.status);
    const data = (await res.json()).data;
    if (!Array.isArray(data) || !data.length) throw new Error('Verzeichnis leer');
    fs.mkdirSync(dir(), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(data));
    return (records = data);
  } catch (err) {
    if (Array.isArray(cached)) return (records = cached);
    throw new Error('Die Liste der Sprachpakete ist gerade nicht erreichbar. Bist du online?');
  }
}

// Pro Sprachrichtung das neueste vollständige Paket. Pakete, die Mozilla nur
// für Test-Kanäle freigibt, nimmt Katti nur, wenn es nichts anderes gibt.
function buildRegistry(list, maxMajor) {
  const groups = new Map();
  for (const r of list) {
    if (!r || !r.fromLang || !r.toLang || !r.fileType || !r.attachment || !r.attachment.location) continue;
    const key = `${r.fromLang}|${r.toLang}|${r.version}`;
    if (!groups.has(key)) {
      groups.set(key, { from: r.fromLang, to: r.toLang, version: String(r.version || '0'), test: false, files: {} });
    }
    const g = groups.get(key);
    if (/channel|nightly|beta/i.test(r.filter_expression || '')) g.test = true;
    g.files[r.fileType] = {
      name: ATTACHMENTS + r.attachment.location,
      size: r.attachment.size || 0,
      expectedSha256Hash: r.attachment.hash || ''
    };
  }
  const best = new Map();
  for (const g of groups.values()) {
    const f = g.files;
    if (!f.model || !f.lex || !(f.vocab || (f.srcvocab && f.trgvocab))) continue;
    if (maxMajor && (parseInt(g.version, 10) || 0) > maxMajor) continue;
    const key = g.from + '|' + g.to;
    const cur = best.get(key);
    const better = !cur || (cur.test && !g.test) || (cur.test === g.test && compareVersion(g.version, cur.version) > 0);
    if (better) best.set(key, g);
  }
  return [...best.values()].map((g) => ({
    from: g.from,
    to: g.to,
    version: g.version,
    files: Object.fromEntries(['model', 'lex', 'vocab', 'srcvocab', 'trgvocab'].filter((k) => g.files[k]).map((k) => [k, g.files[k]]))
  }));
}

async function getRegistry() {
  if (registry) return registry;
  const list = await loadRecords();
  const maxMajor = parseInt(process.env.KATTI_MODELL_MAX || '', 10) || 0;
  registry = buildRegistry(list, maxMajor);
  return registry;
}

// Welche Pakete braucht from → to? Direkt oder über Englisch.
async function route(from, to) {
  const reg = await getRegistry();
  const find = (a, b) => reg.find((m) => m.from === a && m.to === b);
  if (from === to) return [];
  const direct = find(from, to);
  if (direct) return [direct];
  const a = find(from, 'en');
  const b = find('en', to);
  if (a && b) return [a, b];
  return null;
}

async function languages() {
  const reg = await getRegistry();
  const targets = new Set(reg.filter((m) => m.from === 'en').map((m) => m.to));
  targets.add('en');
  return [...targets].map((code) => ({ code, name: name(code) })).sort((x, y) => x.name.localeCompare(y.name, 'de'));
}

// ── Dateien laden und zwischenspeichern ───────────────────────
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

async function fetchFile(url, hash) {
  const safe = /^[a-f0-9]{64}$/i.test(hash || '') ? hash.toLowerCase() : sha256(Buffer.from(url));
  const target = path.join(dir(), safe + '.bin');
  try {
    const buf = await fs.promises.readFile(target);
    if (!hash || sha256(buf) === safe) return buf;
  } catch { /* noch nicht geladen */ }
  if (!String(url).startsWith(ATTACHMENTS)) throw new Error('Unbekannte Quelle für Sprachpaket');

  const res = await net.fetch(url);
  if (!res.ok) throw new Error('Sprachpaket: HTTP ' + res.status);
  const total = parseInt(res.headers.get('content-length') || '0', 10) || 0;
  download.active = true;
  download.total += total;
  hooks.onChange();
  const chunks = [];
  const reader = res.body.getReader();
  let last = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(Buffer.from(value));
      download.received += value.length;
      if (Date.now() - last > 250) { last = Date.now(); hooks.onChange(); }
    }
  } finally {
    if (![...inFlight.keys()].some((k) => k !== url)) {
      download.active = false;
      download.received = 0;
      download.total = 0;
    }
    hooks.onChange();
  }
  let buf = Buffer.concat(chunks);
  const rawHash = sha256(buf);
  if (buf[0] === 0x1f && buf[1] === 0x8b) buf = zlib.gunzipSync(buf);
  if (hash && rawHash !== safe && sha256(buf) !== safe) throw new Error('Sprachpaket beschädigt (Prüfsumme passt nicht)');
  fs.mkdirSync(dir(), { recursive: true });
  const tmp = target + '.tmp';
  await fs.promises.writeFile(tmp, buf);
  await fs.promises.rename(tmp, target);
  return buf;
}

function getFile(url, hash) {
  if (!inFlight.has(url)) {
    const p = fetchFile(url, hash).finally(() => inFlight.delete(url));
    inFlight.set(url, p);
  }
  return inFlight.get(url);
}

function storageInfo() {
  let bytes = 0;
  let files = 0;
  try {
    for (const f of fs.readdirSync(dir())) {
      if (!f.endsWith('.bin')) continue;
      bytes += fs.statSync(path.join(dir(), f)).size;
      files += 1;
    }
  } catch { /* leer */ }
  return { bytes, files };
}

function clearStorage() {
  closeWindow();
  try {
    for (const f of fs.readdirSync(dir())) {
      if (f.endsWith('.bin') || f.endsWith('.tmp')) fs.unlinkSync(path.join(dir(), f));
    }
  } catch { /* egal */ }
  return storageInfo();
}

// ── Das unsichtbare Übersetzer-Fenster ────────────────────────
function closeWindow() {
  clearTimeout(idleTimer);
  if (win && !win.isDestroyed()) win.destroy();
  win = null;
  ready = null;
  for (const job of jobs.values()) job.reject(new Error('Übersetzer wurde beendet'));
  jobs.clear();
}

function touch() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => { if (!jobs.size) closeWindow(); }, IDLE_CLOSE);
}

function ensureWindow() {
  if (win && !win.isDestroyed() && ready) return ready;
  const ses = session.fromPartition('katti-uebersetzer');
  hooks.registerProtocol(ses);
  ready = new Promise((resolve, reject) => {
    readyResolve = resolve;
    setTimeout(() => reject(new Error('Übersetzer startet nicht')), 30000);
  });
  ready.catch(() => {});
  win = new BrowserWindow({
    show: false,
    width: 320,
    height: 240,
    skipTaskbar: true,
    webPreferences: {
      session: ses,
      preload: path.join(__dirname, 'preload-translator.js'),
      sandbox: true,
      contextIsolation: true,
      backgroundThrottling: false,
      spellcheck: false
    }
  });
  win.webContents.on('render-process-gone', (_e, details) => {
    lastError = 'Übersetzer abgestürzt (' + (details && details.reason) + ')';
    const old = win;
    win = null;
    ready = null;
    for (const job of jobs.values()) job.reject(new Error(lastError));
    jobs.clear();
    try { if (old && !old.isDestroyed()) old.destroy(); } catch { /* egal */ }
  });
  win.webContents.on('console-message', (e) => {
    const msg = e && e.message;
    if (msg && /error|fehler/i.test(msg)) console.log('[Katti] Übersetzer:', msg);
  });
  win.loadURL('katti://uebersetzer/');
  return ready;
}

async function call(nameOfCall, payload) {
  await ensureWindow();
  touch();
  const id = ++serial;
  return new Promise((resolve, reject) => {
    // Notbremse: nichts darf ewig hängen (das erste Mal dauert wegen des Downloads länger).
    const timer = setTimeout(() => {
      if (jobs.delete(id)) reject(new Error('Der Übersetzer antwortet nicht'));
    }, 10 * 60 * 1000);
    jobs.set(id, {
      resolve: (v) => { clearTimeout(timer); resolve(v); },
      reject: (e) => { clearTimeout(timer); reject(e); }
    });
    win.webContents.send('uebersetzer:auftrag', { id, name: nameOfCall, payload });
  }).finally(touch);
}

const fromTranslator = (e) => win && !win.isDestroyed() && e.sender === win.webContents;

// ── Öffentliche Aufgaben ──────────────────────────────────────
// Sprache bestimmen: erst am Text (franc), sonst am lang-Attribut der Seite.
async function detect(sample, langAttr) {
  const attr = normalizeLang(langAttr);
  let guess = null;
  const text = String(sample || '').slice(0, 4000);
  if (text.replace(/\s+/g, '').length >= 80) {
    try { guess = await call('erkennen', { text }); } catch { guess = null; }
  }
  if (guess && guess.code && guess.score >= 0.6) return { from: guess.code, how: 'text' };
  if (attr) return { from: attr, how: 'lang' };
  if (guess && guess.code) return { from: guess.code, how: 'text-unsicher' };
  return { from: '', how: 'unbekannt' };
}

async function translate(from, to, items) {
  const path_ = await route(from, to);
  if (path_ === null) {
    throw new Error(`Für ${name(from)} → ${name(to)} gibt es kein Sprachpaket.`);
  }
  if (!path_.length) return items.map((i) => i.text);
  const texts = await call('uebersetzen', { from, to, items });
  return texts;
}

function status() {
  return {
    download: download.active ? { received: download.received, total: download.total } : null,
    windowOpen: !!(win && !win.isDestroyed()),
    lastError
  };
}

function init(h) {
  hooks = { ...hooks, ...h };
  ipcMain.on('uebersetzer:bereit', (e) => { if (fromTranslator(e) && readyResolve) readyResolve(); });
  ipcMain.on('uebersetzer:antwort', (e, msg) => {
    if (!fromTranslator(e) || !msg) return;
    const job = jobs.get(msg.id);
    if (!job) return;
    jobs.delete(msg.id);
    if (msg.error) job.reject(new Error(msg.error));
    else job.resolve(msg.result);
  });
  ipcMain.handle('uebersetzer:verzeichnis', async (e) => (fromTranslator(e) ? getRegistry() : []));
  ipcMain.handle('uebersetzer:datei', async (e, url, hash) => {
    if (!fromTranslator(e)) throw new Error('Nicht erlaubt');
    try {
      return await getFile(String(url), String(hash || ''));
    } catch (err) {
      console.error('[Katti] Sprachpaket laden:', url, err && err.message);
      throw err;
    }
  });
}

module.exports = {
  init, detect, translate, languages, route, status, storageInfo, clearStorage, closeWindow,
  normalizeLang, name, LANGUAGE_NAMES, getRegistry
};
