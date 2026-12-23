'use strict';
// Downloads: Liste, Pause/Abbrechen und der Download-Stopp.
// Ist der Stopp an, hält Katti jede Datei an, die eine Seite laden will, bis du „Laden“ klickst.
const fs = require('fs');
const path = require('path');
const { app, shell } = require('electron');
const config = require('./config');

const MAX = 200;
const RISKY = /\.(exe|msi|msix|bat|cmd|com|scr|ps1|vbs|js|jse|wsf|hta|jar|lnk|reg|iso|img|dll|apk|dmg|pkg|command|sh)$/i;

let file = null;
let waitDir = null;             // hier warten angehaltene Dateien, unter harmlosem Namen
let saveTimer = null;
let entries = [];            // neueste zuerst
const items = new Map();     // id → laufender Download (DownloadItem)
const allowed = new Map();   // Adresse → bis wann ohne Nachfrage erlaubt (selbst ausgelöst)
let nextId = 1;
let hooks = { change: () => {}, chip: () => {}, held: () => {}, done: () => {} };

function init(h) {
  hooks = { ...hooks, ...h };
  file = path.join(app.getPath('userData'), 'katti-downloads.json');
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    entries = (Array.isArray(raw) ? raw : []).filter((e) => e && e.file).slice(0, MAX)
      .map((e) => (['progressing', 'paused', 'held'].includes(e.state) ? { ...e, state: 'interrupted' } : e));
    nextId = Math.max(1, ...entries.map((e) => (e.id || 0) + 1));
  } catch { /* erster Start */ }
  waitDir = path.join(app.getPath('userData'), 'wartende-downloads');
  try { fs.rmSync(waitDir, { recursive: true, force: true }); } catch { /* egal */ }
}

// Angehaltene Datei freigeben: erst jetzt kommt sie mit echtem Namen in den Downloads-Ordner.
async function release(e) {
  e.file = uniquePath(app.getPath('downloads'), e.name, e);
  e.name = path.basename(e.file);
  try {
    await fs.promises.rename(e.wait, e.file);
  } catch {
    await fs.promises.copyFile(e.wait, e.file); // anderes Laufwerk
    await fs.promises.unlink(e.wait).catch(() => {});
  }
  e.wait = '';
}

function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 600);
}

function saveNow() {
  clearTimeout(saveTimer);
  if (!file) return;
  try {
    // Downloads aus privaten und Tor-Tabs stehen nur bis zum Beenden in der Liste.
    fs.writeFileSync(file + '.tmp', JSON.stringify(entries.filter((e) => !e.secret).slice(0, MAX)), 'utf8');
    fs.renameSync(file + '.tmp', file);
  } catch (err) { console.error('[Katti] Downloads konnten nicht gespeichert werden:', err); }
}

function uniquePath(dir, name, self) {
  const clean = String(name || 'download').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 180) || 'download';
  const ext = path.extname(clean);
  const base = clean.slice(0, clean.length - ext.length);
  const taken = (p) => fs.existsSync(p) || entries.some((e) => e !== self && e.file === p && ['progressing', 'paused', 'held'].includes(e.state));
  let candidate = path.join(dir, clean);
  for (let i = 1; taken(candidate) && i < 1000; i++) candidate = path.join(dir, `${base} (${i})${ext}`);
  return candidate;
}

const stopOn = () => config.get().downloadStop === true;
const get = (id) => entries.find((e) => e.id === Number(id));
const held = () => entries.filter((e) => e.state === 'held');

// Selbst ausgelöst (Rechtsklick → Speichern): kommt am Stopp vorbei.
function allow(url) { allowed.set(String(url), Date.now() + 15000); }

function changed(e) {
  hooks.change(e);
  save();
}

function handle(item, { secret = false, from = '' } = {}) {
  const url = item.getURL();
  const target = uniquePath(app.getPath('downloads'), item.getFilename());
  const free = (allowed.get(url) || 0) > Date.now();
  allowed.delete(url);
  const hold = stopOn() && !free;
  let wait = '';
  if (hold) {
    fs.mkdirSync(waitDir, { recursive: true });
    wait = path.join(waitDir, `${Date.now()}-${nextId}.teil`);
  }
  item.setSavePath(wait || target);
  const e = {
    id: nextId++, name: path.basename(target), file: target, url: /^https?:/i.test(url) ? url.slice(0, 2000) : '', from, secret, wait,
    state: hold ? 'held' : 'progressing', received: 0, total: item.getTotalBytes(), t: Date.now(), risky: RISKY.test(target)
  };
  entries.unshift(e);
  if (entries.length > MAX) entries.length = MAX;
  items.set(e.id, item);
  if (hold) item.pause();

  let last = 0;
  item.on('updated', (_e, st) => {
    e.received = item.getReceivedBytes();
    e.total = item.getTotalBytes();
    if (e.state !== 'held') e.state = st === 'interrupted' ? 'interrupted' : item.isPaused() ? 'paused' : 'progressing';
    const now = Date.now();
    if (now - last < 250) return;
    last = now;
    if (e.state !== 'held') hooks.chip(e);
    changed(e);
  });
  item.once('done', async (_e, st) => {
    items.delete(e.id);
    e.received = item.getReceivedBytes();
    // Kleine Dateien sind oft schon da, bevor die Pause greift: sie warten fertig auf deine Antwort.
    if (e.state === 'held' && st === 'completed') { e.ready = true; changed(e); return; }
    await finish(e, st);
  });
  if (hold) hooks.held(e); else hooks.chip(e);
  changed(e);
  return e;
}

async function finish(e, st) {
  if (e.wait && st === 'completed' && !e.rejected) {
    try { await release(e); } catch (err) { st = 'interrupted'; console.error('[Katti] Download ablegen:', err); }
  }
  if (e.wait) { fs.unlink(e.wait, () => {}); e.wait = ''; }
  e.state = e.rejected ? 'stopped' : e.state === 'held' ? 'stopped' : st;
  if (e.state !== 'stopped') hooks.chip(e);
  changed(e);
  if (e.state === 'completed') hooks.done(e);
}

// action: laden | verwerfen | pause | weiter | abbrechen | zeigen | oeffnen | nochmal | entfernen
function act(id, action, reload) {
  const e = get(id);
  if (!e) return false;
  const item = items.get(e.id);
  switch (action) {
    case 'laden':
      if (e.state !== 'held') return false;
      if (e.ready) { e.state = 'progressing'; finish(e, 'completed'); }
      else if (item && (item.isPaused() || item.canResume())) { e.state = 'progressing'; item.resume(); hooks.chip(e); }
      else if (e.url && reload) { allow(e.url); entries = entries.filter((x) => x !== e); reload(e.url); }
      break;
    case 'verwerfen':
      e.rejected = true;
      if (item) item.cancel(); else finish(e, 'cancelled');
      break;
    case 'pause': if (item) { item.pause(); e.state = 'paused'; hooks.chip(e); } break;
    case 'weiter': if (item) { item.resume(); e.state = 'progressing'; hooks.chip(e); } break;
    case 'abbrechen': if (item) item.cancel(); break;
    case 'zeigen': if (fs.existsSync(e.file)) shell.showItemInFolder(e.file); else return false; break;
    case 'oeffnen': if (e.state === 'completed' && fs.existsSync(e.file)) shell.openPath(e.file); else return false; break;
    case 'nochmal': if (e.url && reload) { allow(e.url); reload(e.url); } break;
    case 'entfernen': if (item) item.cancel(); else if (e.wait) fs.unlink(e.wait, () => {}); entries = entries.filter((x) => x !== e); break;
    default: return false;
  }
  changed(e);
  return true;
}

function clear() {
  entries = entries.filter((e) => items.has(e.id) || e.state === 'held');
  changed(null);
}

function list() {
  return entries.map(({ wait, ready, rejected, ...e }) => ({ ...e, exists: e.state === 'completed' ? fs.existsSync(e.file) : false }));
}

function status() {
  return { stop: stopOn(), held: held().length, running: entries.filter((e) => e.state === 'progressing').length };
}

module.exports = { init, handle, allow, act, clear, list, get, held, status, saveNow, uniquePath };
