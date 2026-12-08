'use strict';
// „Katti räumt auf“: Katzen-Laune je nach Tab-Anzahl, Korb als Tab-Gedächtnis,
// Leckerlis (🐟) fürs Abarbeiten und eine tägliche Aufräum-Serie.
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const RANKS = [
  { min: 0, name: 'Kätzchen' },
  { min: 10, name: 'Mäusejäger' },
  { min: 40, name: 'Tab-Tiger' },
  { min: 120, name: 'Ordnungs-Löwe' },
  { min: 300, name: 'Legendäre Katzenkönigin' }
];

const MOODS = [
  { level: 0, name: 'zufrieden', text: 'Katti schnurrt. Alles schön aufgeräumt.' },
  { level: 1, name: 'wach', text: 'Katti behält deine Tabs im Blick.' },
  { level: 2, name: 'genervt', text: 'Katti peitscht mit dem Schwanz – zu viele Tabs!' },
  { level: 3, name: 'sauer', text: 'Katti schubst gleich Tabs vom Tisch!' }
];

let file = null;
let saveTimer = null;
let data = { korb: [], nextId: 1, stats: { treats: 0, cleared: 0, streak: 0, bestStreak: 0, lastDay: null } };

function load() {
  file = path.join(app.getPath('userData'), 'katti-korb.json');
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (raw && Array.isArray(raw.korb)) data.korb = raw.korb.filter((k) => k && typeof k.url === 'string');
    if (raw && raw.stats) data.stats = { ...data.stats, ...raw.stats };
    data.nextId = Math.max(1, ...data.korb.map((k) => (k.id || 0) + 1), raw.nextId || 1);
  } catch {
    /* erster Start */
  }
}

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 800);
}

function saveNow() {
  clearTimeout(saveTimer);
  saveTimer = null;
  if (!file) return;
  try {
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmp, file);
  } catch (err) {
    console.error('[Katti] Korb konnte nicht gespeichert werden:', err);
  }
}

function dayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function mood(tabCount, budget) {
  const b = Math.max(3, budget || 10);
  let level = 0;
  if (tabCount > Math.ceil(b * 1.5)) level = 3;
  else if (tabCount > b) level = 2;
  else if (tabCount > Math.ceil(b * 0.5)) level = 1;
  return { ...MOODS[level], count: tabCount, budget: b };
}

function rankFor(treats) {
  let current = RANKS[0];
  let next = null;
  for (const r of RANKS) {
    if (treats >= r.min) current = r;
    else { next = r; break; }
  }
  return { rank: current.name, nextRank: next ? next.name : null, toNext: next ? next.min - treats : 0 };
}

function stats() {
  const s = data.stats;
  // Serie verfällt, wenn gestern und heute nichts aufgeräumt wurde.
  let streak = s.streak || 0;
  if (s.lastDay) {
    const last = new Date(s.lastDay + 'T12:00:00');
    const days = Math.round((Date.now() - last.getTime()) / 86400000);
    if (days > 1) streak = 0;
  }
  return { treats: s.treats || 0, cleared: s.cleared || 0, streak, bestStreak: s.bestStreak || 0, ...rankFor(s.treats || 0) };
}

// Leckerlis gutschreiben; zählt auch die tägliche Aufräum-Serie.
function reward(n, clearedTabs = 0) {
  const s = data.stats;
  s.treats = (s.treats || 0) + n;
  s.cleared = (s.cleared || 0) + clearedTabs;
  const today = dayKey();
  if (s.lastDay !== today) {
    const yesterday = dayKey(new Date(Date.now() - 86400000));
    s.streak = s.lastDay === yesterday ? (s.streak || 0) + 1 : 1;
    s.lastDay = today;
    s.bestStreak = Math.max(s.bestStreak || 0, s.streak);
  }
  scheduleSave();
  return stats();
}

function park({ url, title, favicon, reason }) {
  if (!/^(https?|file):\/\//i.test(url || '')) return null;
  const existing = data.korb.find((k) => k.url === url);
  if (existing) {
    existing.t = Date.now();
    scheduleSave();
    return existing.id;
  }
  const item = {
    id: data.nextId++,
    url: String(url).slice(0, 2000),
    title: String(title || url).slice(0, 300),
    favicon: favicon && /^https?:|^data:image\//.test(favicon) && favicon.length < 20000 ? favicon : null,
    t: Date.now(),
    reason: reason || 'hand'
  };
  data.korb.unshift(item);
  if (data.korb.length > 500) data.korb.length = 500;
  scheduleSave();
  return item.id;
}

function take(id) {
  const idx = data.korb.findIndex((k) => k.id === Number(id));
  if (idx < 0) return null;
  const [item] = data.korb.splice(idx, 1);
  scheduleSave();
  return item;
}

function list() {
  return data.korb.slice();
}

function clearKorb() {
  data.korb = [];
  scheduleSave();
}

module.exports = { load, saveNow, mood, stats, reward, park, take, list, clearKorb };
