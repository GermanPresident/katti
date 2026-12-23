'use strict';
// Werbeblocker: nutzt die Ghostery-Adblocker-Bibliothek (EasyList & Co.).
// Klappt das nicht (z. B. offline beim ersten Start), springt eine kleine eingebaute Liste ein.
const fs = require('fs');
const path = require('path');
const { app, net } = require('electron');

const CACHE_MAX_AGE = 7 * 24 * 60 * 60 * 1000; // Filterlisten wöchentlich neu laden

// Notfall-Liste, falls die große Bibliothek nicht startet.
const BASIC_BLOCKLIST = [
  'doubleclick.net', 'googlesyndication.com', 'googleadservices.com', 'google-analytics.com',
  'googletagmanager.com', 'googletagservices.com', 'adservice.google.com', 'adnxs.com',
  'criteo.com', 'criteo.net', 'taboola.com', 'outbrain.com', 'amazon-adsystem.com',
  'scorecardresearch.com', 'hotjar.com', 'adform.net', 'smartadserver.com', 'rubiconproject.com',
  'pubmatic.com', 'openx.net', 'casalemedia.com', 'moatads.com', 'adsrvr.org', 'quantserve.com',
  'yieldlab.net', 'teads.tv', 'ioam.de', 'xiti.com', 'chartbeat.com', 'mgid.com', 'media.net',
  'bidswitch.net', '3lift.com', 'sharethrough.com', 'indexww.com', 'adition.com', 'adscale.de',
  'emetriq.de', 'theadex.com', 'yieldlove.com', 'adsafeprotected.com', 'serving-sys.com',
  'everesttech.net', 'demdex.net', 'omtrdc.net', 'zemanta.com', 'popads.net', 'propellerads.com'
];

const state = {
  enabled: false,
  ready: false,
  mode: 'aus', // 'ghostery' | 'einfach' | 'aus'
  total: 0,
  error: null
};

let onBlocked = () => {};
let withCookieLists = true;
// Eigene Zwischenspeicher-Datei je Listen-Auswahl (sonst würde die alte Auswahl weiterbenutzt).
const cacheFile = () => path.join(app.getPath('userData'), withCookieLists ? 'werbeblocker-voll.bin' : 'werbeblocker-cache.bin');
let blocker = null;
let mainSes = null;
const attached = new Set();

// An oder aus, auch nur für einzelne Seiten – beides ohne Neustart.
let pausedFor = () => false;
function setPausedFor(fn) { pausedFor = typeof fn === 'function' ? fn : () => false; }
function off(webContentsId) {
  if (!state.enabled) return true;
  try { return !!pausedFor(webContentsId); } catch { return false; }
}

// Diese Anfragen blockiert Katti nie: die eigentlichen Videodaten von YouTube und die
// Player-Schnittstelle. Werden sie gesperrt, bleibt der Player schwarz und lädt endlos
// (Werbung erkennt und überspringt Katti stattdessen im Player selbst).
function neverBlock(url) {
  let u;
  try { u = new URL(url); } catch { return false; }
  const h = u.hostname.toLowerCase();
  if (h === 'googlevideo.com' || h.endsWith('.googlevideo.com')) return true;
  if ((h === 'www.youtube.com' || h === 'm.youtube.com' || h === 'music.youtube.com') &&
      /^\/youtubei\/v1\/(player|next|browse|reel)/.test(u.pathname)) return true;
  return false;
}

// Vorab-Prüfung aus main.js (Gefahrenseiten, Nur-HTTPS). Läuft immer – auch ohne Werbeblocker.
let preHook = () => null;
function setPreHook(fn) { preHook = typeof fn === 'function' ? fn : () => null; }
function pre(details) {
  try { return preHook(details); } catch { return null; }
}

// Ghostery-Anfrageprüfung mit Ausnahmen für die Videodaten.
function guardedBeforeRequest(details, callback) {
  const p = pre(details);
  if (p) return callback(p);
  if (off(details.webContentsId) || neverBlock(details.url)) return callback({});
  return blocker.onBeforeRequest(details, callback);
}

// Ohne Werbeblocker: nur die Vorab-Prüfung.
function preOnly(details, callback) {
  callback(pre(details) || {});
}

function hostBlocked(hostname) {
  const h = hostname.toLowerCase();
  return BASIC_BLOCKLIST.some((d) => h === d || h.endsWith('.' + d));
}

function enableBasic(ses) {
  attached.add(ses);
  ses.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (details, callback) => {
    const p = pre(details);
    if (p) return callback(p);
    if (details.resourceType === 'mainFrame' || off(details.webContentsId)) return callback({});
    let blocked = false;
    try { blocked = hostBlocked(new URL(details.url).hostname); } catch { /* ungültige Adresse */ }
    if (blocked) count(details.webContentsId);
    callback(blocked ? { cancel: true } : {});
  });
  state.mode = 'einfach';
}

function count(webContentsId) {
  state.total += 1;
  try { onBlocked(webContentsId); } catch { /* egal */ }
}

async function loadGhostery(ses) {
  let mod;
  try {
    mod = require('@ghostery/adblocker-electron');
  } catch {
    mod = await import('@ghostery/adblocker-electron');
  }
  const ElectronBlocker = mod.ElectronBlocker || (mod.default && mod.default.ElectronBlocker);
  if (!ElectronBlocker) throw new Error('ElectronBlocker nicht gefunden');

  const cachePath = cacheFile();
  try {
    const st = fs.statSync(cachePath);
    if (Date.now() - st.mtimeMs > CACHE_MAX_AGE) fs.unlinkSync(cachePath);
  } catch { /* noch kein Cache */ }

  const fetchFn = (url, opts) => net.fetch(url, opts);
  const caching = { path: cachePath, read: fs.promises.readFile, write: fs.promises.writeFile };
  if (withCookieLists && typeof ElectronBlocker.fromLists === 'function') {
    // Werbung + Tracking wie bisher, dazu die Listen gegen Cookie-Banner (EasyList Cookie, uBlock).
    const P = 'https://raw.githubusercontent.com/ghostery/adblocker/master/packages/adblocker/assets';
    const lists = [
      'easylist/easylist.txt', 'peter-lowe/serverlist.txt', 'ublock-origin/badware.txt',
      'ublock-origin/filters-2020.txt', 'ublock-origin/filters-2021.txt', 'ublock-origin/filters-2022.txt',
      'ublock-origin/filters-2023.txt', 'ublock-origin/filters-2024.txt', 'ublock-origin/filters.txt',
      'ublock-origin/quick-fixes.txt', 'ublock-origin/resource-abuse.txt', 'ublock-origin/unbreak.txt',
      'easylist/easyprivacy.txt', 'ublock-origin/privacy.txt',
      'easylist/easylist-cookie.txt', 'ublock-origin/annoyances-cookies.txt'
    ].map((l) => `${P}/${l}`);
    blocker = await ElectronBlocker.fromLists(fetchFn, lists, { enableCompression: true, loadCosmeticFilters: true, loadNetworkFilters: true }, caching);
  } else {
    blocker = await ElectronBlocker.fromPrebuiltAdsAndTracking(fetchFn, caching);
  }
  // Ausgeschaltet oder auf dieser Seite pausiert: auch nichts ausblenden.
  const inject = blocker.onInjectCosmeticFilters;
  blocker.onInjectCosmeticFilters = async (event, ...rest) => (off(event.sender && event.sender.id) ? undefined : inject(event, ...rest));
  const headers = blocker.onHeadersReceived;
  blocker.onHeadersReceived = (details, callback) => (off(details.webContentsId) ? callback({}) : headers(details, callback));
  blocker.enableBlockingInSession(ses);
  if (typeof blocker.onBeforeRequest === 'function') {
    ses.webRequest.onBeforeRequest({ urls: ['<all_urls>'] }, guardedBeforeRequest);
  }
  attached.add(ses);
  const handler = (request) => count(request && typeof request.tabId === 'number' ? request.tabId : undefined);
  blocker.on('request-blocked', handler);
  blocker.on('request-redirected', handler);
  state.mode = 'ghostery';
}

async function init(ses, enabled, blockedCallback, options = {}) {
  onBlocked = blockedCallback || onBlocked;
  withCookieLists = options.cookieBanner !== false;
  mainSes = ses;
  state.enabled = !!enabled;
  if (!state.enabled) {
    state.mode = 'aus';
    state.ready = true;
    ses.webRequest.onBeforeRequest({ urls: ['<all_urls>'] }, preOnly);
    return state;
  }
  return loadAll(ses);
}

async function loadAll(ses) {
  try {
    try {
      await loadGhostery(ses);
    } catch (first) {
      // Vielleicht ist nur der Zwischenspeicher kaputt: löschen und noch einmal versuchen.
      try { fs.unlinkSync(cacheFile()); } catch { /* egal */ }
      if (String(first && first.message).includes('nicht gefunden')) throw first;
      await loadGhostery(ses);
    }
  } catch (err) {
    console.error('[Katti] Ghostery-Werbeblocker nicht verfügbar, nutze einfache Liste:', err);
    state.error = String(err && err.message ? err.message : err);
    try { enableBasic(ses); } catch (e2) { state.mode = 'aus'; state.error += ' / ' + e2; }
  }
  state.ready = true;
  for (const extra of pendingSessions) attach(extra);
  pendingSessions.clear();
  return state;
}

// Ein- und ausschalten, während Katti läuft.
let loading = null;
async function setEnabled(on) {
  state.enabled = !!on;
  if (!on || blocker || state.mode === 'einfach' || !mainSes) return state;
  if (!loading) {
    state.ready = false;
    const others = [...attached].filter((s) => s !== mainSes);
    for (const s of others) { attached.delete(s); pendingSessions.add(s); }
    loading = loadAll(mainSes).finally(() => { loading = null; });
  }
  return loading;
}

// Weitere Sitzungen (private Tabs, Tor-Tabs) mitschützen.
function attach(ses) {
  if (!ses || attached.has(ses)) return;
  if (!state.enabled) {
    if (state.ready) { ses.webRequest.onBeforeRequest({ urls: ['<all_urls>'] }, preOnly); attached.add(ses); } else pendingSessions.add(ses);
    return;
  }
  try {
    if (state.mode === 'ghostery' && blocker) {
      if (typeof blocker.onBeforeRequest === 'function') {
        ses.webRequest.onBeforeRequest({ urls: ['<all_urls>'] }, guardedBeforeRequest);
        if (typeof blocker.onHeadersReceived === 'function') ses.webRequest.onHeadersReceived({ urls: ['<all_urls>'] }, blocker.onHeadersReceived);
      } else {
        enableBasic(ses);
      }
      attached.add(ses);
    }
    else if (state.mode === 'einfach') enableBasic(ses);
    else pendingSessions.add(ses);
  } catch (err) {
    console.error('[Katti] Werbeblocker für weitere Sitzung:', err);
  }
}
const pendingSessions = new Set();

function status() {
  return { enabled: state.enabled, ready: state.ready, mode: state.mode, total: state.total };
}

module.exports = { init, setEnabled, setPausedFor, status, hostBlocked, count, attach, neverBlock, setPreHook };
