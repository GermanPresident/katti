'use strict';
// Verlauf: besuchte Seiten (nur normale Tabs – private und Tor-Tabs werden nie gespeichert).
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const MAX_ENTRIES = 30000;
const MAX_AGE = 120 * 24 * 60 * 60 * 1000; // 120 Tage
const MERGE_WINDOW = 30 * 60 * 1000; // dieselbe Seite innerhalb 30 Min. = ein Eintrag

let entries = []; // { id, url, title, t }  – älteste zuerst
let nextId = 1;
let file = null;
let saveTimer = null;
let hostCounts = new Map();

function hostKey(url) {
  try {
    const u = new URL(url);
    return u.hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function rebuildCounts() {
  hostCounts = new Map();
  for (const e of entries) {
    const h = hostKey(e.url);
    if (h) hostCounts.set(h, (hostCounts.get(h) || 0) + 1);
  }
}

function load() {
  file = path.join(app.getPath('userData'), 'katti-verlauf.json');
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (Array.isArray(raw.entries)) entries = raw.entries.filter((e) => e && typeof e.url === 'string' && Number.isFinite(e.t));
  } catch {
    entries = [];
  }
  prune();
  nextId = entries.reduce((m, e) => Math.max(m, e.id || 0), 0) + 1;
  rebuildCounts();
}

function prune() {
  const cutoff = Date.now() - MAX_AGE;
  if (entries.length && entries[0].t < cutoff) entries = entries.filter((e) => e.t >= cutoff);
  if (entries.length > MAX_ENTRIES) entries = entries.slice(entries.length - MAX_ENTRIES);
}

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 2000);
}

function saveNow() {
  clearTimeout(saveTimer);
  saveTimer = null;
  if (!file) return;
  try {
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, entries }), 'utf8');
    fs.renameSync(tmp, file);
  } catch (err) {
    console.error('[Katti] Verlauf konnte nicht gespeichert werden:', err);
  }
}

function recordable(url) {
  return /^https?:\/\//i.test(url || '');
}

// Neuer Besuch. Gibt die Eintrags-ID zurück (für spätere Titel-Updates).
function add(url, title) {
  if (!recordable(url)) return null;
  const now = Date.now();
  // Gleiche Adresse kurz hintereinander (z. B. Neuladen) nicht doppelt speichern.
  for (let i = entries.length - 1; i >= 0 && i >= entries.length - 40; i--) {
    const e = entries[i];
    if (now - e.t > MERGE_WINDOW) break;
    if (e.url === url) {
      e.t = now;
      if (title) e.title = String(title).slice(0, 300);
      entries.splice(i, 1);
      entries.push(e);
      scheduleSave();
      return e.id;
    }
  }
  const entry = { id: nextId++, url: String(url).slice(0, 2000), title: String(title || '').slice(0, 300), t: now };
  entries.push(entry);
  const h = hostKey(url);
  if (h) hostCounts.set(h, (hostCounts.get(h) || 0) + 1);
  prune();
  scheduleSave();
  return entry.id;
}

function setTitle(id, title) {
  if (!id || !title) return;
  for (let i = entries.length - 1; i >= 0 && i >= entries.length - 200; i--) {
    if (entries[i].id === id) {
      entries[i].title = String(title).slice(0, 300);
      scheduleSave();
      return;
    }
  }
}

// Suche / Seitenweise laden (neueste zuerst).
function query({ q = '', before = Infinity, limit = 200 } = {}) {
  const needle = String(q || '').trim().toLowerCase();
  const out = [];
  for (let i = entries.length - 1; i >= 0 && out.length < limit; i--) {
    const e = entries[i];
    if (e.t >= before) continue;
    if (needle && !(e.url.toLowerCase().includes(needle) || (e.title || '').toLowerCase().includes(needle))) continue;
    out.push(e);
  }
  return { entries: out, more: out.length === limit };
}

function remove(ids) {
  const set = new Set((ids || []).map(Number));
  const before = entries.length;
  entries = entries.filter((e) => !set.has(e.id));
  if (entries.length !== before) { rebuildCounts(); scheduleSave(); }
  return before - entries.length;
}

// range: 'stunde' | 'heute' | 'alles'
function clear(range) {
  const now = Date.now();
  let from = 0;
  if (range === 'stunde') from = now - 60 * 60 * 1000;
  else if (range === 'heute') { const d = new Date(); d.setHours(0, 0, 0, 0); from = d.getTime(); }
  const before = entries.length;
  entries = range === 'alles' ? [] : entries.filter((e) => e.t < from);
  rebuildCounts();
  saveNow();
  return before - entries.length;
}

// Inline-Vervollständigung: „you“ → „youtube.com/“
function complete(text) {
  const raw = String(text || '').trim().toLowerCase();
  if (raw.length < 2 || /\s/.test(raw)) return null;
  const typed = raw.replace(/^https?:\/\//, '');
  const bare = typed.replace(/^www\./, '');
  if (!bare) return null;
  let best = null;
  let bestCount = 0;
  for (const [host, count] of hostCounts) {
    if (host.startsWith(bare) && count > bestCount) { best = host; bestCount = count; }
  }
  if (best) {
    const prefix = typed.startsWith('www.') ? 'www.' : '';
    const full = prefix + best + '/';
    return full.startsWith(typed) && full !== typed ? full : null;
  }
  // Tiefer: ganze Adressen, z. B. „github.com/germ“ → „github.com/GermanPresident/katti“
  if (bare.includes('/')) {
    for (let i = entries.length - 1; i >= 0 && i >= entries.length - 5000; i--) {
      const u = entries[i].url.replace(/^https?:\/\//i, '').replace(/^www\./i, '');
      if (u.toLowerCase().startsWith(bare) && u.length > bare.length) return typed.slice(0, typed.length - bare.length) + u;
    }
  }
  return null;
}

// Vorschläge beim Tippen: Seiten, deren Titel oder Adresse passt – oft und zuletzt besuchte zuerst.
function suggest(text, limit = 5) {
  const words = String(text || '').trim().toLowerCase().replace(/^https?:\/\//, '').split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const now = Date.now();
  const found = new Map();
  for (let i = entries.length - 1; i >= 0 && i >= entries.length - 8000; i--) {
    const e = entries[i];
    const url = e.url.toLowerCase().replace(/^https?:\/\/(www\.)?/, '');
    const hay = url + ' ' + (e.title || '').toLowerCase();
    if (!words.every((w) => hay.includes(w))) continue;
    const key = url.replace(/[#?].*$/, '').replace(/\/$/, '');
    const hit = found.get(key);
    const fresh = 1 / (1 + (now - e.t) / (3 * 24 * 3600 * 1000));
    if (hit) hit.score += 0.6 + fresh * 0.4;
    else found.set(key, { url: e.url, title: e.title, score: 1 + fresh + (url.startsWith(words[0]) ? 3 : 0) + (url.split('/')[0].includes(words[0]) ? 1 : 0) });
  }
  return [...found.values()].sort((a, b) => b.score - a.score).slice(0, limit);
}

function count() {
  return entries.length;
}

// Einträge aus einem anderen Browser übernehmen (mit ihrer echten Zeit).
function importEntries(list) {
  const seen = new Set(entries.map((e) => e.url + '|' + Math.round(e.t / 60000)));
  let n = 0;
  for (const r of list || []) {
    if (!r || !recordable(r.url) || !Number.isFinite(r.t)) continue;
    const key = r.url + '|' + Math.round(r.t / 60000);
    if (seen.has(key)) continue;
    seen.add(key);
    entries.push({ id: nextId++, url: r.url, title: String(r.title || r.url).slice(0, 300), t: r.t });
    n += 1;
  }
  entries.sort((a, b) => a.t - b.t);
  prune();
  rebuildCounts();
  scheduleSave();
  return n;
}

module.exports = { load, add, setTitle, query, remove, clear, complete, suggest, saveNow, count, recordable, importEntries };
