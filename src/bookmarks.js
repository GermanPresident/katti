'use strict';
// Lesezeichen – mit Ordnern und Import aus Opera, Edge, Chrome, Brave und Vivaldi
// (Lesezeichen und auf Wunsch auch der Verlauf).
const { app } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

const FILE = () => path.join(app.getPath('userData'), 'katti-lesezeichen.json');
const MAX = 20000;
let items = []; // { id, type: 'link' | 'ordner', title, url, parent, added }
let nextId = 1;
let saveTimer = null;

function load() {
  try {
    const raw = JSON.parse(fs.readFileSync(FILE(), 'utf8'));
    if (Array.isArray(raw.items)) items = raw.items.filter((i) => i && i.id && (i.type === 'ordner' || typeof i.url === 'string'));
  } catch { items = []; }
  nextId = items.reduce((m, i) => Math.max(m, i.id), 0) + 1;
}

function saveNow() {
  clearTimeout(saveTimer);
  try {
    const tmp = FILE() + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ items }));
    fs.renameSync(tmp, FILE());
  } catch (err) { console.error('[Katti] Lesezeichen speichern:', err && err.message); }
}

function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 800);
}

const clean = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
const okUrl = (u) => /^(https?|file|ftp):\/\//i.test(String(u || '')) && String(u).length < 4000;

function folder(title, parent = 0) {
  const name = clean(title, 120) || 'Ordner';
  const existing = items.find((i) => i.type === 'ordner' && i.parent === parent && i.title === name);
  if (existing) return existing;
  const f = { id: nextId++, type: 'ordner', title: name, parent, added: Date.now() };
  items.push(f);
  save();
  return f;
}

function add({ url, title, parent = 0 }) {
  if (!okUrl(url)) return null;
  if (items.length >= MAX) return null;
  const same = items.find((i) => i.type === 'link' && i.url === url && i.parent === parent);
  if (same) return same;
  const b = { id: nextId++, type: 'link', title: clean(title, 300) || url, url: String(url), parent, added: Date.now() };
  items.push(b);
  save();
  return b;
}

function removeDeep(id) {
  const kids = items.filter((i) => i.parent === id).map((i) => i.id);
  items = items.filter((i) => i.id !== id);
  for (const k of kids) removeDeep(k);
}

function remove(id) {
  removeDeep(Number(id));
  save();
}

function rename(id, title) {
  const i = items.find((x) => x.id === Number(id));
  if (i) { i.title = clean(title, 300) || i.title; save(); }
}

function findByUrl(url) {
  return items.find((i) => i.type === 'link' && i.url === url) || null;
}

function toggle(url, title) {
  const hit = findByUrl(url);
  if (hit) { remove(hit.id); return false; }
  add({ url, title, parent: 0 });
  return true;
}

function list() {
  return items.slice();
}

function search(q) {
  const t = String(q || '').toLowerCase().trim();
  if (!t) return [];
  return items.filter((i) => i.type === 'link' && (i.title.toLowerCase().includes(t) || i.url.toLowerCase().includes(t))).slice(0, 200);
}

// ── Import aus Chromium-Browsern ──────────────────────────────
function browserDirs() {
  const home = os.homedir();
  const local = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
  const roaming = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
  const mac = path.join(home, 'Library', 'Application Support');
  const linux = path.join(home, '.config');
  const P = process.platform;
  const pick = (win, macp, lin) => (P === 'win32' ? win : P === 'darwin' ? macp : lin);
  return [
    { id: 'opera', name: 'Opera', dir: pick(path.join(roaming, 'Opera Software', 'Opera Stable'), path.join(mac, 'com.operasoftware.Opera'), path.join(linux, 'opera')) },
    { id: 'opera-gx', name: 'Opera GX', dir: pick(path.join(roaming, 'Opera Software', 'Opera GX Stable'), path.join(mac, 'com.operasoftware.OperaGX'), null) },
    { id: 'edge', name: 'Microsoft Edge', dir: pick(path.join(local, 'Microsoft', 'Edge', 'User Data', 'Default'), path.join(mac, 'Microsoft Edge', 'Default'), path.join(linux, 'microsoft-edge', 'Default')) },
    { id: 'chrome', name: 'Google Chrome', dir: pick(path.join(local, 'Google', 'Chrome', 'User Data', 'Default'), path.join(mac, 'Google', 'Chrome', 'Default'), path.join(linux, 'google-chrome', 'Default')) },
    { id: 'brave', name: 'Brave', dir: pick(path.join(local, 'BraveSoftware', 'Brave-Browser', 'User Data', 'Default'), path.join(mac, 'BraveSoftware', 'Brave-Browser', 'Default'), path.join(linux, 'BraveSoftware', 'Brave-Browser', 'Default')) },
    { id: 'vivaldi', name: 'Vivaldi', dir: pick(path.join(local, 'Vivaldi', 'User Data', 'Default'), path.join(mac, 'Vivaldi', 'Default'), path.join(linux, 'vivaldi', 'Default')) }
  ].filter((b) => b.dir);
}

// Opera legt das Profil manchmal direkt ab, manchmal in „Default“.
function profileFile(dir, name) {
  for (const p of [path.join(dir, name), path.join(dir, 'Default', name)]) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function sources() {
  return browserDirs().map((b) => ({
    id: b.id,
    name: b.name,
    bookmarks: !!profileFile(b.dir, 'Bookmarks'),
    history: !!profileFile(b.dir, 'History')
  })).filter((b) => b.bookmarks || b.history);
}

function importBookmarks(id) {
  const b = browserDirs().find((x) => x.id === id);
  const file = b && profileFile(b.dir, 'Bookmarks');
  if (!file) throw new Error('Keine Lesezeichen gefunden.');
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const top = folder(`Aus ${b.name}`, 0);
  let count = 0;
  const walk = (node, parent) => {
    if (!node || count >= MAX) return;
    if (node.type === 'url') {
      if (add({ url: node.url, title: node.name, parent })) count += 1;
    } else if (Array.isArray(node.children)) {
      const f = node.name && parent !== top.id ? folder(node.name, parent).id : parent;
      for (const c of node.children) walk(c, f);
    }
  };
  const NAMES = { bookmark_bar: 'Lesezeichenleiste', other: 'Weitere Lesezeichen', synced: 'Mobile Lesezeichen' };
  for (const [key, root] of Object.entries((data && data.roots) || {})) {
    if (!root || !Array.isArray(root.children) || !root.children.length) continue;
    const f = folder(NAMES[key] || root.name || key, top.id);
    for (const c of root.children) walk(c, f.id);
  }
  saveNow();
  return { count, folder: top.title };
}

// Verlauf aus der SQLite-Datenbank des Browsers (Kopie, damit es auch bei offenem Browser klappt).
function readHistory(id, limit = 5000) {
  const b = browserDirs().find((x) => x.id === id);
  const file = b && profileFile(b.dir, 'History');
  if (!file) throw new Error('Kein Verlauf gefunden.');
  let DatabaseSync;
  try { ({ DatabaseSync } = require('node:sqlite')); } catch { throw new Error('Verlauf-Import geht mit dieser Katti-Version noch nicht.'); }
  const tmp = path.join(os.tmpdir(), `katti-import-${Date.now()}.db`);
  fs.copyFileSync(file, tmp);
  try {
    const db = new DatabaseSync(tmp, { readOnly: true });
    const rows = db.prepare('SELECT url, title, CAST(last_visit_time / 1000 AS INTEGER) AS t FROM urls WHERE hidden = 0 ORDER BY last_visit_time DESC LIMIT ?').all(limit);
    db.close();
    // Chromium zählt Mikrosekunden seit 1601 (zu groß für JavaScript, darum schon in SQL durch 1000).
    return rows.map((r) => ({ url: String(r.url || ''), title: String(r.title || ''), t: Number(r.t) - 11644473600000 }))
      .filter((r) => /^https?:/i.test(r.url) && r.t > 0);
  } finally {
    try { fs.unlinkSync(tmp); } catch { /* egal */ }
  }
}

module.exports = { load, saveNow, add, folder, remove, rename, toggle, findByUrl, list, search, sources, importBookmarks, readHistory };
