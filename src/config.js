'use strict';
// Einstellungen von Katti: liegen als JSON-Datei im Benutzerordner der App.
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const DEFAULTS = {
  name: 'Fabian',
  searchEngine: 'google',
  adblock: true,
  youtubeAdblock: true,
  restoreSession: true,
  sidebarUrl: 'https://claude.ai/new',
  sidebarWidth: 420,
  sidebarOpen: false,
  quickLinks: [
    { title: 'Claude', url: 'https://claude.ai' },
    { title: 'YouTube', url: 'https://www.youtube.com' },
    { title: 'YouTube Studio', url: 'https://studio.youtube.com' },
    { title: 'Drachenwerkstatt', url: 'https://drachen-werkstatt.de' },
    { title: 'HeyGen', url: 'https://app.heygen.com' },
    { title: 'ElevenLabs', url: 'https://elevenlabs.io' },
    { title: 'Google Maps', url: 'https://www.google.com/maps' },
    { title: 'Wikipedia', url: 'https://de.wikipedia.org' }
  ],
  permissions: {},
  tabBudget: 10,
  autoKorbHours: 48,
  sleepHours: 6,
  translateTo: 'de',
  strictSites: [],
  vpn: { enabled: false, active: '', profiles: [], recent: [], torOk: false, torLaender: [] },
  httpsOnly: true,
  dangerProtection: true,
  cookieBanner: true,
  httpAllowSites: [],
  popupAllowSites: [],
  adblockOffSites: [],
  downloadStop: false,
  toene: { an: true, laut: 60 },
  ruhe: { an: false, start: true, vorschlaege: true, shorts: true, ende: true, autoplay: true, kommentare: false },
  dns: 'aus',
  dnsCustom: '',
  dnsStrict: true,
  proxy: { mode: 'direkt', type: 'socks5', host: '', port: '', user: '', pass: '' },
  closedTabs: [],
  session: { tabs: [], active: 0 },
  window: null
};

let data = null;
let file = null;
let saveTimer = null;

function clone(v) {
  return JSON.parse(JSON.stringify(v));
}

function load() {
  file = path.join(app.getPath('userData'), 'katti-einstellungen.json');
  data = clone(DEFAULTS);
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (raw && typeof raw === 'object') {
      for (const key of Object.keys(DEFAULTS)) {
        if (raw[key] !== undefined && raw[key] !== null) data[key] = raw[key];
      }
    }
  } catch {
    // Erste Nutzung oder kaputte Datei: Standardwerte verwenden.
  }
  if (!Array.isArray(data.quickLinks)) data.quickLinks = clone(DEFAULTS.quickLinks);
  if (!data.permissions || typeof data.permissions !== 'object') data.permissions = {};
  if (!data.session || !Array.isArray(data.session.tabs)) data.session = { tabs: [], active: 0 };
  return data;
}

function get() {
  return data;
}

function set(patch) {
  Object.assign(data, patch);
  scheduleSave();
}

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 400);
}

function saveNow() {
  clearTimeout(saveTimer);
  saveTimer = null;
  if (!file || !data) return;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmp, file);
  } catch (err) {
    console.error('[Katti] Einstellungen konnten nicht gespeichert werden:', err);
  }
}

module.exports = { DEFAULTS, load, get, set, saveNow };
