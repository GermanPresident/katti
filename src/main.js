'use strict';
// ─────────────────────────────────────────────────────────────
//  Katti – Hauptprozess
//  Fenster, Tabs, Seitenleiste, Tastenkürzel, Downloads, Menüs
// ─────────────────────────────────────────────────────────────
const {
  app, BrowserWindow, WebContentsView, Menu, ipcMain, protocol, session,
  shell, clipboard, screen, dialog,
  components // nur in castLabs-Electron (Widevine für Netflix & Co.) vorhanden
} = require('electron');
const path = require('path');
const fs = require('fs');
const config = require('./config');
const search = require('./search');
const adblock = require('./adblock');
const permissions = require('./permissions');
const updater = require('./updater');
const history = require('./history');
const tabcare = require('./tabcare');
const network = require('./network');
const extensions = require('./extensions');
const translate = require('./translate');
const popups = require('./popups');
const vpn = require('./vpn');
const laender = require('./laender');
const shield = require('./shield');
const bookmarks = require('./bookmarks');
const dl = require('./downloads');
const defaultBrowser = require('./defaultbrowser');

// Nur für den Selbsttest: eine YouTube-Attrappe auf dem eigenen Rechner statt der echten Seite.
if (process.argv.includes('--katti-selbsttest') && process.argv.includes('--yt-attrappe')) {
  app.commandLine.appendSwitch('host-resolver-rules', 'MAP www.youtube.com 127.0.0.1:8443');
  app.commandLine.appendSwitch('ignore-certificate-errors');
}
// Nur für den Selbsttest: eine Seite, die nur unverschlüsselt kann (läuft auf dem eigenen Rechner).
if (process.argv.includes('--katti-selbsttest') && process.argv.includes('--schutz')) {
  app.commandLine.appendSwitch('host-resolver-rules', 'MAP nur-http.katti-selbsttest.de 127.0.0.1:18085');
}

const isMac = process.platform === 'darwin';
const NEWTAB = 'katti://neuer-tab/';
const SETTINGS = 'katti://einstellungen/';
const PAGE_FILES = {
  'neuer-tab': 'newtab.html',
  einstellungen: 'settings.html',
  fehler: 'error.html',
  verlauf: 'history.html',
  korb: 'korb.html',
  erweiterungen: 'extensions.html',
  tor: 'tor.html',
  lesezeichen: 'bookmarks.html',
  downloads: 'downloads.html'
};
const HISTORY_PAGE = 'katti://verlauf/';
const BOOKMARKS_PAGE = 'katti://lesezeichen/';
const KORB_PAGE = 'katti://korb/';
const DOWNLOADS_PAGE = 'katti://downloads/';
const EXT_PAGE = 'katti://erweiterungen/';
const WEBSTORE = 'https://chromewebstore.google.com/';
const NAG_PAUSE = 10 * 60 * 1000;
const ROOTS = {
  ui: path.join(__dirname, 'ui'),
  assets: path.join(__dirname, 'assets'),
  pages: path.join(__dirname, 'pages'),
  uebersetzer: path.join(__dirname, 'gen', 'uebersetzer'),
  flaggen: path.join(__dirname, 'gen', 'flaggen')
};
const TABSTRIP_HEIGHT = 40;
const COLORS = { page: '#121216', strip: '#17171d', text: '#ece8e1' };
const ZOOM_STEPS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.ogg': 'audio/ogg'
};
const CSP = [
  "default-src 'self' katti:",
  "img-src 'self' katti: crx: https: http: data:",
  "style-src 'self' katti: 'unsafe-inline'",
  "script-src 'self' katti:",
  "connect-src 'self' katti:",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'none'"
].join('; ');
// Der unsichtbare Übersetzer braucht WebAssembly und Worker, sonst nichts.
const CSP_TRANSLATOR = [
  "default-src 'self' katti:",
  "script-src 'self' katti: 'wasm-unsafe-eval'",
  "worker-src 'self' katti:",
  "connect-src 'self' katti:",
  "object-src 'none'",
  "base-uri 'none'"
].join('; ');

process.on('unhandledRejection', (reason) => {
  const text = String((reason && reason.message) || reason);
  // Eingeschleuste Werbeblocker-Skripte dürfen auf einzelnen Seiten scheitern – kein Katti-Fehler.
  if (text.startsWith('Script failed to execute')) return;
  console.error('[Katti] Unbehandelter Fehler:', (reason && reason.stack) || reason);
});

// Ein Programmfehler soll Katti nicht mit einem Fenster einfrieren: aufschreiben und weiterlaufen.
process.on('uncaughtException', (err) => {
  const text = (err && err.stack) || String(err);
  console.error('[Katti] Programmfehler:', text);
  try {
    const f = path.join(app.getPath('userData'), 'katti-fehler.log');
    if (fs.existsSync(f) && fs.statSync(f).size > 512 * 1024) fs.renameSync(f, f + '.alt');
    fs.appendFileSync(f, `${new Date().toISOString()} ${app.getVersion()}\n${text}\n\n`);
  } catch { /* egal */ }
  if (process.argv.includes('--katti-selbsttest')) { console.log('SELBSTTEST ✗ Programmfehler: ' + text.split('\n')[0]); app.exit(3); }
});

protocol.registerSchemesAsPrivileged([
  { scheme: 'katti', privileges: { standard: true, secure: true, supportFetchAPI: true } }
]);

// Browser-Kennung: Normale Seiten sehen eine saubere Chrome-Kennung (sonst sperren manche Seiten aus).
// Bei der Google-Anmeldung meldet sich Katti dagegen ehrlich mit Namen – so verlangt es Google
// von Browsern, und genau das verhindert die Meldung „Browser möglicherweise nicht sicher“.
const HONEST_UA = app.userAgentFallback;
app.userAgentFallback = HONEST_UA
  .replace(/\s?Electron\/\S+/i, '')
  .replace(/\s?Katti\/\S+/i, '');
const CLEAN_UA = app.userAgentFallback;
const GOOGLE_LOGIN_RE = /^https:\/\/accounts\.google\.com\//i;

// ── Zustand ──────────────────────────────────────────────────
let win = null;
let uiHeight = 84;
const tabs = new Map();
let order = [];
let activeId = null;
let nextTabId = 1;
const closedTabs = [];
let sidebar = null;
let sidebarOpen = false;
let htmlFullscreen = false;
let userFullscreen = false;
let stateTimer = null;
let sessionTimer = null;
const pendingUrls = [];
let started = false;
const widevine = { state: components ? 'laedt' : 'fehlt', version: null, error: null };
let round = null; // Aufräumrunde: { queue: [tabIds], pos, done, korb, kept }
let banner = null; // Katti-Hinweis oben: { kind, text, actions: [{ id, label }] }
let lastNag = 0;
let peakTabs = 0;
let quitting = false; // Katti fährt herunter: keine neuen Tabs mehr anlegen
let startCookieBanner = true; // so wurde der Werbeblocker beim Start geladen

// ── Hilfsfunktionen ──────────────────────────────────────────
function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

function isKattiPageUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'katti:' && Object.prototype.hasOwnProperty.call(PAGE_FILES, u.hostname);
  } catch {
    return false;
  }
}

function errorTarget(url) {
  try { return new URL(url).searchParams.get('url') || ''; } catch { return ''; }
}

function alive(tab) {
  return tab && tab.wc && !tab.wc.isDestroyed();
}

function currentUrl(tab) {
  if (!tab) return '';
  if (tab.pendingUrl) return tab.pendingUrl;
  if (alive(tab)) return tab.wc.getURL() || tab.url || '';
  return tab.url || '';
}

function displayUrl(url) {
  if (!url || url.startsWith(NEWTAB)) return '';
  if (url.startsWith('katti://fehler')) return errorTarget(url) || '';
  if (url.startsWith('katti://tor')) {
    try { return new URL(url).searchParams.get('ziel') || ''; } catch { return ''; }
  }
  return url;
}

function isRestorable(url) {
  if (!url) return false;
  if (/^https?:\/\//i.test(url) || /^file:\/\//i.test(url)) return true;
  return isKattiPageUrl(url) && !url.startsWith('katti://fehler');
}

function sameUrl(a, b) {
  const norm = (u) => String(u || '').trim().toLowerCase()
    .replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '');
  return norm(a) === norm(b);
}

function active() {
  return tabs.get(activeId) || null;
}

function tabByWc(wc) {
  for (const t of tabs.values()) if (t.wc === wc) return t;
  return null;
}

function tabByWcId(id) {
  if (typeof id !== 'number') return null;
  for (const t of tabs.values()) if (alive(t) && t.wc.id === id) return t;
  return null;
}

function sendUI(channel, data) {
  if (win && !win.isDestroyed() && !win.webContents.isDestroyed()) win.webContents.send(channel, data);
}

function compact(items) {
  const out = [];
  for (const item of items) {
    if (!item) continue;
    if (item.type === 'separator' && (!out.length || out[out.length - 1].type === 'separator')) continue;
    out.push(item);
  }
  while (out.length && out[out.length - 1].type === 'separator') out.pop();
  return out;
}

const SEP = { type: 'separator' };

// ── Katti-eigene Seiten (katti://…) ──────────────────────────
async function kattiProtocolHandler(request) {
  let u;
  try { u = new URL(request.url); } catch { return new Response('Ungültig', { status: 400 }); }
  let root;
  let rel = decodeURIComponent(u.pathname || '/');
  if (u.hostname === 'ui' && rel.startsWith('/toene/')) {
    root = ROOTS.assets; // Kattis Töne: die Leiste darf nur von ihrer eigenen Adresse laden
  } else if (u.hostname === 'ui') {
    root = ROOTS.ui;
    if (rel === '/' || rel === '') rel = '/index.html';
  } else if (u.hostname === 'assets') {
    root = ROOTS.assets;
  } else if (u.hostname === 'flaggen') {
    root = ROOTS.flaggen;
  } else if (PAGE_FILES[u.hostname]) {
    root = ROOTS.pages;
    if (rel === '/' || rel === '') rel = '/' + PAGE_FILES[u.hostname];
  } else if (u.hostname === 'uebersetzer') {
    root = ROOTS.uebersetzer;
    if (rel === '/' || rel === '') rel = '/index.html';
  } else {
    return new Response('Nicht gefunden', { status: 404 });
  }
  const file = path.normalize(path.join(root, rel));
  if (!file.startsWith(root + path.sep)) return new Response('Verboten', { status: 403 });
  try {
    const body = await fs.promises.readFile(file);
    return new Response(body, {
      headers: {
        'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'content-security-policy': u.hostname === 'uebersetzer' ? CSP_TRANSLATOR : CSP,
        'cache-control': 'no-cache'
      }
    });
  } catch {
    return new Response('Nicht gefunden', { status: 404 });
  }
}

function registerProtocol(ses) {
  (ses ? ses.protocol : protocol).handle('katti', kattiProtocolHandler);
}

// ── Fenster ──────────────────────────────────────────────────
function validBounds(b) {
  if (!b || ![b.x, b.y, b.width, b.height].every(Number.isFinite)) return null;
  if (b.width < 400 || b.height < 300) return null;
  const visible = screen.getAllDisplays().some(({ workArea: a }) =>
    b.x + b.width - 80 > a.x && b.x + 80 < a.x + a.width && b.y + 40 > a.y && b.y < a.y + a.height - 40);
  return visible ? b : null;
}

function uiPreloadPath() {
  const bundled = path.join(__dirname, 'gen', 'preload-ui.bundle.js');
  return fs.existsSync(bundled) ? bundled : path.join(__dirname, 'preload-ui.js');
}

function createWindow() {
  const saved = config.get().window;
  const bounds = validBounds(saved);
  const options = {
    width: bounds ? bounds.width : 1280,
    height: bounds ? bounds.height : 820,
    minWidth: 520,
    minHeight: 360,
    show: false,
    title: 'Katti',
    backgroundColor: COLORS.page,
    titleBarStyle: 'hidden',
    autoHideMenuBar: true,
    webPreferences: {
      preload: uiPreloadPath(),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
      autoplayPolicy: 'no-user-gesture-required' // Kattis leise Töne
    }
  };
  if (bounds) { options.x = bounds.x; options.y = bounds.y; }
  const iconPath = path.join(ROOTS.assets, 'icon.png');
  if (!isMac && fs.existsSync(iconPath)) options.icon = iconPath;
  if (isMac) {
    options.trafficLightPosition = { x: 14, y: 13 };
  } else {
    options.titleBarOverlay = { color: COLORS.strip, symbolColor: COLORS.text, height: TABSTRIP_HEIGHT };
  }

  win = new BrowserWindow(options);
  if (saved && saved.maximized && bounds) win.maximize();

  let shown = false;
  const show = () => { if (!shown && win && !win.isDestroyed()) { shown = true; win.show(); } };
  win.once('ready-to-show', show);
  setTimeout(show, 3000);

  for (const ev of ['resize', 'maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen']) {
    win.on(ev, () => { closeVpnPanel(false); hideCard(); layout(); scheduleState(); });
  }
  win.on('close', () => { saveWindowState(); saveSessionNow(); quitting = true; });
  win.on('closed', () => { win = null; app.quit(); });

  const ui = win.webContents;
  ui.on('before-input-event', shortcutHandler(null));
  ui.on('context-menu', (_e, params) => showFieldMenu(ui, params, true));
  ui.setWindowOpenHandler(() => ({ action: 'deny' }));
  ui.on('will-navigate', (e) => e.preventDefault());
  ui.loadURL('katti://ui/').catch((err) => console.error('[Katti] Leiste konnte nicht laden:', err));
}

function saveWindowState() {
  if (!win || win.isDestroyed()) return;
  const b = win.getNormalBounds();
  config.set({ window: { x: b.x, y: b.y, width: b.width, height: b.height, maximized: win.isMaximized() } });
}

function layout() {
  if (!win || win.isDestroyed()) return;
  const [w, h] = win.getContentSize();
  const top = htmlFullscreen ? 0 : uiHeight;
  const wanted = config.get().sidebarWidth || 420;
  const sideW = sidebarOpen && !htmlFullscreen ? Math.max(280, Math.min(wanted, Math.floor(w * 0.6))) : 0;
  const tabW = Math.max(0, w - sideW - (sideW ? 1 : 0));
  const height = Math.max(0, h - top);
  for (const t of tabs.values()) t.view.setBounds({ x: 0, y: top, width: tabW, height });
  if (sidebar) {
    sidebar.setVisible(sideW > 0);
    if (sideW) sidebar.setBounds({ x: w - sideW, y: top, width: sideW, height });
  }
  if (vpnPanel && vpnPanelOpen) placeVpnPanel();
}

// ── Tabs ─────────────────────────────────────────────────────
function createTab(url = NEWTAB, opts = {}) {
  const { activate = true, afterId = null, lazy = false, title = '', kind = 'normal', lastActive = null, user = false, pinned = false } = opts;
  // Beim Herunterfahren darf nichts Neues entstehen (Chromium bricht sonst hart ab).
  if (quitting || !win || win.isDestroyed()) return null;
  const webPreferences = {
    preload: path.join(__dirname, 'preload-page.js'),
    contextIsolation: true,
    sandbox: true,
    nodeIntegration: false,
    spellcheck: true
  };
  if (kind === 'privat') webPreferences.session = network.privateSession();
  if (kind === 'tor') webPreferences.session = network.torSession();
  const view = new WebContentsView({ webPreferences });
  view.setBackgroundColor(COLORS.page);
  const tab = {
    id: nextTabId++,
    view,
    wc: view.webContents,
    url,
    title: title || (url.startsWith(NEWTAB) ? 'Neuer Tab' : hostOf(url)),
    favicon: null,
    loading: !lazy,
    audible: false,
    blocked: 0,
    pendingUrl: lazy ? url : null,
    kind,
    createdAt: Date.now(),
    lastActive: Number.isFinite(lastActive) ? lastActive : Date.now(),
    historyId: null,
    pinned: !!pinned && kind === 'normal'
  };
  tabs.set(tab.id, tab);
  if (afterId != null && order.includes(afterId)) {
    let idx = order.indexOf(afterId) + 1;
    // Mehrere Links aus demselben Tab landen hintereinander.
    while (idx < order.length && tabs.get(order[idx]) && tabs.get(order[idx]).openerId === afterId) idx++;
    order.splice(idx, 0, tab.id);
    tab.openerId = afterId;
  } else {
    order.push(tab.id);
  }
  sortPinned();
  view.setVisible(false);
  win.contentView.addChildView(view);
  if (vpnPanel && vpnPanelOpen) win.contentView.addChildView(vpnPanel); // Auswahl bleibt oben
  wireTab(tab);
  applyWebRtc(tab);
  if (kind === 'normal') extensions.addTab(tab.wc, win);
  let target = url;
  if (kind === 'tor' && network.torState().state !== 'bereit') {
    network.startTor();
    target = 'katti://tor/?ziel=' + encodeURIComponent(url.startsWith(NEWTAB) ? '' : url);
  }
  if (!lazy) tab.wc.loadURL(target).catch(() => { /* Fehler zeigt die Fehlerseite */ });
  if (activate) activateTab(tab.id);
  else { layout(); scheduleState(); }
  scheduleSessionSave();
  if (user) maybeNag();
  peakTabs = Math.max(peakTabs, order.length);
  return tab;
}

function wireTab(tab) {
  const wc = tab.wc;
  wc.on('page-title-updated', (_e, title) => {
    tab.title = title;
    if (tab.historyId) history.setTitle(tab.historyId, title);
    scheduleState();
    scheduleSessionSave();
  });
  wc.on('page-favicon-updated', (_e, favicons) => { tab.favicon = (favicons && favicons[0]) || null; scheduleState(); });
  wc.on('did-start-loading', () => { tab.loading = true; scheduleState(); });
  wc.on('did-stop-loading', () => { tab.loading = false; scheduleState(); });
  wc.on('did-start-navigation', (details, legacyUrl, legacyInPlace, legacyMainFrame) => {
    const isMain = details && typeof details.isMainFrame === 'boolean' ? details.isMainFrame : legacyMainFrame;
    const same = details && typeof details.isSameDocument === 'boolean' ? details.isSameDocument : legacyInPlace;
    if (isMain && !same) { tab.blocked = 0; tab.translate = null; tab.pageLang = ''; tab.popupsBlocked = 0; videoStats.delete(wc.id); scheduleState(); }
  });
  wc.on('did-navigate', (_e, url) => {
    tab.url = url;
    tab.favicon = null;
    if (tab.kind === 'normal') tab.historyId = history.add(url, '');
    scheduleState();
    scheduleSessionSave();
  });
  wc.on('did-navigate-in-page', (_e, url, isMainFrame) => {
    if (!isMainFrame) return;
    tab.url = url;
    if (tab.kind === 'normal') tab.historyId = history.add(url, wc.getTitle());
    scheduleState();
    scheduleSessionSave();
  });
  wc.on('did-fail-load', (_e, code, desc, url, isMainFrame) => {
    if (!isMainFrame || code === -3 || !url || url.startsWith('katti:')) return;
    tab.loadFailed = url;
    const q = new URLSearchParams({ url, code: String(code), desc: String(desc || '') });
    const hit = dangerHit.get(wc.id);
    if (code === -20 && hit && hostOfUrl(hit.url) === hostOfUrl(url)) {
      q.set('code', 'gefahr');
      q.set('art', hit.kind);
      dangerHit.delete(wc.id);
    }
    const up = upgraded.get(wc.id);
    if (up && hostOfUrl(up.https) === hostOfUrl(url) && (HTTPS_FAIL.has(code) || (code <= -200 && code > -300))) {
      q.set('code', 'kein-https');
      q.set('http', up.http);
      upgraded.delete(wc.id);
    }
    const v = vpn.status();
    if (v.enabled && v.phase !== 'verbunden') q.set('vpn', v.phase === 'fehler' ? 'fehler' : 'verbindet');
    wc.loadURL('katti://fehler/?' + q.toString()).catch(() => {});
  });
  wc.on('render-process-gone', (_e, details) => {
    if (details && details.reason === 'clean-exit') return;
    const target = displayUrl(tab.url) || '';
    tab.title = 'Tab abgestürzt';
    const q = new URLSearchParams({ url: target, code: 'crash', desc: String((details && details.reason) || '') });
    setTimeout(() => { if (alive(tab)) wc.loadURL('katti://fehler/?' + q.toString()).catch(() => {}); }, 50);
    scheduleState();
  });
  wc.on('did-finish-load', () => {
    if (tab.id === activeId && (wc.getURL() || '').startsWith(NEWTAB)) wc.focus();
  });
  wc.on('audio-state-changed', (e) => { tab.audible = !!(e && e.audible); scheduleState(); });
  wc.on('found-in-page', (_e, r) => {
    if (tab.id === activeId && r) sendUI('ui:find-result', { active: r.activeMatchOrdinal || 0, total: r.matches || 0 });
  });
  wc.on('enter-html-full-screen', () => {
    htmlFullscreen = true;
    if (win && !win.isFullScreen()) win.setFullScreen(true);
    layout();
  });
  wc.on('leave-html-full-screen', () => {
    htmlFullscreen = false;
    if (win && win.isFullScreen() && !userFullscreen) win.setFullScreen(false);
    layout();
  });
  wc.on('zoom-changed', (_e, direction) => zoom(tab, direction === 'in' ? 1 : -1));
  wc.on('will-navigate', (e, url) => {
    // Fremde Webseiten dürfen nicht auf Katti-Seiten umleiten.
    if (String(url).startsWith('katti:') && !(wc.getURL() || '').startsWith('katti:')) { e.preventDefault(); return; }
    // Strenger Schutz: Seite darf nicht heimlich auf eine fremde Seite umleiten.
    const here = currentUrl(tab);
    if (config.get().adblock && /^https?:/i.test(here || '') && /^https?:/i.test(url) &&
        siteSetting('strictSites', popups.siteOf(here)) && !popups.sameSite(url, here) && !clickedLink(tab, url)) {
      e.preventDefault();
      notePopup(tab, url, 'umleitung');
    }
  });
  wc.setWindowOpenHandler((details) => handleWindowOpen(tab, details));
  wc.on('context-menu', (_e, params) => showContextMenu(wc, params, tab));
  wc.on('before-input-event', shortcutHandler(wc));
}

// ── Schutz: Gefahrenseiten & Nur-HTTPS (läuft vor dem Werbeblocker) ──
const httpAllowed = new Set();   // Hosts, die in dieser Sitzung unverschlüsselt dürfen
const dangerAllowed = new Set(); // Hosts, die der Nutzer trotz Warnung öffnen wollte
const upgradeLog = new Map();
const upgraded = new Map();      // webContentsId → { http, https }
const dangerHit = new Map();     // webContentsId → { url, kind }
const HTTPS_FAIL = new Set([-100, -101, -102, -104, -107, -109, -113, -118, -324, -501]);

function requestGuard(d) {
  if (d.resourceType !== 'mainFrame' && d.resourceType !== 'subFrame') return null;
  let u;
  try { u = new URL(d.url); } catch { return null; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  const host = u.hostname.toLowerCase();
  const c = config.get();
  if (c.dangerProtection !== false && !dangerAllowed.has(host)) {
    const kind = shield.lookup(host);
    if (kind) {
      if (typeof d.webContentsId === 'number' && d.resourceType === 'mainFrame') dangerHit.set(d.webContentsId, { url: d.url, kind });
      return { cancel: true };
    }
  }
  const site = popups.siteOf(host);
  if (d.resourceType === 'mainFrame' && u.protocol === 'http:' && c.httpsOnly !== false && !shield.isLocal(host) &&
      !host.endsWith('.onion') && !httpAllowed.has(host) && !httpAllowed.has(site) &&
      !(c.httpAllowSites || []).some((s) => s === host || s === site)) {
    // Leitet die Seite selbst immer wieder auf http zurück, nicht endlos umschalten.
    const now = Date.now();
    const log = (upgradeLog.get(host) || []).filter((t) => now - t < 15000);
    log.push(now);
    upgradeLog.set(host, log);
    if (log.length > 3) { httpAllowed.add(host); return null; }
    u.protocol = 'https:';
    if (u.port === '80') u.port = '';
    if (typeof d.webContentsId === 'number') upgraded.set(d.webContentsId, { http: d.url, https: u.toString() });
    return { redirectURL: u.toString() };
  }
  return null;
}

const hostOfUrl = (s) => { try { return new URL(s).hostname.toLowerCase(); } catch { return ''; } };

// ── Diagnose für YouTube: Antworten der Videoserver pro Tab zählen ──
const videoStats = new Map();
function watchVideoRequests(ses) {
  const note = (id, patch) => {
    if (typeof id !== 'number') return;
    const s = videoStats.get(id) || { ok: 0, bad: 0, err: 0, last: '' };
    Object.assign(s, patch(s));
    videoStats.set(id, s);
  };
  ses.webRequest.onCompleted({ urls: ['*://*.googlevideo.com/*'] }, (d) => {
    note(d.webContentsId, (s) => (d.statusCode >= 400 ? { bad: s.bad + 1, last: String(d.statusCode) } : { ok: s.ok + 1 }));
  });
  ses.webRequest.onErrorOccurred({ urls: ['*://*.googlevideo.com/*'] }, (d) => {
    note(d.webContentsId, (s) => ({ err: s.err + 1, last: String(d.error || '').slice(0, 40) }));
  });
}

// ── WebRTC: mit VPN, Proxy oder Tor darf kein Video-Chat die echte Adresse verraten ──
function applyWebRtc(t) {
  if (!alive(t)) return;
  const hide = t.kind !== 'normal' || network.proxyActive() || vpn.status().enabled;
  try { t.wc.setWebRTCIPHandlingPolicy(hide ? 'disable_non_proxied_udp' : 'default'); } catch { /* ältere Versionen */ }
}

// ── Katti-VPN ────────────────────────────────────────────────
let lastVpnPhase = 'aus';
function onVpnChange() {
  const st = vpn.status();
  for (const t of tabs.values()) applyWebRtc(t);
  // Sobald der Tunnel steht, Tabs neu laden, die beim Verbinden ins Leere liefen.
  if (st.phase === 'verbunden' && lastVpnPhase !== 'verbunden') {
    if (started) ton('schnurren');
    for (const t of tabs.values()) {
      if (alive(t) && t.loadFailed && !t.pendingUrl && (t.wc.getURL() || '').startsWith('katti://fehler')) {
        const url = t.loadFailed;
        t.loadFailed = null;
        t.wc.loadURL(url).catch(() => {});
      }
    }
  }
  lastVpnPhase = st.phase;
  scheduleState();
  sendVpnPanel();
  broadcastConfig();
}

// Länder-Auswahl: eine kleine Karte unter dem VPN-Knopf, die über der Webseite schwebt.
const VPN_PANEL = { width: 356, height: 560, edge: 14 }; // edge: Platz für den Schatten
let vpnPanel = null;
let vpnPanelOpen = false;
let vpnPanelClosedAt = 0;
let vpnPanelOpenedAt = 0;
let vpnDialog = false;
let vpnPanelHint = '';
let vpnPanelRight = null; // rechte Kante des VPN-Knopfs

function vpnPanelData() {
  return { ...vpn.status(), ...vpn.choices() };
}

function sendVpnPanel(extra) {
  if (vpnPanel && vpnPanelOpen && !vpnPanel.webContents.isDestroyed()) vpnPanel.webContents.send('vpn:zustand', { ...vpnPanelData(), ...(extra || {}) });
}

function placeVpnPanel(right) {
  if (Number.isFinite(right)) vpnPanelRight = right;
  const [w, h] = win.getContentSize();
  const { width, height, edge } = VPN_PANEL;
  const anchor = vpnPanelRight === null ? w - 60 : Math.round(vpnPanelRight);
  const x = Math.max(4 - edge, Math.min(w - width - edge - 4, anchor - width - edge));
  vpnPanel.setBounds({ x, y: uiHeight - edge + 2, width: width + 2 * edge, height: Math.max(200, Math.min(height, h - uiHeight - 6)) + 2 * edge });
}

function openVpnPanel(right, hint) {
  if (!win || win.isDestroyed() || quitting) return;
  if (vpnPanelOpen && !hint) return closeVpnPanel(true);
  // Der Klick auf den Knopf hat die Karte gerade erst geschlossen: nicht gleich wieder öffnen.
  if (!hint && Date.now() - vpnPanelClosedAt < 250) return;
  if (!vpnPanel) {
    vpnPanel = new WebContentsView({
      webPreferences: { preload: path.join(__dirname, 'preload-vpn.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false }
    });
    vpnPanel.setBackgroundColor('#00000000');
    const wc = vpnPanel.webContents;
    wc.setWindowOpenHandler(() => ({ action: 'deny' }));
    wc.on('will-navigate', (e) => e.preventDefault());
    wc.on('context-menu', (_e, params) => showFieldMenu(wc, params, false));
    wc.on('blur', () => { if (!vpnDialog && Date.now() - vpnPanelOpenedAt > 200) closeVpnPanel(false); });
    wc.on('before-input-event', (e, input) => {
      if (input.type === 'keyDown' && (input.key === 'Escape' || shortcutAction(input) === 'vpn')) { e.preventDefault(); closeVpnPanel(true); }
    });
    wc.loadURL('katti://ui/vpn.html').catch(() => {});
  }
  vpnPanelOpen = true;
  vpnPanelOpenedAt = Date.now();
  win.contentView.addChildView(vpnPanel); // nach ganz oben
  vpnPanel.setVisible(true);
  placeVpnPanel(right);
  vpnPanel.webContents.focus();
  vpnPanelHint = hint || '';
  sendVpnPanel({ neu: true, hinweis: vpnPanelHint });
}

function closeVpnPanel(focusPage) {
  if (!vpnPanel || !vpnPanelOpen) return;
  vpnPanelOpen = false;
  vpnPanelClosedAt = Date.now();
  vpnPanel.setVisible(false);
  if (focusPage && alive(active())) active().wc.focus();
}

// Ein Klick auf den VPN-Knopf: an oder aus. Ohne gewähltes Land öffnet sich die Auswahl.
function toggleVpn(right) {
  const st = vpn.status();
  if (!st.enabled && !st.usable && !st.profiles.length) return openVpnPanel(right);
  vpn.setEnabled(!st.enabled).then(onVpnChange).catch((err) => {
    openVpnPanel(right, err && err.message === 'hinweis' ? st.active : '');
  });
}

async function vpnConnect(id) {
  try {
    await vpn.connect(id);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
}

// WireGuard-Dateien hinzufügen, gern mehrere auf einmal (eine pro Land).
function addVpnFiles(files) {
  const added = [];
  const errors = [];
  for (const f of files) {
    try {
      if (fs.statSync(f).size > 20000) throw new Error('zu groß für eine WireGuard-Datei');
      added.push(vpn.addProfile(fs.readFileSync(f, 'utf8'), path.basename(f)));
    } catch (err) { errors.push(`${path.basename(f)}: ${(err && err.message) || err}`); }
  }
  onVpnChange();
  return { added, errors };
}

async function pickVpnFiles() {
  vpnDialog = true;
  try {
    const r = await dialog.showOpenDialog(win, {
      title: 'WireGuard-Dateien wählen (mehrere möglich)',
      buttonLabel: 'Hinzufügen',
      filters: [{ name: 'WireGuard-Datei', extensions: ['conf'] }],
      properties: ['openFile', 'multiSelections']
    });
    if (r.canceled) return { added: 0, errors: [] };
    const res = addVpnFiles(r.filePaths);
    return { added: res.added.length, errors: res.errors };
  } finally {
    vpnDialog = false;
    if (vpnPanelOpen) vpnPanel.webContents.focus();
  }
}

// Frisch heruntergeladene WireGuard-Datei? Dann anbieten, sie gleich als Land zu übernehmen.
function offerVpnFile(file) {
  try {
    if (!/\.conf$/i.test(file) || fs.statSync(file).size > 20000) return;
    const text = fs.readFileSync(file, 'utf8');
    const { endpoint } = vpn.parse(text);
    const cc = laender.detect({ text, fileName: file, host: endpoint.replace(/:\d+$/, ''), geoFile: network.geoFile() });
    setBanner({
      kind: 'vpndatei', level: 0, file,
      text: `VPN-Datei erkannt${cc ? `: ${laender.name(cc)}` : ''}. In deine VPN-Länder aufnehmen?`,
      actions: [{ id: 'vpndatei', label: 'Hinzufügen', primary: true }, { id: 'ok', label: 'Nein' }]
    });
  } catch { /* keine WireGuard-Datei */ }
}

// ── Pop-up-Schutz ────────────────────────────────────────────
const popupSuggested = new Set();
let popupTotal = 0;

function siteSetting(key, site) {
  return (config.get()[key] || []).includes(site);
}

const siteOfTab = (t) => (/^https?:/i.test(currentUrl(t) || '') ? popups.siteOf(currentUrl(t)) : '');

function toggleSiteSetting(key, site, on) {
  const list = (config.get()[key] || []).filter((s) => s !== site);
  if (on) list.push(site);
  config.set({ [key]: list.slice(-500) });
  scheduleState();
}

// Hat der Nutzer gerade selbst einen Link zu dieser Adresse angeklickt?
// Ein Klick erlaubt genau ein Öffnen – danach ist er verbraucht.
function clickedLink(tab, url) {
  const l = tab.lastLink;
  if (!l || Date.now() - l.at > 4000) return false;
  const ok = l.href === url || (/^https?:/i.test(url) && popups.sameSite(l.href, url));
  if (ok) tab.lastLink = null;
  return ok;
}

function popupVerdict(tab, url) {
  if (!config.get().adblock) return null;
  const opener = currentUrl(tab);
  if (!/^https?:/i.test(opener || '')) return null;
  const site = popups.siteOf(opener);
  if (siteSetting('popupAllowSites', site)) return null;
  const target = String(url || '');
  if (/^https?:/i.test(target) && popups.match(target, opener)) return 'liste';
  if (siteSetting('strictSites', site)) {
    const foreign = !/^https?:/i.test(target) || !popups.sameSite(target, opener);
    if (foreign && !clickedLink(tab, target)) return 'streng';
  }
  return null;
}

function notePopup(tab, url, why) {
  tab.popupsBlocked = (tab.popupsBlocked || 0) + 1;
  tab.lastBlocked = { url: String(url || ''), why, at: Date.now() };
  popupTotal += 1;
  const site = popups.siteOf(currentUrl(tab));
  // Versucht eine Seite es öfter, den strengen Schutz vorschlagen (einmal pro Seite).
  if (why !== 'streng' && why !== 'umleitung' && tab.popupsBlocked >= 2 && site && !siteSetting('strictSites', site) &&
      !popupSuggested.has(site) && (!banner || banner.kind === 'zuviel') && tab.id === activeId) {
    popupSuggested.add(site);
    setBanner({
      kind: 'popup',
      level: 0,
      site,
      text: `${site} versucht immer wieder, Werbe-Fenster zu öffnen. Mit dem strengen Schutz öffnen sich dort nur noch Links, die du selbst anklickst.`,
      actions: [{ id: 'streng', label: '🛡 Strengen Schutz an', primary: true }, { id: 'popup-nein', label: 'Nein danke' }]
    });
  }
  scheduleState();
  setTimeout(scheduleState, 8200); // Hinweis in der Leiste wieder ausblenden
}

function popupState(t) {
  const url = currentUrl(t);
  const web = /^https?:/i.test(url || '');
  const site = web ? popups.siteOf(url) : '';
  const lb = t.lastBlocked;
  return {
    web,
    site,
    blocked: t.popupsBlocked || 0,
    recent: !!(lb && Date.now() - lb.at < 8000),
    lastHost: lb ? popups.hostOf(lb.url) || 'leeres Fenster' : '',
    why: lb ? lb.why : '',
    strict: web && siteSetting('strictSites', site),
    allowed: web && siteSetting('popupAllowSites', site)
  };
}

const WHY_TEXT = {
  liste: 'steht auf der Werbe-Liste (wie bei uBlock Origin)',
  streng: 'strenger Schutz: nicht von dir angeklickt',
  umleitung: 'strenger Schutz: Umleitung auf eine fremde Seite',
  'ohne-klick': 'ohne Klick geöffnet'
};

function showPopupMenu(x, y) {
  const t = active();
  if (!alive(t)) return;
  const p = popupState(t);
  const lb = t.lastBlocked;
  const items = [];
  if (lb) {
    items.push(
      { label: `Blockiert: ${p.lastHost}`, enabled: false },
      { label: `   ${WHY_TEXT[lb.why] || ''}`, enabled: false },
      { label: 'Dieses Fenster doch öffnen', enabled: /^https?:/i.test(lb.url), click: () => createTab(lb.url, { afterId: t.id, kind: t.kind, user: true }) },
      SEP
    );
  }
  if (p.web) {
    items.push(
      { label: `Strenger Schutz auf ${p.site}`, type: 'checkbox', checked: p.strict, click: () => toggleSiteSetting('strictSites', p.site, !p.strict) },
      { label: `Pop-ups auf ${p.site} erlauben`, type: 'checkbox', checked: p.allowed, click: () => toggleSiteSetting('popupAllowSites', p.site, !p.allowed) }
    );
  }
  if (items.length) popupMenu(items, x, y);
}

function handleWindowOpen(tab, { url, disposition, features }) {
  const fromKatti = (tab.wc.getURL() || '').startsWith('katti:');
  if (String(url).startsWith('katti:') && !fromKatti) return { action: 'deny' };
  const why = popupVerdict(tab, url);
  if (why) {
    notePopup(tab, url, why);
    return { action: 'deny' };
  }
  if (disposition === 'new-window' && features) {
    // Echte Pop-ups (z. B. Anmeldefenster) bleiben eigene kleine Fenster.
    return {
      action: 'allow',
      overrideBrowserWindowOptions: {
        width: 520,
        height: 700,
        autoHideMenuBar: true,
        backgroundColor: '#ffffff',
        webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
      }
    };
  }
  createTab(url, { activate: disposition !== 'background-tab', afterId: tab.id, kind: tab.kind, user: true });
  return { action: 'deny' };
}

// Angeheftete Tabs stehen immer links.
function sortPinned() {
  order = [...order.filter((id) => tabs.get(id) && tabs.get(id).pinned), ...order.filter((id) => !(tabs.get(id) && tabs.get(id).pinned))];
}

function pinTab(id, on) {
  const tab = tabs.get(id);
  if (!tab || tab.kind !== 'normal') return;
  tab.pinned = !!on;
  sortPinned();
  scheduleState();
  scheduleSessionSave();
}

// Tab mit der Maus verschoben: neue Stelle in der Reihe.
function reorderTab(id, index) {
  const from = order.indexOf(id);
  if (from < 0 || !Number.isInteger(index)) return;
  order.splice(from, 1);
  order.splice(Math.max(0, Math.min(order.length, index)), 0, id);
  sortPinned();
  scheduleState();
  scheduleSessionSave();
}

function activateTab(id) {
  const tab = tabs.get(id);
  if (!tab) return;
  hideCard();
  if (activeId !== null && activeId !== id) {
    const old = tabs.get(activeId);
    if (old) {
      takeThumb(old);
      old.view.setVisible(false);
      if (alive(old)) old.wc.stopFindInPage('clearSelection');
    }
  }
  activeId = id;
  tab.lastActive = Date.now();
  if (tab.kind === 'normal') extensions.selectTab(tab.wc);
  if (tab.pendingUrl) {
    const url = tab.pendingUrl;
    tab.pendingUrl = null;
    tab.loading = true;
    tab.wc.loadURL(url).catch(() => {});
  }
  tab.view.setVisible(true);
  layout();
  if (alive(tab)) tab.wc.focus();
  sendUI('ui:tab-switched', { id });
  scheduleState();
  scheduleSessionSave();
}

function closeTab(id) {
  if (quitting) return;
  const tab = tabs.get(id);
  if (!tab) return;
  const idx = order.indexOf(id);
  const url = currentUrl(tab);
  const restoreUrl = url.startsWith('katti://fehler') ? errorTarget(url) : url;
  if (tab.kind === 'normal' && restoreUrl && !restoreUrl.startsWith(NEWTAB) && isRestorable(restoreUrl)) {
    closedTabs.push({ url: restoreUrl, index: idx, title: String(tab.title || '').slice(0, 200), t: Date.now() });
    if (closedTabs.length > 25) closedTabs.shift();
    config.set({ closedTabs: closedTabs.slice() });
  }
  order.splice(idx, 1);
  tabs.delete(id);
  hideCard();
  for (const t of tabs.values()) if (t.openerId === id) t.openerId = null;
  if (win && !win.isDestroyed()) win.contentView.removeChildView(tab.view);
  try { if (alive(tab)) tab.wc.close(); } catch { /* schon weg */ }

  checkTabZero();
  if (!order.length) {
    activeId = null;
    createTab(NEWTAB);
    return;
  }
  if (activeId === id) {
    activeId = null;
    activateTab(order[Math.min(idx, order.length - 1)]);
  } else {
    scheduleState();
  }
  scheduleSessionSave();
}

function reopenClosed(index) {
  const i = Number.isInteger(index) && index >= 0 && index < closedTabs.length ? index : closedTabs.length - 1;
  const [last] = i >= 0 ? closedTabs.splice(i, 1) : [];
  if (!last) return;
  config.set({ closedTabs: closedTabs.slice() });
  const tab = createTab(last.url, { activate: true });
  if (!tab) return;
  const idx = Math.min(last.index, order.length - 1);
  order = order.filter((x) => x !== tab.id);
  order.splice(idx, 0, tab.id);
  scheduleState();
}

function loadInTab(tab, url) {
  if (!url) return;
  if (url.startsWith('katti:') && !isKattiPageUrl(url)) return;
  if (!tab) { createTab(url); return; }
  tab.pendingUrl = null;
  tab.wc.loadURL(url).catch(() => {});
  tab.wc.focus();
}

function openSettings() {
  for (const t of tabs.values()) {
    if (currentUrl(t).startsWith(SETTINGS)) { activateTab(t.id); return; }
  }
  createTab(SETTINGS);
}

function moveTab(delta) {
  if (order.length < 2 || activeId === null) return;
  const idx = order.indexOf(activeId);
  activateTab(order[(idx + delta + order.length) % order.length]);
}

function navHistory(tab) {
  return alive(tab) ? tab.wc.navigationHistory : null;
}

function goBack(tab) {
  const h = navHistory(tab);
  if (h && h.canGoBack()) h.goBack();
}

function goForward(tab) {
  const h = navHistory(tab);
  if (h && h.canGoForward()) h.goForward();
}

function zoom(tab, dir) {
  if (!alive(tab)) return;
  const f = tab.wc.getZoomFactor();
  let next = 1;
  if (dir > 0) next = ZOOM_STEPS.find((s) => s > f + 0.01) || ZOOM_STEPS[ZOOM_STEPS.length - 1];
  else if (dir < 0) next = [...ZOOM_STEPS].reverse().find((s) => s < f - 0.01) || ZOOM_STEPS[0];
  tab.wc.setZoomFactor(next);
  scheduleState();
}

function toggleStar() {
  const t = active();
  if (!t) return;
  const url = currentUrl(t);
  if (!/^https?:\/\//i.test(url)) return;
  // Stern = Lesezeichen (Schnellzugriffe pflegst du auf der Startseite).
  if (!bookmarks.findByUrl(url)) ton('miau-klein');
  bookmarks.toggle(url, String(t.wc && !t.wc.isDestroyed() ? t.wc.getTitle() : t.title || hostOf(url)));
  broadcastConfig();
  scheduleState();
}

// ── Bild im Bild: das laufende Video in ein kleines Fenster über allem ──
function pictureInPicture(tab) {
  if (!alive(tab)) return;
  const js = `(() => {
    if (document.pictureInPictureElement) { document.exitPictureInPicture(); return 'aus'; }
    const vids = [...document.querySelectorAll('video')].filter((v) => v.readyState > 0 && !v.disablePictureInPicture);
    vids.sort((a, b) => (b.paused ? 0 : 1) - (a.paused ? 0 : 1) || (b.clientWidth * b.clientHeight) - (a.clientWidth * a.clientHeight));
    if (!vids[0]) return 'keins';
    vids[0].requestPictureInPicture().catch(() => {});
    return 'an';
  })()`;
  tab.wc.executeJavaScript(js, true).then((r) => {
    if (r === 'keins') setBanner({ kind: 'pip', level: 0, text: 'Auf dieser Seite läuft gerade kein Video für „Bild im Bild“.', actions: [{ id: 'ok', label: 'OK' }] });
  }).catch(() => {});
}


// ── Katti räumt auf: Laune, Korb, Aufräumrunde, Leckerlis ────
function normalTabs() {
  return order.map((id) => tabs.get(id)).filter((t) => t && t.kind === 'normal');
}

function budget() {
  return Math.max(3, Math.min(50, Number(config.get().tabBudget) || 10));
}

function setBanner(next) {
  banner = next;
  scheduleState();
}

function maybeNag() {
  const count = normalTabs().length;
  if (count <= budget() || round || Date.now() - lastNag < NAG_PAUSE) return;
  lastNag = Date.now();
  const m = tabcare.mood(count, budget());
  setBanner({
    kind: 'zuviel',
    level: m.level,
    text: count > budget() * 1.5
      ? `Miau! ${count} Tabs – Katti fängt gleich an, Sachen vom Tisch zu schubsen.`
      : `Miau! Schon ${count} Tabs offen. Lust auf eine kurze Aufräumrunde? Jeder erledigte Tab bringt ein 🐟.`,
    actions: [{ id: 'runde', label: '🐾 Aufräumrunde', primary: true }, { id: 'spaeter', label: 'Später' }]
  });
}

function checkTabZero() {
  const count = normalTabs().length;
  if (peakTabs > budget() && count <= 3) {
    peakTabs = count;
    tabcare.reward(5, 0);
    ton('schnurren-lang');
    setBanner({
      kind: 'tabzero',
      level: 0,
      text: 'Tab-Zero! Fast alles erledigt – Katti schnurrt und schenkt dir 5 Bonus-🐟.',
      actions: [{ id: 'ok', label: 'Schnurr!', primary: true }]
    });
    broadcastConfig();
  }
}

function parkTab(tab, reason) {
  if (!tab) return false;
  const url = currentUrl(tab);
  const target = url.startsWith('katti://fehler') ? errorTarget(url) : url;
  if (!/^(https?|file):\/\//i.test(target)) return false;
  tabcare.park({ url: target, title: tab.title, favicon: tab.favicon, reason });
  return true;
}

function putInKorb(id) {
  const tab = tabs.get(id);
  if (!tab || tab.kind !== 'normal') return;
  if (parkTab(tab, 'hand')) {
    tabcare.reward(1, 1);
    closeTab(id);
    broadcastConfig();
  }
}

function roundCurrent() {
  if (!round) return null;
  while (round.pos < round.queue.length && !tabs.has(round.queue[round.pos])) round.pos++;
  return round.pos < round.queue.length ? tabs.get(round.queue[round.pos]) : null;
}

function startRound() {
  const list = normalTabs().filter((t) => !t.pinned && !currentUrl(t).startsWith(NEWTAB));
  if (list.length < 2) {
    setBanner({ kind: 'info', level: 0, text: 'Hier gibt es nichts aufzuräumen – Katti ist zufrieden. 😺', actions: [{ id: 'ok', label: 'Okay' }] });
    return;
  }
  list.sort((a, b) => (a.lastActive || 0) - (b.lastActive || 0));
  round = { queue: list.map((t) => t.id), pos: 0, done: 0, korb: 0, kept: 0, treats: 0 };
  banner = null;
  showRoundTab();
}

function showRoundTab() {
  const tab = roundCurrent();
  if (!tab) { finishRound(); return; }
  activateTab(tab.id);
  scheduleState();
}

function roundAction(action) {
  if (!round) { if (action === 'start') startRound(); return; }
  const tab = roundCurrent();
  if (action === 'stop') { finishRound(); return; }
  if (!tab) { finishRound(); return; }
  round.pos++;
  if (action === 'done') {
    round.done++;
    round.treats++;
    tabcare.reward(1, 1);
    closeTab(tab.id);
  } else if (action === 'korb') {
    if (parkTab(tab, 'runde')) {
      round.korb++;
      round.treats++;
      tabcare.reward(1, 1);
      closeTab(tab.id);
    } else {
      round.kept++;
    }
  } else {
    round.kept++;
  }
  // Nur noch der letzte Tab übrig? Dann ist die Runde vorbei.
  if (normalTabs().length <= 1) { finishRound(); return; }
  showRoundTab();
}

function finishRound() {
  if (!round) return;
  const r = round;
  round = null;
  const s = tabcare.stats();
  const total = r.done + r.korb;
  if (total) ton('schnurren-lang');
  setBanner({
    kind: 'fertig',
    level: 0,
    text: total
      ? `Aufräumrunde geschafft: ${r.done} erledigt, ${r.korb} im Korb – +${r.treats} 🐟. Du hast jetzt ${s.treats} 🐟 · Rang: ${s.rank}${s.streak > 1 ? ` · ${s.streak} Tage Serie 🔥` : ''}`
      : 'Runde beendet. Katti guckt beim nächsten Mal wieder vorbei.',
    actions: [{ id: 'ok', label: total ? 'Miau, danke!' : 'Okay', primary: true }]
  });
  broadcastConfig();
}

function roundState() {
  if (!round) return null;
  const tab = roundCurrent();
  if (!tab) return null;
  const remaining = round.queue.slice(round.pos).filter((id) => tabs.has(id)).length;
  const done = round.done + round.korb + round.kept;
  return {
    position: done + 1,
    total: done + remaining,
    since: tab.lastActive || tab.createdAt,
    treats: round.treats,
    title: tab.title
  };
}

function bannerAction(id) {
  const b = banner;
  banner = null;
  if (id === 'runde') startRound();
  else if (id === 'korb') openKattiPage(KORB_PAGE);
  else if (id === 'spaeter') lastNag = Date.now();
  else if (id === 'dlladen' && b) { dl.act(b.dl, 'laden', reloadDownload); showHeldBanner(); }
  else if (id === 'dlweg' && b) { dl.act(b.dl, 'verwerfen'); showHeldBanner(); }
  else if (id === 'dlseite') openKattiPage(DOWNLOADS_PAGE);
  else if (id === 'zeigen' && b && b.file) shell.showItemInFolder(b.file);
  else if (id === 'vpndatei' && b && b.file) {
    const { added, errors } = addVpnFiles([b.file]);
    if (added.length) openVpnPanel(null, 'neu:' + added[0].id);
    else setBanner({ kind: 'info', level: 2, text: `Das hat nicht geklappt: ${errors[0] || 'unbekannter Fehler'}`, actions: [{ id: 'ok', label: 'Okay' }] });
  }
  else if (id === 'streng' && b && b.site) toggleSiteSetting('strictSites', b.site, true);
  scheduleState();
  return b;
}

// Tabs, die lange niemand angeschaut hat, schlafen ein – und wandern irgendwann in den Korb.
function sleepHours() {
  return Math.max(1, Number(config.get().sleepHours) || 6);
}

function isSleeping(tab) {
  return tab.kind === 'normal' && tab.id !== activeId && !tab.audible &&
    Date.now() - (tab.lastActive || tab.createdAt) > sleepHours() * 3600 * 1000;
}

function autoPark() {
  const hours = Number(config.get().autoKorbHours);
  if (!hours || round) return;
  const limit = Date.now() - hours * 3600 * 1000;
  const sleepy = normalTabs().filter((t) => t.id !== activeId && !t.pinned && !t.audible && (t.lastActive || t.createdAt) < limit &&
    !currentUrl(t).startsWith(NEWTAB));
  if (!sleepy.length) return;
  let moved = 0;
  for (const t of sleepy) {
    if (normalTabs().length <= 1) break;
    if (parkTab(t, 'schlaf')) { closeTab(t.id); moved++; }
  }
  if (moved) {
    setBanner({
      kind: 'korb',
      level: 1,
      text: `Katti hat ${moved === 1 ? 'einen eingeschlafenen Tab' : `${moved} eingeschlafene Tabs`} in den Korb gelegt. 🧺 Nichts ist weg – du findest alles im Korb.`,
      actions: [{ id: 'korb', label: 'Korb öffnen', primary: true }, { id: 'ok', label: 'Passt' }]
    });
    broadcastConfig();
  }
}

function openKattiPage(url) {
  for (const t of tabs.values()) {
    if (t.kind === 'normal' && currentUrl(t).startsWith(url)) { activateTab(t.id); return t; }
  }
  return createTab(url, { user: true });
}

// Gemeinsame Einrichtung für jede Sitzung (normal, privat, Tor).
const setupDone = new WeakSet();
function setupSession(ses, kind) {
  if (setupDone.has(ses)) return;
  setupDone.add(ses);
  if (ses !== session.defaultSession) registerProtocol(ses);
  try { if (!isMac) ses.setSpellCheckerLanguages(['de-DE', 'en-US']); } catch { /* egal */ }
  permissions.setup(ses, () => win);
  ses.on('will-download', onDownload);
  ses.webRequest.onBeforeSendHeaders({ urls: ['https://accounts.google.com/*'] }, (details, callback) => {
    const headers = details.requestHeaders || {};
    for (const key of Object.keys(headers)) {
      if (key.toLowerCase() === 'user-agent') headers[key] = HONEST_UA;
    }
    callback({ requestHeaders: headers });
  });
  if (kind !== 'normal') adblock.attach(ses);
}

// ── Claude-Seitenleiste ──────────────────────────────────────
function sidebarUrl() {
  const url = config.get().sidebarUrl;
  return /^https:\/\//i.test(url || '') ? url : config.DEFAULTS.sidebarUrl;
}

function createSidebar() {
  sidebar = new WebContentsView({
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true }
  });
  sidebar.setBackgroundColor(COLORS.page);
  win.contentView.addChildView(sidebar);
  const wc = sidebar.webContents;
  wc.setWindowOpenHandler(({ url, disposition, features }) => {
    if (disposition === 'new-window' && features) return { action: 'allow' };
    if (!String(url).startsWith('katti:')) createTab(url, { activate: true });
    return { action: 'deny' };
  });
  wc.on('will-navigate', (e, url) => { if (String(url).startsWith('katti:')) e.preventDefault(); });
  wc.on('context-menu', (_e, params) => showContextMenu(wc, params, null));
  wc.on('before-input-event', shortcutHandler(wc));
  wc.loadURL(sidebarUrl()).catch(() => {});
}

function toggleSidebar(force) {
  sidebarOpen = typeof force === 'boolean' ? force : !sidebarOpen;
  if (sidebarOpen && !sidebar) createSidebar();
  config.set({ sidebarOpen });
  layout();
  scheduleState();
  if (sidebarOpen && sidebar) sidebar.webContents.focus();
  else if (active()) active().wc.focus();
}

// ── Tastenkürzel ─────────────────────────────────────────────
function shortcutAction(input) {
  if (!input || input.type !== 'keyDown') return null;
  const key = String(input.key || '').toLowerCase();
  const code = String(input.code || '');
  const mod = isMac ? input.meta : input.control;

  if (isMac && input.meta && input.control && key === 'f') return 'fullscreen';
  if (mod && input.shift && key === 'k') return 'sidebar';
  if (mod && input.shift && !input.alt && key === 'n') return 'private';
  if (mod && input.shift && key === 'a') return 'round';
  if (mod && input.shift && key === 's') return 'screenshot';
  if ((!isMac && input.control && !input.shift && !input.alt && key === 'j') || (isMac && input.meta && input.alt && key === 'l')) return 'downloads';
  if ((!isMac && input.alt && input.shift && !input.control && key === 'n') || (isMac && input.meta && input.alt && key === 'n')) return 'tor';
  if ((!isMac && input.control && !input.shift && !input.alt && key === 'h') || (isMac && input.meta && !input.shift && key === 'y')) return 'history';
  if (mod && input.shift && key === 't') return 'reopen';
  if (mod && input.shift && key === 'i') return 'devtools';
  if (mod && input.shift && key === 'r') return 'hardreload';
  if (mod && !input.alt && key === '+') return 'zoomin'; // US-Tastatur: „+“ braucht Umschalt
  if (mod && !input.alt && !input.shift) {
    const digit = /^Digit([1-9])$/.exec(code);
    if (digit) return 'tab' + digit[1];
    switch (key) {
      case 't': case 'n': return 'newtab';
      case 'w': return 'close';
      case 'l': return 'address';
      case 'r': return 'reload';
      case 'f': return 'find';
      case 'd': return 'star';
      case 'p': return 'print';
      case ',': return 'settings';
      case '+': case '=': return 'zoomin';
      case '-': return 'zoomout';
      case '0': return 'zoomreset';
      case '[': return isMac ? 'back' : null;
      case ']': return isMac ? 'forward' : null;
      default: break;
    }
    if (code === 'NumpadAdd') return 'zoomin';
    if (code === 'NumpadSubtract') return 'zoomout';
  }
  if (input.control && key === 'tab') return input.shift ? 'prevtab' : 'nexttab';
  if (input.control && !input.shift && code === 'PageDown') return 'nexttab';
  if (input.control && !input.shift && code === 'PageUp') return 'prevtab';
  if (!isMac && input.alt && !input.control && !input.shift) {
    if (key === 'arrowleft') return 'back';
    if (key === 'arrowright') return 'forward';
    if (key === 'd') return 'address';
    if (key === 'v') return 'vpn';
    if (key === 'home') return 'home';
  }
  if (key === 'f5') return input.control || input.shift ? 'hardreload' : 'reload';
  if (key === 'f6') return 'address';
  if (key === 'f11' && !isMac) return 'fullscreen';
  if (key === 'f12' || (isMac && input.meta && input.alt && key === 'i')) return 'devtools';
  return null;
}

function shortcutHandler(sourceWc) {
  return (event, input) => {
    const action = shortcutAction(input);
    if (!action) return;
    event.preventDefault();
    runAction(action, sourceWc);
  };
}

function runAction(action, sourceWc = null) {
  const tab = active();
  const fromSidebar = sidebar && sourceWc && sourceWc === sidebar.webContents;
  const target = fromSidebar ? sourceWc : (alive(tab) ? tab.wc : null);
  switch (action) {
    case 'newtab': createTab(NEWTAB, { user: true }); break;
    case 'close': if (tab) closeTab(tab.id); break;
    case 'reopen': reopenClosed(); break;
    case 'address':
      if (win) { win.webContents.focus(); sendUI('ui:focus-address', {}); }
      break;
    case 'reload': if (target) target.reload(); break;
    case 'hardreload': if (target) target.reloadIgnoringCache(); break;
    case 'find':
      if (win && tab) { win.webContents.focus(); sendUI('ui:find-open', {}); }
      break;
    case 'star': toggleStar(); break;
    case 'sidebar': toggleSidebar(); break;
    case 'print': if (target) target.print(); break;
    case 'translate': if (tab) startTranslate(tab); break;
    case 'pip': if (tab) pictureInPicture(tab); break;
    case 'vpn': sendUI('ui:vpn-open', {}); break;
    case 'downloads': openKattiPage(DOWNLOADS_PAGE); break;
    case 'screenshot': if (tab) screenshot(tab, 'kopieren').catch(() => {}); break;
    case 'bookmarks': openKattiPage(BOOKMARKS_PAGE); break;
    case 'zoomin': zoom(tab, 1); break;
    case 'zoomout': zoom(tab, -1); break;
    case 'zoomreset': zoom(tab, 0); break;
    case 'nexttab': moveTab(1); break;
    case 'prevtab': moveTab(-1); break;
    case 'back': goBack(tab); break;
    case 'forward': goForward(tab); break;
    case 'home': loadInTab(tab, NEWTAB); break;
    case 'settings': openSettings(); break;
    case 'history': openKattiPage(HISTORY_PAGE); break;
    case 'private': createTab(NEWTAB, { kind: 'privat', user: true }); break;
    case 'tor': createTab(NEWTAB, { kind: 'tor', user: true }); break;
    case 'round': if (round) finishRound(); else startRound(); break;
    case 'korb': openKattiPage(KORB_PAGE); break;
    case 'extensions': openKattiPage(EXT_PAGE); break;
    case 'fullscreen':
      if (win) { userFullscreen = !win.isFullScreen(); win.setFullScreen(userFullscreen); }
      break;
    case 'devtools':
      if (target) {
        if (target.isDevToolsOpened()) target.closeDevTools();
        else target.openDevTools({ mode: 'detach' });
      }
      break;
    default: {
      const m = /^tab([1-9])$/.exec(action);
      if (m && order.length) {
        const n = Number(m[1]);
        activateTab(n === 9 ? order[order.length - 1] : order[Math.min(n - 1, order.length - 1)]);
      }
    }
  }
}

// ── Menüs ────────────────────────────────────────────────────
function buildAppMenu() {
  const act = (a) => () => runAction(a);
  const template = [];
  if (isMac) {
    template.push({
      label: 'Katti',
      submenu: [
        { role: 'about', label: 'Über Katti' },
        SEP,
        { label: 'Einstellungen …', accelerator: 'Cmd+,', click: act('settings') },
        SEP,
        { role: 'hide', label: 'Katti ausblenden' },
        { role: 'hideOthers', label: 'Andere ausblenden' },
        { role: 'unhide', label: 'Alle einblenden' },
        SEP,
        { role: 'quit', label: 'Katti beenden' }
      ]
    });
  }
  template.push(
    {
      label: 'Ablage',
      submenu: [
        { label: 'Neuer Tab', accelerator: 'CmdOrCtrl+T', click: act('newtab') },
        { label: 'Neuer privater Tab', accelerator: 'CmdOrCtrl+Shift+N', click: act('private') },
        { label: 'Neuer Tor-Tab', accelerator: isMac ? 'Alt+Cmd+N' : 'Alt+Shift+N', click: act('tor') },
        { label: 'Geschlossenen Tab öffnen', accelerator: 'CmdOrCtrl+Shift+T', click: act('reopen') },
        { label: 'Tab schließen', accelerator: 'CmdOrCtrl+W', click: act('close') },
        SEP,
        { label: 'Drucken …', accelerator: 'CmdOrCtrl+P', click: act('print') },
        ...(isMac ? [] : [SEP, { role: 'quit', label: 'Beenden' }])
      ]
    },
    {
      label: 'Bearbeiten',
      submenu: [
        { role: 'undo', label: 'Rückgängig' },
        { role: 'redo', label: 'Wiederholen' },
        SEP,
        { role: 'cut', label: 'Ausschneiden' },
        { role: 'copy', label: 'Kopieren' },
        { role: 'paste', label: 'Einfügen' },
        { role: 'selectAll', label: 'Alles auswählen' },
        SEP,
        { label: 'Auf Seite suchen …', accelerator: 'CmdOrCtrl+F', click: act('find') }
      ]
    },
    {
      label: 'Ansicht',
      submenu: [
        { label: 'Neu laden', accelerator: 'CmdOrCtrl+R', click: act('reload') },
        { label: 'Neu laden ohne Zwischenspeicher', accelerator: 'CmdOrCtrl+Shift+R', click: act('hardreload') },
        SEP,
        { label: 'Seite übersetzen', accelerator: 'CmdOrCtrl+Shift+U', click: act('translate') },
        { label: 'Video als Bild im Bild', accelerator: 'Alt+P', click: act('pip') },
        { label: 'VPN-Land wählen …', accelerator: 'Alt+V', click: act('vpn') },
        { label: 'Lesezeichen', accelerator: 'CmdOrCtrl+Shift+O', click: act('bookmarks') },
        { label: 'Downloads', accelerator: isMac ? 'Alt+Cmd+L' : 'Ctrl+J', click: act('downloads') },
        { label: 'Bildschirmfoto kopieren', accelerator: 'CmdOrCtrl+Shift+S', click: act('screenshot') },
        SEP,
        { label: 'Vergrößern', accelerator: 'CmdOrCtrl+Plus', click: act('zoomin') },
        { label: 'Verkleinern', accelerator: 'CmdOrCtrl+-', click: act('zoomout') },
        { label: 'Originalgröße', accelerator: 'CmdOrCtrl+0', click: act('zoomreset') },
        SEP,
        { label: 'KI-Seitenleiste', accelerator: 'CmdOrCtrl+Shift+K', click: act('sidebar') },
        { label: 'Vollbild', accelerator: isMac ? 'Ctrl+Cmd+F' : 'F11', click: act('fullscreen') },
        { label: 'Entwicklertools', accelerator: isMac ? 'Alt+Cmd+I' : 'F12', click: act('devtools') }
      ]
    },
    {
      label: 'Verlauf',
      submenu: [
        { label: 'Zurück', accelerator: isMac ? 'Cmd+[' : 'Alt+Left', click: act('back') },
        { label: 'Vorwärts', accelerator: isMac ? 'Cmd+]' : 'Alt+Right', click: act('forward') },
        { label: 'Verlauf anzeigen', accelerator: isMac ? 'Cmd+Y' : 'Ctrl+H', click: act('history') },
        { label: 'Aufräumrunde', accelerator: 'CmdOrCtrl+Shift+A', click: act('round') },
        { label: 'Korb', click: act('korb') },
        SEP,
        { label: 'Nächster Tab', accelerator: 'Ctrl+Tab', click: act('nexttab') },
        { label: 'Vorheriger Tab', accelerator: 'Ctrl+Shift+Tab', click: act('prevtab') }
      ]
    }
  );
  if (isMac) template.push({ role: 'windowMenu', label: 'Fenster' });
  return Menu.buildFromTemplate(template);
}

function popupMenu(items, x, y) {
  if (!win) return;
  const opts = { window: win };
  if (Number.isFinite(x) && Number.isFinite(y)) { opts.x = x; opts.y = y; }
  Menu.buildFromTemplate(compact(items)).popup(opts);
}

function showAppMenu(x, y) {
  const t = active();
  const pct = alive(t) ? Math.round(t.wc.getZoomFactor() * 100) : 100;
  popupMenu([
    { label: 'Neuer Tab', accelerator: 'CmdOrCtrl+T', click: () => runAction('newtab') },
    { label: 'Neuer privater Tab', accelerator: 'CmdOrCtrl+Shift+N', click: () => runAction('private') },
    { label: 'Neuer Tor-Tab', accelerator: isMac ? 'Alt+Cmd+N' : 'Alt+Shift+N', click: () => runAction('tor') },
    { label: 'Geschlossenen Tab öffnen', accelerator: 'CmdOrCtrl+Shift+T', enabled: closedTabs.length > 0, click: () => runAction('reopen') },
    SEP,
    { label: 'Verlauf', accelerator: isMac ? 'Cmd+Y' : 'Ctrl+H', click: () => runAction('history') },
    { label: `Korb (${tabcare.list().length})`, click: () => runAction('korb') },
    { label: round ? 'Aufräumrunde beenden' : 'Aufräumrunde starten', accelerator: 'CmdOrCtrl+Shift+A', click: () => runAction('round') },
    { label: 'Erweiterungen', click: () => runAction('extensions') },
    SEP,
    { label: 'Auf Seite suchen …', accelerator: 'CmdOrCtrl+F', click: () => runAction('find') },
    {
      label: `Zoom (${pct} %)`,
      submenu: [
        { label: 'Vergrößern', accelerator: 'CmdOrCtrl+Plus', click: () => runAction('zoomin') },
        { label: 'Verkleinern', accelerator: 'CmdOrCtrl+-', click: () => runAction('zoomout') },
        { label: 'Originalgröße', accelerator: 'CmdOrCtrl+0', click: () => runAction('zoomreset') }
      ]
    },
    { label: 'Drucken …', accelerator: 'CmdOrCtrl+P', click: () => runAction('print') },
    { label: 'Seite übersetzen', accelerator: 'CmdOrCtrl+Shift+U', click: () => runAction('translate') },
    { label: 'Video als Bild im Bild', accelerator: 'Alt+P', click: () => runAction('pip') },
    { label: 'VPN-Land wählen …', accelerator: 'Alt+V', click: () => runAction('vpn') },
    { label: 'Lesezeichen', accelerator: 'CmdOrCtrl+Shift+O', click: () => runAction('bookmarks') },
    { label: 'Downloads', accelerator: isMac ? 'Alt+Cmd+L' : 'Ctrl+J', click: () => runAction('downloads') },
    { label: 'Bildschirmfoto kopieren', accelerator: 'CmdOrCtrl+Shift+S', click: () => runAction('screenshot') },
    SEP,
    { label: 'KI-Seitenleiste', type: 'checkbox', checked: sidebarOpen, accelerator: 'CmdOrCtrl+Shift+K', click: () => runAction('sidebar') },
    { label: 'Vollbild', accelerator: isMac ? 'Ctrl+Cmd+F' : 'F11', click: () => runAction('fullscreen') },
    SEP,
    { label: 'Einstellungen', accelerator: 'CmdOrCtrl+,', click: () => runAction('settings') },
    { label: 'Entwicklertools', click: () => runAction('devtools') },
    SEP,
    { label: 'Katti beenden', click: () => app.quit() }
  ], x, y);
}

function muteOthers(id) {
  for (const t of tabs.values()) {
    if (t.id !== id && alive(t) && t.audible) t.wc.setAudioMuted(true);
  }
  scheduleState();
}

// Menü am Ton-Knopf: alle Tabs, die gerade Ton machen.
function showSoundMenu() {
  const playing = order.map((x) => tabs.get(x)).filter((t) => alive(t) && (t.audible || t.wc.isAudioMuted()));
  if (!playing.length) return;
  const short = (s, n = 40) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
  const items = [];
  for (const t of playing) {
    const muted = t.wc.isAudioMuted();
    items.push(
      { label: (muted ? '🔇 ' : '🔊 ') + short(t.wc.getTitle() || currentUrl(t) || 'Tab'), click: () => activateTab(t.id) },
      { label: muted ? '      Ton wieder an' : '      Stummschalten', click: () => { if (alive(t)) { t.wc.setAudioMuted(!muted); scheduleState(); } } }
    );
  }
  items.push(SEP, { label: 'Alle stummschalten', click: () => { for (const t of playing) if (alive(t)) t.wc.setAudioMuted(true); scheduleState(); } });
  popupMenu(items);
}

function showTabMenu(id) {
  const tab = tabs.get(id);
  if (!tab) return;
  hideCard();
  const muted = alive(tab) && tab.wc.isAudioMuted();
  const idx = order.indexOf(id);
  const url = currentUrl(tab) || '';
  const web = /^https?:/i.test(url);
  const others = (list) => list.filter((x) => x !== id && !(tabs.get(x) || {}).pinned);
  popupMenu([
    { label: 'Neuer Tab daneben', click: () => createTab(NEWTAB, { afterId: id, kind: tab.kind, user: true }) },
    SEP,
    { label: 'Neu laden', click: () => { if (tab.pendingUrl) activateTab(id); else if (alive(tab)) tab.wc.reload(); } },
    { label: 'Duplizieren', click: () => createTab(url || NEWTAB, { afterId: id, kind: tab.kind, user: true }) },
    { label: tab.pinned ? 'Tab loslösen' : 'Tab anheften', enabled: tab.kind === 'normal', click: () => pinTab(id, !tab.pinned) },
    { label: muted ? 'Ton wieder an' : 'Stummschalten', click: () => { if (alive(tab)) { tab.wc.setAudioMuted(!muted); scheduleState(); } } },
    { label: 'Alle anderen Tabs stummschalten', enabled: order.some((x) => x !== id && alive(tabs.get(x)) && tabs.get(x).audible), click: () => muteOthers(id) },
    SEP,
    { label: 'Adresse kopieren', enabled: web, click: () => copyText(url) },
    { label: 'Titel und Adresse kopieren', enabled: web, click: () => copyText(`${tab.title}\n${url}`) },
    web && tab.kind === 'normal' ? { label: bookmarks.findByUrl(url) ? 'Lesezeichen entfernen' : 'Als Lesezeichen merken', click: () => { bookmarks.toggle(url, tab.title); broadcastConfig(); scheduleState(); } } : null,
    web && tab.kind === 'normal' ? { label: 'In privatem Tab öffnen', click: () => createTab(url, { kind: 'privat', user: true }) } : null,
    { label: 'In den Korb legen 🧺', enabled: tab.kind === 'normal', click: () => putInKorb(id) },
    SEP,
    { label: 'Tab schließen', accelerator: 'CmdOrCtrl+W', click: () => closeTab(id) },
    { label: 'Andere Tabs schließen', enabled: others(order).length > 0, click: () => others(order).forEach(closeTab) },
    { label: 'Tabs rechts schließen', enabled: others(order.slice(idx + 1)).length > 0, click: () => others(order.slice(idx + 1)).forEach(closeTab) },
    { label: 'Geschlossenen Tab öffnen', accelerator: 'CmdOrCtrl+Shift+T', enabled: closedTabs.length > 0, click: () => runAction('reopen') }
  ]);
}

// Je nach Electron-Fassung antwortet die Zwischenablage sofort oder verspätet.
function copyText(text) { Promise.resolve(clipboard.writeText(text)).catch(() => {}); }

async function copyImage(img) {
  if (typeof clipboard.writeImage === 'function') return clipboard.writeImage(img);
  const { ClipboardItem } = require('electron');
  return clipboard.write([new ClipboardItem({ 'image/png': new Blob([img.toPNG()], { type: 'image/png' }) })]);
}

// Bearbeiten-Einträge: überall gleich, wo man Text eingeben oder markieren kann.
function editItems(wc, p) {
  const f = p.editFlags || {};
  const has = !!(p.selectionText && p.selectionText.trim());
  return [
    { label: 'Rückgängig', accelerator: 'CmdOrCtrl+Z', enabled: !!f.canUndo, click: () => wc.undo() },
    { label: 'Wiederholen', accelerator: isMac ? 'Shift+Cmd+Z' : 'Ctrl+Y', enabled: !!f.canRedo, click: () => wc.redo() },
    SEP,
    { label: 'Ausschneiden', accelerator: 'CmdOrCtrl+X', enabled: !!f.canCut && has, click: () => wc.cut() },
    { label: 'Kopieren', accelerator: 'CmdOrCtrl+C', enabled: !!f.canCopy && has, click: () => wc.copy() },
    { label: 'Einfügen', accelerator: 'CmdOrCtrl+V', enabled: !!f.canPaste, click: () => wc.paste() },
    { label: 'Ohne Formatierung einfügen', enabled: !!f.canPaste, click: () => wc.pasteAndMatchStyle() },
    { label: 'Löschen', enabled: !!f.canDelete && has, click: () => wc.delete() },
    SEP,
    { label: 'Alles auswählen', accelerator: 'CmdOrCtrl+A', click: () => wc.selectAll() }
  ];
}

// Rechtsklick in Kattis eigener Leiste (Adresse, Suche, VPN-Länder).
async function showFieldMenu(wc, p, isBar) {
  if (!p.isEditable) return;
  const clip = String(await Promise.resolve(clipboard.readText()).catch(() => '') || '').trim();
  const go = isBar && clip && clip.length < 2000 && !clip.includes('\n') ? clip : '';
  const isUrl = go && /^https?:\/\//i.test(search.resolveInput(go, config.get().searchEngine) || '') && !/\s/.test(go) && go.includes('.');
  popupMenu([
    ...editItems(wc, p),
    SEP,
    go ? { label: isUrl ? 'Einfügen und öffnen' : 'Einfügen und suchen', click: () => loadInTab(active(), search.resolveInput(go, config.get().searchEngine)) } : null
  ]);
}

function showContextMenu(wc, p, tab) {
  const openerId = tab ? tab.id : activeId;
  const kind = tab ? tab.kind : 'normal';
  const items = [];
  const short = (s, n = 28) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
  const selected = (p.selectionText || '').trim();
  const open = (url, more = {}) => createTab(url, { afterId: openerId, kind, user: true, ...more });
  const save = (url) => { dl.allow(url); wc.downloadURL(url); };
  const pageUrl = tab ? currentUrl(tab) || '' : '';
  const isWeb = /^https?:/i.test(pageUrl);

  if (p.linkURL && !p.linkURL.startsWith('javascript:')) {
    const mail = /^mailto:/i.test(p.linkURL);
    const link = mail ? decodeURIComponent(p.linkURL.slice(7).split('?')[0]) : p.linkURL;
    const text = (p.linkText || '').trim();
    items.push(
      mail ? null : { label: 'Link in neuem Tab öffnen', click: () => open(p.linkURL, { activate: false }) },
      mail || kind !== 'normal' ? null : { label: 'Link in privatem Tab öffnen', click: () => createTab(p.linkURL, { kind: 'privat', user: true }) },
      mail ? null : SEP,
      { label: mail ? 'E-Mail-Adresse kopieren' : 'Link-Adresse kopieren', click: () => copyText(link) },
      text ? { label: 'Link-Text kopieren', click: () => copyText(text) } : null,
      /^https?:/i.test(p.linkURL) ? { label: 'Link-Ziel speichern', click: () => save(p.linkURL) } : null,
      SEP
    );
  }
  if (p.mediaType === 'image' && p.srcURL) {
    const web = /^https?:/i.test(p.srcURL);
    items.push(
      { label: 'Bild kopieren', click: () => wc.copyImageAt(p.x, p.y) },
      { label: 'Bild speichern', click: () => save(p.srcURL) },
      web ? { label: 'Bild in neuem Tab öffnen', click: () => open(p.srcURL, { activate: false }) } : null,
      web ? { label: 'Bildadresse kopieren', click: () => copyText(p.srcURL) } : null,
      web ? { label: 'Mit Google Lens suchen', click: () => open('https://lens.google.com/uploadbyurl?url=' + encodeURIComponent(p.srcURL)) } : null,
      SEP
    );
  }
  if (p.mediaType === 'video' || p.mediaType === 'audio') {
    const media = (js) => runAt(wc, p, `const v = el && (el.closest('video,audio') || document.querySelector('video,audio')); if (v) { ${js} }`);
    const m = p.mediaFlags || {};
    items.push(
      { label: m.isPaused ? 'Abspielen' : 'Pause', click: () => media('v.paused ? v.play() : v.pause();') },
      { label: 'Wiederholen', type: 'checkbox', checked: !!m.isLooping, click: () => media('v.loop = !v.loop;') },
      { label: 'Tempo', submenu: [0.5, 0.75, 1, 1.25, 1.5, 2].map((r) => ({ label: r === 1 ? 'Normal' : String(r).replace('.', ',') + '-fach', click: () => media(`v.playbackRate = ${r};`) })) },
      p.mediaType === 'video' && tab ? { label: 'Bild im Bild', accelerator: 'Alt+P', click: () => pictureInPicture(tab) } : null,
      /^https?:/i.test(p.srcURL || '') ? { label: 'Datei speichern', click: () => save(p.srcURL) } : null,
      SEP
    );
  }
  if (p.isEditable) {
    if (p.misspelledWord) {
      const suggestions = (p.dictionarySuggestions || []).slice(0, 5);
      for (const s of suggestions) items.push({ label: s, click: () => wc.replaceMisspelling(s) });
      if (!suggestions.length) items.push({ label: 'Keine Vorschläge', enabled: false });
      items.push({ label: 'Zum Wörterbuch hinzufügen', click: () => wc.session.addWordToSpellCheckerDictionary(p.misspelledWord) }, SEP);
    }
    items.push(...editItems(wc, p), SEP);
  } else if (selected) {
    items.push({ label: 'Kopieren', accelerator: 'CmdOrCtrl+C', click: () => wc.copy() });
  }
  if (selected) {
    const text = selected.replace(/\s+/g, ' ');
    const direct = /^https?:\/\/\S+$/i.test(text) || /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(text);
    items.push(
      { label: `Suchen: „${short(text)}“`, click: () => open(search.searchUrl(config.get().searchEngine, text.slice(0, 300))) },
      direct ? { label: `Öffnen: ${short(text)}`, click: () => open(search.resolveInput(text, config.get().searchEngine)) } : null,
      { label: 'Mit Google Translate übersetzen', click: () => open(`https://translate.google.com/?sl=auto&tl=${encodeURIComponent(translateTarget())}&op=translate&text=${encodeURIComponent(selected.slice(0, 4000))}`) },
      { label: 'Vorlesen', click: () => readAloud(wc, selected) },
      SEP
    );
  }
  if (!p.linkURL && !p.isEditable && !selected && p.mediaType === 'none') {
    const h = alive({ wc }) ? wc.navigationHistory : null;
    items.push(
      { label: 'Zurück', accelerator: isMac ? 'Cmd+[' : 'Alt+Left', enabled: !!(h && h.canGoBack()), click: () => h && h.goBack() },
      { label: 'Vorwärts', accelerator: isMac ? 'Cmd+]' : 'Alt+Right', enabled: !!(h && h.canGoForward()), click: () => h && h.goForward() },
      { label: 'Neu laden', accelerator: 'CmdOrCtrl+R', click: () => wc.reload() },
      SEP
    );
    if (tab && /^(https?|file):/i.test(pageUrl)) {
      const tr = tab.translate;
      items.push(
        tr && tr.phase !== 'fehler' && tr.phase !== 'gleich'
          ? { label: 'Original anzeigen', click: () => startTranslate(tab) }
          : { label: `Seite auf ${translate.name(translateTarget())} übersetzen`, accelerator: 'CmdOrCtrl+Shift+U', click: () => startTranslate(tab) },
        SEP,
        { label: 'Alles auswählen', accelerator: 'CmdOrCtrl+A', click: () => wc.selectAll() },
        { label: 'Adresse der Seite kopieren', click: () => copyText(pageUrl) },
        isWeb && kind === 'normal' ? { label: bookmarks.findByUrl(pageUrl) ? 'Lesezeichen entfernen' : 'Als Lesezeichen merken', accelerator: 'CmdOrCtrl+D', click: () => toggleStar() } : null,
        SEP,
        { label: 'Bildschirmfoto', submenu: [
          { label: 'Sichtbaren Bereich kopieren', accelerator: 'CmdOrCtrl+Shift+S', click: () => screenshot(tab, 'kopieren') },
          { label: 'Sichtbaren Bereich speichern', click: () => screenshot(tab, 'sichtbar') },
          { label: 'Ganze Seite speichern', click: () => screenshot(tab, 'ganz') }
        ] },
        { label: 'Seite speichern', submenu: [
          { label: 'Als PDF …', click: () => savePage(tab, 'pdf') },
          { label: 'Als Webseite …', click: () => savePage(tab, 'html') }
        ] },
        { label: 'Drucken …', accelerator: 'CmdOrCtrl+P', click: () => wc.print() },
        SEP
      );
    }
  }
  if (speaking.has(wc.id)) items.push({ label: 'Vorlesen stoppen', click: () => readAloud(wc, '') }, SEP);
  const extItems = extensions.contextMenuItems(wc, p);
  if (extItems.length) items.push(SEP, ...extItems, SEP);
  if (isWeb && !p.linkURL && !p.isEditable && !selected && p.mediaType === 'none') items.push({ label: 'Quelltext anzeigen', click: () => showSource(tab) });
  items.push({
    label: 'Untersuchen',
    click: () => {
      if (!wc.isDevToolsOpened()) wc.openDevTools({ mode: 'detach' });
      wc.inspectElement(p.x, p.y);
    }
  });
  popupMenu(items);
}

// Führt etwas am Element unter der Maus aus.
function runAt(wc, p, code) {
  const z = wc.getZoomFactor() || 1;
  wc.executeJavaScript(`(() => { const el = document.elementFromPoint(${Math.round(p.x / z)}, ${Math.round(p.y / z)}); ${code} })()`, true).catch(() => {});
}

// ── Vorlesen: mit den Stimmen, die auf dem Rechner installiert sind ──
const speaking = new Set();
function readAloud(wc, text) {
  const say = String(text || '').slice(0, 20000);
  if (say) speaking.add(wc.id); else speaking.delete(wc.id);
  // Läuft abgeschirmt von der Webseite. Nur Stimmen vom eigenen Rechner, damit der Text ihn nicht verlässt.
  const code = `(async () => {
    const s = window.speechSynthesis; s.cancel();
    const text = ${JSON.stringify(say)}; if (!text) return 'aus';
    let v = s.getVoices();
    if (!v.length) { await new Promise((r) => { s.onvoiceschanged = r; setTimeout(r, 1500); }); v = s.getVoices(); }
    v = v.filter((x) => x.localService);
    if (!v.length) return 'keine';
    const umlaut = (text.match(/[äöüß]|\\b(und|der|die|das|ist|nicht|ein|eine|mit)\\b/gi) || []).length;
    const english = (text.match(/\\b(the|and|is|of|to|in|that|with)\\b/gi) || []).length;
    const page = (document.documentElement.lang || '').slice(0, 2).toLowerCase();
    const lang = umlaut || english ? (umlaut >= english ? 'de' : 'en') : page || 'de';
    const voice = v.find((x) => x.lang.toLowerCase().startsWith(lang)) || v.find((x) => x.default) || v[0];
    // In Sätze teilen, lange Texte brechen sonst ab.
    const parts = text.match(/[^.!?\\n]+[.!?\\n]*/g) || [text];
    for (const t of parts) { const u = new SpeechSynthesisUtterance(t); u.voice = voice; u.lang = voice.lang; s.speak(u); }
    await new Promise((r) => { const i = setInterval(() => { if (!s.speaking && !s.pending) { clearInterval(i); r(); } }, 400); });
    return 'fertig';
  })()`;
  wc.executeJavaScriptInIsolatedWorld(4242, [{ code }], true).then((r) => {
    if (r !== 'aus') speaking.delete(wc.id);
    if (r === 'keine') setBanner({ kind: 'info', level: 1, text: 'Auf diesem Rechner ist keine Vorlese-Stimme installiert. Unter Windows: Einstellungen → Zeit und Sprache → Spracheingabe → Stimmen hinzufügen.', actions: [{ id: 'ok', label: 'Okay' }] });
  }).catch(() => speaking.delete(wc.id));
}

// ── Bildschirmfoto & Seite speichern ─────────────────────────
const fileTitle = (tab) => String(tab.title || hostOf(currentUrl(tab)) || 'Seite').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Seite';

function savedBanner(text, file) {
  setBanner({ kind: 'info', level: 0, text, file, actions: [...(file ? [{ id: 'zeigen', label: 'Im Ordner zeigen', primary: true }] : []), { id: 'ok', label: 'Okay' }] });
}

async function screenshot(tab, mode) {
  if (!alive(tab)) return;
  try {
    let png;
    if (mode === 'ganz') {
      png = await fullPagePng(tab.wc);
    } else {
      const img = await tab.wc.capturePage();
      if (mode === 'kopieren') { await copyImage(img); savedBanner('Bildschirmfoto kopiert. Mit Strg+V kannst du es einfügen.'); return; }
      png = img.toPNG();
    }
    const d = new Date();
    const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}`;
    const file = dl.uniquePath(app.getPath('downloads'), `${fileTitle(tab)} ${stamp}.png`);
    await fs.promises.writeFile(file, png);
    savedBanner(`Bildschirmfoto gespeichert: ${path.basename(file)}`, file);
  } catch (err) {
    savedBanner('Das Bildschirmfoto hat nicht geklappt: ' + String((err && err.message) || err).slice(0, 120));
  }
}

async function fullPagePng(wc) {
  const had = wc.debugger.isAttached();
  if (!had) wc.debugger.attach('1.3');
  try {
    const m = await wc.debugger.sendCommand('Page.getLayoutMetrics');
    const size = m.cssContentSize || m.contentSize;
    const clip = { x: 0, y: 0, width: Math.ceil(size.width), height: Math.min(16000, Math.ceil(size.height)), scale: 1 };
    const r = await wc.debugger.sendCommand('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip });
    return Buffer.from(r.data, 'base64');
  } finally {
    if (!had) wc.debugger.detach();
  }
}

async function savePage(tab, type) {
  if (!alive(tab)) return;
  const ext = type === 'pdf' ? 'pdf' : 'html';
  const r = await dialog.showSaveDialog(win, {
    title: 'Seite speichern', defaultPath: path.join(app.getPath('downloads'), `${fileTitle(tab)}.${ext}`),
    filters: [type === 'pdf' ? { name: 'PDF', extensions: ['pdf'] } : { name: 'Webseite', extensions: ['html'] }]
  });
  if (r.canceled || !r.filePath || !alive(tab)) return;
  try {
    if (type === 'pdf') await fs.promises.writeFile(r.filePath, await tab.wc.printToPDF({ printBackground: true, pageSize: 'A4' }));
    else await tab.wc.savePage(r.filePath, 'HTMLComplete');
    savedBanner(`Gespeichert: ${path.basename(r.filePath)}`, r.filePath);
  } catch (err) {
    savedBanner('Speichern hat nicht geklappt: ' + String((err && err.message) || err).slice(0, 120));
  }
}

function showSource(tab) {
  if (tab) createTab('view-source:' + currentUrl(tab), { afterId: tab.id, kind: tab.kind, user: true });
}

// ── Schwebende Karte: Tab-Details und Vorschläge beim Tippen ──
// Nimmt nie den Tastatur-Fokus, getippt wird weiter in der Leiste.
const CARD_EDGE = 14;
let card = null;
let cardOpen = '';       // '' | 'tab' | 'vorschlag'
let cardSeq = 0;
let suggestions = [];
let cardReady = null;

function ensureCard() {
  if (card) return cardReady;
  card = new WebContentsView({
    webPreferences: { preload: path.join(__dirname, 'preload-karte.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false }
  });
  card.setBackgroundColor('#00000000');
  card.setVisible(false);
  win.contentView.addChildView(card);
  card.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  card.webContents.on('will-navigate', (e) => e.preventDefault());
  cardReady = card.webContents.loadURL('katti://ui/karte.html').catch(() => {});
  return cardReady;
}

function placeCard(kind, x, y, width, height) {
  const [w, h] = win.getContentSize();
  const left = Math.max(4, Math.min(w - width - 4, Math.round(x)));
  win.contentView.addChildView(card); // nach ganz oben
  card.setBounds({ x: left - CARD_EDGE, y: Math.round(y) - CARD_EDGE, width: width + 2 * CARD_EDGE, height: Math.min(height, h - y - 4) + 2 * CARD_EDGE });
  card.setVisible(true);
  cardOpen = kind;
}

function hideCard(kind) {
  if (kind && cardOpen !== kind && !(kind === 'tab' && !cardOpen)) return;
  cardSeq += 1;
  if (!card || !cardOpen) return;
  cardOpen = '';
  card.setVisible(false);
}

function memoryOf(wc) {
  try {
    const pid = wc.getOSProcessId();
    const m = app.getAppMetrics().find((x) => x.pid === pid);
    const kb = m && m.memory && (m.memory.privateBytes || m.memory.workingSetSize);
    return kb ? Math.round(kb / 1024) : 0;
  } catch { return 0; }
}

// Kleines Vorschaubild beim Verlassen eines Tabs. Bleibt nur im Arbeitsspeicher, nie von privaten oder Tor-Tabs.
function takeThumb(tab) {
  if (tab.kind !== 'normal' || tab.pendingUrl || !alive(tab) || !/^(https?|file):/i.test(currentUrl(tab) || '')) return;
  const url = currentUrl(tab);
  tab.wc.capturePage().then((img) => {
    if (img.isEmpty()) return;
    tab.thumb = { url, data: 'data:image/jpeg;base64,' + img.resize({ width: 560, quality: 'good' }).toJPEG(72).toString('base64') };
  }).catch(() => {});
}

async function showTabCard(id, x) {
  const tab = tabs.get(id);
  if (!tab || cardOpen === 'vorschlag' || vpnPanelOpen || !win) return;
  const mine = ++cardSeq;
  await ensureCard();
  const url = currentUrl(tab) || '';
  const secret = tab.kind !== 'normal';
  const katti = isKattiPageUrl(url);
  if (mine !== cardSeq || !tabs.has(id)) return;
  const facts = [];
  if (tab.pinned) facts.push('Angeheftet');
  if (tab.kind === 'privat') facts.push('Privat');
  if (tab.kind === 'tor') facts.push('Über Tor');
  if (alive(tab) && tab.wc.isAudioMuted()) facts.push('Stumm');
  else if (tab.audible) facts.push('Spielt Ton');
  if (tab.pendingUrl) facts.push('Noch nicht geladen');
  else if (isSleeping(tab)) facts.push('Schläft');
  const mb = !tab.pendingUrl && alive(tab) ? memoryOf(tab.wc) : 0;
  if (mb) facts.push(`${mb} MB Speicher`);
  if (tab.blocked) facts.push(`${tab.blocked} blockiert`);
  const thumb = !secret && id !== activeId && tab.thumb && tab.thumb.url === url ? tab.thumb.data : '';
  const height = 92 + (thumb ? 162 : 0);
  card.webContents.send('karte:tab', {
    title: tab.title || 'Neuer Tab', host: katti ? 'Katti-Seite' : hostOf(displayUrl(url)) || displayUrl(url).slice(0, 80),
    facts, thumb, seen: id === activeId ? 0 : tab.lastActive || 0
  });
  placeCard('tab', x, TABSTRIP_HEIGHT + 4, 280, height);
}

function buildSuggestions(text) {
  const t = text.trim();
  if (!t) return [];
  const out = [];
  const seen = new Set();
  const key = (u) => String(u).toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/[#?].*$/, '').replace(/\/$/, '');
  const add = (e) => { const k = key(e.url); if (!seen.has(k)) { seen.add(k); out.push(e); } };
  const target = search.resolveInput(t, config.get().searchEngine) || '';
  const hit = search.matchSearchUrl(target);
  const engine = hit && search.CHIP_ENGINES.concat(search.publicEngines()).find((e) => e.id === hit.engineId);
  const first = hit ? { art: 'suche', title: hit.query, sub: `Suchen${engine ? ' mit ' + engine.name : ''}`, url: target }
    : { art: 'seite', title: target.replace(/^https?:\/\//, ''), sub: 'Öffnen', url: target };
  const words = t.toLowerCase().split(/\s+/);
  const match = (...parts) => { const hay = parts.join(' ').toLowerCase(); return words.every((w) => hay.includes(w)); };
  for (const id of order) {
    const tab = tabs.get(id);
    if (!tab || id === activeId || tab.kind !== 'normal') continue;
    const url = currentUrl(tab) || '';
    if (/^https?:/i.test(url) && match(tab.title, url) && out.length < 2) add({ art: 'tab', title: tab.title || url, sub: 'Offener Tab · ' + hostOf(url), url, tabId: id });
  }
  for (const b of bookmarks.search(t).slice(0, 3)) add({ art: 'lesezeichen', title: b.title, sub: hostOf(b.url), url: b.url });
  for (const h of history.suggest(t, 6)) add({ art: 'verlauf', title: h.title || hostOf(h.url), sub: h.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '').slice(0, 90), url: h.url });
  return [first, ...out.filter((e) => key(e.url) !== key(first.url)).slice(0, 6)];
}

function showSuggestions(text, rect) {
  const tab = active();
  if (!rect || !tab || vpnPanelOpen) return hideCard('vorschlag');
  // In privaten und Tor-Tabs verrät Katti keinen Verlauf.
  suggestions = tab.kind === 'normal' ? buildSuggestions(text) : [];
  sendUI('ui:suggestions', suggestions.length);
  if (suggestions.length < 2) return hideCard('vorschlag');
  const mine = ++cardSeq;
  Promise.resolve(ensureCard()).then(() => {
    if (mine !== cardSeq || !win) return;
    card.webContents.send('karte:vorschlaege', suggestions.map(({ art, title, sub }) => ({ art, title, sub })));
    placeCard('vorschlag', Number(rect.x) || 0, Number(rect.y) || uiHeight, Math.max(320, Math.min(900, Number(rect.width) || 500)), 12 + suggestions.length * 40);
  });
}

function pickSuggestion(i, newTab) {
  const s = suggestions[i];
  hideCard('vorschlag');
  if (!s) return;
  if (s.tabId && tabs.has(s.tabId)) {
    const from = active();
    activateTab(s.tabId);
    // Leerer Start-Tab wird nicht mehr gebraucht.
    if (from && from.id !== s.tabId && (currentUrl(from) || '').startsWith(NEWTAB) && !from.pinned) closeTab(from.id);
  } else if (newTab) createTab(s.url, { afterId: activeId, user: true });
  else loadInTab(active(), s.url);
}

// Werbeblocker sofort an oder aus, ohne Neustart. Die offene Seite lädt neu, damit man es gleich sieht.
async function setAdblock(on) {
  config.set({ adblock: !!on });
  scheduleState();
  await adblock.setEnabled(!!on);
  scheduleState();
  broadcastConfig();
  const t = active();
  if (alive(t) && /^https?:/i.test(currentUrl(t) || '')) t.wc.reload();
}

function showAdblockMenu(x, y) {
  const st = adblock.status();
  const t = active();
  const site = t ? siteOfTab(t) : '';
  const items = [];
  if (st.enabled) {
    const label = st.mode === 'ghostery' ? 'Werbeblocker ist an'
      : st.mode === 'einfach' ? 'Werbeblocker ist an (Basisliste)' : 'Werbeblocker startet …';
    const here = site && siteSetting('adblockOffSites', site);
    items.push(
      { label, enabled: false },
      { label: here ? 'Auf dieser Seite macht er Pause' : `Auf dieser Seite blockiert: ${t ? t.blocked : 0}`, enabled: false },
      { label: `Seit dem Start blockiert: ${st.total}`, enabled: false },
      { label: `Pop-ups blockiert: ${t ? t.popupsBlocked || 0 : 0} hier, ${popupTotal} seit dem Start`, enabled: false },
      SEP,
      ...(site ? (() => {
        const p = popupState(t);
        return [
          { label: `Auf ${site} Werbung erlauben`, type: 'checkbox', checked: !!here, click: () => { toggleSiteSetting('adblockOffSites', site, !here); if (alive(t)) t.wc.reload(); } },
          ...(p ? [
            { label: `Strenger Pop-up-Schutz auf ${p.site}`, type: 'checkbox', checked: p.strict, click: () => toggleSiteSetting('strictSites', p.site, !p.strict) },
            { label: `Pop-ups auf ${p.site} erlauben`, type: 'checkbox', checked: p.allowed, click: () => toggleSiteSetting('popupAllowSites', p.site, !p.allowed) }
          ] : []),
          SEP
        ];
      })() : [])
    );
  } else {
    items.push({ label: 'Werbeblocker ist aus', enabled: false }, SEP);
  }
  items.push(
    { label: 'YouTube-Spezialblocker', type: 'checkbox', checked: config.get().youtubeAdblock !== false, click: toggleYouTubeBlocker },
    SEP,
    { label: st.enabled ? 'Werbeblocker ausschalten' : 'Werbeblocker einschalten', click: () => { setAdblock(!st.enabled).catch(() => {}); } }
  );
  popupMenu(items, x, y);
}

function isYouTubeUrl(url) {
  try { return /(^|\.)youtube\.com$/i.test(new URL(url).hostname); } catch { return false; }
}

function reloadYouTubeTabs() {
  for (const t of tabs.values()) if (alive(t) && !t.pendingUrl && isYouTubeUrl(t.wc.getURL())) t.wc.reload();
}

function toggleYouTubeBlocker() {
  config.set({ youtubeAdblock: config.get().youtubeAdblock === false });
  reloadYouTubeTabs();
  broadcastConfig();
}

// ── Ablenkungs-Stopp (YouTube ohne Vorschläge, Shorts und Autoplay) ──
const RUHE = {
  start: 'Startseite leeren', vorschlaege: 'Vorschläge neben dem Video', shorts: 'Shorts',
  ende: 'Vorschläge am Ende und bei Pause', autoplay: 'Autoplay ausschalten', kommentare: 'Kommentare'
};
const ruheStand = () => ({ ...config.DEFAULTS.ruhe, ...(config.get().ruhe || {}) });

function setRuhe(patch) {
  const next = ruheStand();
  for (const k of ['an', ...Object.keys(RUHE)]) if (typeof patch[k] === 'boolean') next[k] = patch[k];
  if (next.an && !config.get().ruhe.an) ton('schnurren');
  config.set({ ruhe: next });
  for (const t of tabs.values()) if (alive(t) && isYouTubeUrl(t.wc.getURL())) t.wc.send('ruhe:stand', next);
  scheduleState();
  broadcastConfig();
}

function showRuheMenu(x, y) {
  const st = ruheStand();
  popupMenu([
    { label: st.an ? 'Ablenkungs-Stopp ist an' : 'Ablenkungs-Stopp ist aus', enabled: false },
    { label: st.an ? 'Ausschalten' : 'Einschalten', click: () => setRuhe({ an: !st.an }) },
    SEP,
    { label: 'Auf YouTube ausblenden', enabled: false },
    ...Object.entries(RUHE).map(([k, label]) => ({ label, type: 'checkbox', checked: st[k], click: () => setRuhe({ [k]: !st[k] }) }))
  ], x, y);
}

function restartApp() {
  saveWindowState();
  saveSessionNow();
  config.saveNow();
  app.relaunch();
  app.exit(0);
}

// ── Updates & Widevine ───────────────────────────────────────
function applyUpdate() {
  const action = updater.apply();
  if (!action) { updater.check(); return; }
  if (action.open) { createTab(action.open); return; }
  if (action.install) {
    saveWindowState();
    saveSessionNow();
    config.saveNow();
    updater.installNow();
  }
}

async function initWidevine() {
  if (!components) return;
  try {
    await components.whenReady();
    const all = typeof components.status === 'function' ? components.status() : {};
    const wv = Object.values(all || {}).find((c) => c && /widevine/i.test(String(c.title || c.name || '')));
    widevine.state = 'bereit';
    widevine.version = wv && wv.version ? String(wv.version) : null;
  } catch (err) {
    widevine.state = 'fehler';
    widevine.error = String((err && err.message) || err).slice(0, 200);
    console.error('[Katti] Widevine nicht verfügbar:', err);
  }
  broadcastConfig();
}

// ── Downloads ────────────────────────────────────────────────
// ── Downloads & Download-Stopp ───────────────────────────────
function onDownload(_event, item, wc) {
  const tab = tabByWc(wc);
  dl.handle(item, { secret: !!tab && tab.kind !== 'normal', from: hostOf((tab && currentUrl(tab)) || item.getURL()) });
}

function reloadDownload(url) {
  const t = active();
  (alive(t) ? t.wc : win.webContents).downloadURL(url);
}

function initDownloads() {
  dl.init({
    chip: (e) => sendUI('ui:download', { id: e.id, name: e.name, state: e.state, received: e.received, total: e.total }),
    change: () => { scheduleState(); sendDownloads(); },
    held: () => { ton('miau-3'); showHeldBanner(); },
    done: (e) => offerVpnFile(e.file)
  });
}

let dlTimer = null;
function sendDownloads() {
  if (dlTimer) return;
  dlTimer = setTimeout(() => {
    dlTimer = null;
    for (const t of tabs.values()) if (alive(t) && (t.wc.getURL() || '').startsWith(DOWNLOADS_PAGE)) t.wc.send('page:downloads', dl.list());
  }, 120);
}

function fmtBytes(n) {
  if (!n) return '';
  if (n >= 1e9) return (n / 1e9).toFixed(1).replace('.', ',') + ' GB';
  if (n >= 1e6) return (n / 1e6).toFixed(1).replace('.', ',') + ' MB';
  return Math.max(1, Math.round(n / 1e3)) + ' KB';
}

function showHeldBanner() {
  const list = dl.held();
  const e = list[list.length - 1]; // die älteste zuerst
  if (!e) { if (banner && banner.kind === 'dlstopp') setBanner(null); return; }
  const more = list.length > 1 ? ` (und ${list.length - 1} weitere)` : '';
  setBanner({
    kind: 'dlstopp', dl: e.id, level: e.risky ? 3 : 1,
    text: `Download gestoppt: „${e.name}“${e.total ? ', ' + fmtBytes(e.total) : ''}${e.from ? ' von ' + e.from : ''}${more}.${e.risky ? ' Achtung, das ist ein Programm. Nur laden, wenn du der Seite vertraust.' : ''}`,
    actions: [{ id: 'dlladen', label: 'Laden', primary: !e.risky }, { id: 'dlweg', label: 'Verwerfen', primary: e.risky }]
  });
}

function toggleDownloadStop(on) {
  config.set({ downloadStop: typeof on === 'boolean' ? on : config.get().downloadStop !== true });
  scheduleState();
  broadcastConfig();
}

function showDownloadMenu(x, y) {
  const st = dl.status();
  const last = dl.list().slice(0, 5);
  popupMenu([
    { label: st.stop ? 'Download-Stopp ist an: Katti fragt vor jeder Datei' : 'Download-Stopp ist aus: Dateien laden sofort', enabled: false },
    { label: st.stop ? 'Ausschalten' : 'Einschalten', click: () => toggleDownloadStop() },
    SEP,
    ...last.map((e) => ({
      label: `${{ held: '✋ ', completed: '✓ ', progressing: '↓ ', paused: '⏸ ' }[e.state] || '✕ '}${e.name.length > 44 ? e.name.slice(0, 43) + '…' : e.name}`,
      click: () => (e.state === 'completed' ? dl.act(e.id, 'zeigen') : openKattiPage(DOWNLOADS_PAGE))
    })),
    SEP,
    { label: 'Alle Downloads', accelerator: isMac ? 'Alt+Cmd+L' : 'Ctrl+J', click: () => runAction('downloads') },
    { label: 'Downloads-Ordner öffnen', click: () => shell.openPath(app.getPath('downloads')) }
  ], x, y);
}

// ── Kattis Stimme: leise Töne bei wenigen Klicks ─────────────
let lastTon = 0;
function ton(name, force) {
  const t = config.get().toene || {};
  if (!force) {
    if (!t.an || htmlFullscreen || Date.now() - lastTon < 4000) return;
    // Läuft gerade Musik oder ein Video, hält Katti sich zurück.
    for (const x of tabs.values()) if (alive(x) && x.audible && !x.wc.isAudioMuted()) return;
  }
  lastTon = Date.now();
  sendUI('ui:ton', { name, laut: Math.max(0, Math.min(100, Number(t.laut) || 0)) / 100 });
}
const miau = () => 'miau-' + (1 + Math.floor(Math.random() * 3));

function showMascotMenu(x, y) {
  const t = config.get().toene || {};
  popupMenu([
    { label: 'Aufräumrunde starten', click: () => runAction('round') },
    { label: 'Korb öffnen', click: () => runAction('korb') },
    SEP,
    { label: 'Miau!', click: () => ton(miau(), true) },
    { label: 'Schnurren', click: () => ton('schnurren-lang', true) },
    { label: 'Leise Töne bei Klicks', type: 'checkbox', checked: !!t.an, click: () => { config.set({ toene: { ...t, an: !t.an } }); broadcastConfig(); } },
    { label: 'Lautstärke …', click: () => openKattiPage(SETTINGS + '#toene') }
  ], x, y);
}

// ── Zustand an die Leiste schicken ───────────────────────────
function tabFavicon(t, url) {
  if (url.startsWith('katti:')) return 'katti://assets/logo.svg';
  return t.favicon || null;
}

// ── Übersetzen ──────────────────────────────────────────────
function translateTarget() {
  return translate.normalizeLang(config.get().translateTo) || 'de';
}

function translateState(t) {
  const url = currentUrl(t);
  const possible = /^(https?|file):/i.test(url || '');
  const to = translateTarget();
  const tr = t.translate || null;
  const dl = translate.status().download;
  return {
    possible,
    to,
    toName: translate.name(to),
    pageLang: t.pageLang || '',
    pageLangName: t.pageLang ? translate.name(t.pageLang) : '',
    offer: possible && !!t.pageLang && t.pageLang !== to && !tr,
    phase: tr ? tr.phase : 'aus',
    from: tr ? tr.from : '',
    fromName: tr && tr.from ? translate.name(tr.from) : '',
    done: tr ? tr.done : 0,
    total: tr ? tr.total : 0,
    error: tr ? tr.error || '' : '',
    download: tr && dl ? Math.round((dl.received / Math.max(1, dl.total)) * 100) : null
  };
}

function startTranslate(tab, from) {
  if (!alive(tab)) return;
  const url = currentUrl(tab);
  if (!/^(https?|file):/i.test(url || '')) return;
  if (tab.translate && ['fertig', 'arbeitet', 'erkennen', 'start'].includes(tab.translate.phase)) {
    // Zweiter Klick: Original wiederherstellen.
    tab.translate = null;
    tab.wc.reload();
    scheduleState();
    return;
  }
  tab.translate = { phase: 'start', from: from || '', done: 0, total: 0 };
  tab.wc.send('katti:uebersetzen', { to: translateTarget(), from: from || '' });
  scheduleState();
}

function openInGoogleTranslate(tab) {
  const url = currentUrl(tab);
  if (!/^https?:/i.test(url || '')) return;
  const target = 'https://translate.google.com/translate?sl=auto&tl=' + encodeURIComponent(translateTarget()) +
    '&hl=de&u=' + encodeURIComponent(url);
  createTab(target, { afterId: tab.id, kind: tab.kind, user: true });
}

async function showTranslateMenu() {
  const tab = active();
  if (!alive(tab)) return;
  const tr = tab.translate;
  const to = translateTarget();
  let langs = [];
  try { langs = await translate.languages(); } catch { langs = []; }
  const common = ['en', 'fr', 'es', 'it', 'nl', 'pl', 'pt', 'ru', 'uk', 'tr', 'ja', 'zh-Hans'];
  const sources = langs.filter((l) => l.code !== to && common.includes(l.code));
  popupMenu([
    tr && tr.phase !== 'fehler'
      ? { label: 'Original anzeigen', click: () => startTranslate(tab) }
      : { label: `Nach ${translate.name(to)} übersetzen`, click: () => startTranslate(tab) },
    {
      label: 'Ausgangssprache wählen',
      enabled: !tr || tr.phase === 'fehler' || tr.phase === 'gleich',
      submenu: sources.length
        ? sources.map((l) => ({ label: l.name, click: () => { tab.translate = null; startTranslate(tab, l.code); } }))
        : [{ label: 'Sprachliste nicht erreichbar', enabled: false }]
    },
    SEP,
    { label: 'Mit Google Translate öffnen', enabled: /^https?:/i.test(currentUrl(tab) || ''), click: () => openInGoogleTranslate(tab) },
    { label: 'Zielsprache ändern …', click: () => openKattiPage(SETTINGS + '#uebersetzen') }
  ]);
}

function buildState() {
  const cfg = config.get();
  const t = active();
  const url = currentUrl(t);
  const h = navHistory(t);
  return {
    platform: process.platform,
    fullscreen: !!(win && !win.isDestroyed() && win.isFullScreen()),
    tabs: order.map((id) => tabs.get(id)).filter(Boolean).map((tab) => {
      const u = currentUrl(tab);
      return {
        id: tab.id,
        title: tab.title || hostOf(u) || 'Neuer Tab',
        favicon: tabFavicon(tab, u),
        loading: !!tab.loading,
        audible: !!tab.audible,
        muted: alive(tab) ? tab.wc.isAudioMuted() : false,
        tabKind: tab.kind,
        sleeping: isSleeping(tab),
        pinned: !!tab.pinned
      };
    }),
    activeId,
    active: t ? {
      url: displayUrl(url),
      isNewTab: !url || url.startsWith(NEWTAB),
      kind: url.startsWith('https:') ? 'secure' : url.startsWith('http:') ? 'insecure'
        : url.startsWith('katti:') ? 'katti' : url.startsWith('file:') ? 'file' : 'other',
      canGoBack: !!(h && h.canGoBack()),
      canGoForward: !!(h && h.canGoForward()),
      loading: !!t.loading,
      blocked: t.blocked,
      starred: /^https?:/i.test(url) && !!bookmarks.findByUrl(url),
      search: search.matchSearchUrl(url),
      zoom: alive(t) ? Math.round(t.wc.getZoomFactor() * 100) : 100,
      tabKind: t.kind,
      wcId: alive(t) ? t.wc.id : null,
      translate: translateState(t),
      popup: popupState(t)
    } : null,
    mascot: tabcare.mood(normalTabs().length, budget()),
    korbCount: tabcare.list().length,
    treats: tabcare.stats().treats,
    round: roundState(),
    banner,
    tor: network.torState(),
    proxyActive: network.proxyActive(),
    extensions: extensions.status().apis,
    sidebarOpen,
    adblock: { ...adblock.status(), here: !(t && siteSetting('adblockOffSites', siteOfTab(t))) },
    downloads: dl.status(),
    ruhe: ruheStand().an,
    vpn: (() => { const v = vpn.status(); delete v.log; return v; })(),
    update: updater.status(),
    engines: search.CHIP_ENGINES.map((e) => ({ id: e.id, name: e.name })),
    defaultEngine: cfg.searchEngine
  };
}

function scheduleState() {
  if (stateTimer) return;
  stateTimer = setTimeout(() => {
    stateTimer = null;
    if (win && !win.isDestroyed()) sendUI('ui:state', buildState());
  }, 16);
}

// ── Sitzung (offene Tabs) speichern & wiederherstellen ───────
function saveSessionNow() {
  if (!win || win.isDestroyed() || !started) return;
  const list = [];
  let activeIndex = 0;
  for (const id of order) {
    const t = tabs.get(id);
    if (!t || t.kind !== 'normal') continue;
    let url = currentUrl(t);
    if (url.startsWith('katti://fehler')) url = errorTarget(url) || NEWTAB;
    if (!isRestorable(url)) continue;
    if (id === activeId) activeIndex = list.length;
    list.push({ url, title: String(t.title || '').slice(0, 120), lastActive: t.lastActive || Date.now(), ...(t.pinned ? { pinned: true } : {}) });
  }
  config.set({ session: { tabs: list, active: activeIndex } });
}

function scheduleSessionSave() {
  clearTimeout(sessionTimer);
  sessionTimer = setTimeout(saveSessionNow, 1500);
}

function urlsFromArgs(argv) {
  const { pathToFileURL } = require('url');
  const out = [];
  for (const a of (argv || []).slice(1)) {
    if (/^https?:\/\//i.test(a)) out.push(a);
    // Als Standardbrowser bekommt Katti auch Dateien (HTML, PDF) übergeben.
    else if (/\.(html?|xhtml|pdf|svg)$/i.test(a) && !a.startsWith('-')) {
      try { if (fs.existsSync(a)) out.push(pathToFileURL(a).toString()); } catch { /* egal */ }
    }
  }
  return out;
}

function restoreTabs() {
  const cfg = config.get();
  const saved = cfg.restoreSession && cfg.session && Array.isArray(cfg.session.tabs) ? cfg.session.tabs : [];
  const list = saved.filter((t) => t && typeof t.url === 'string' && isRestorable(t.url)).slice(0, 60);
  for (const t of list) createTab(t.url, { activate: false, lazy: true, title: t.title, lastActive: Number(t.lastActive) || Date.now(), pinned: !!t.pinned });
  if (order.length) {
    const want = Math.min(Math.max(0, Number(cfg.session.active) || 0), order.length - 1);
    activateTab(order[want]);
  }
  for (const u of [...urlsFromArgs(process.argv), ...pendingUrls.splice(0)]) createTab(u);
  if (!order.length) createTab(NEWTAB);
}

// ── Nachrichten von Leiste und Katti-Seiten ──────────────────
function fromUI(e) {
  return !!win && !win.isDestroyed() && e.sender === win.webContents;
}

function pageTab(e) {
  const tab = tabByWc(e.sender);
  if (!tab) return null;
  const url = (e.senderFrame && e.senderFrame.url) || e.sender.getURL();
  return isKattiPageUrl(url) ? tab : null;
}

function normalizeLinkUrl(raw) {
  let text = String(raw || '').trim();
  if (!text) return null;
  if (!/^https?:\/\//i.test(text)) text = 'https://' + text;
  try {
    const u = new URL(text);
    if (!/^https?:$/.test(u.protocol)) return null;
    if (!u.hostname.includes('.') && u.hostname !== 'localhost') return null;
    return u.toString();
  } catch {
    return null;
  }
}

function sanitizePatch(patch) {
  const out = {};
  if (!patch || typeof patch !== 'object') return out;
  if (typeof patch.name === 'string') out.name = patch.name.trim().slice(0, 40);
  if (typeof patch.searchEngine === 'string' && search.isEngine(patch.searchEngine)) out.searchEngine = patch.searchEngine;
  if (typeof patch.adblock === 'boolean') out.adblock = patch.adblock;
  if (typeof patch.downloadStop === 'boolean') out.downloadStop = patch.downloadStop;
  if (patch.toene && typeof patch.toene === 'object') {
    const t = config.get().toene || {};
    out.toene = { an: typeof patch.toene.an === 'boolean' ? patch.toene.an : t.an !== false, laut: Number.isFinite(patch.toene.laut) ? Math.max(5, Math.min(100, Math.round(patch.toene.laut))) : t.laut || 60 };
  }
  if (typeof patch.youtubeAdblock === 'boolean') out.youtubeAdblock = patch.youtubeAdblock;
  if (Number.isFinite(patch.tabBudget)) out.tabBudget = Math.max(3, Math.min(50, Math.round(patch.tabBudget)));
  if ([0, 24, 48, 72, 168].includes(patch.autoKorbHours)) out.autoKorbHours = patch.autoKorbHours;
  if ([2, 6, 12, 24].includes(patch.sleepHours)) out.sleepHours = patch.sleepHours;
  if (typeof patch.httpsOnly === 'boolean') out.httpsOnly = patch.httpsOnly;
  if (typeof patch.dangerProtection === 'boolean') out.dangerProtection = patch.dangerProtection;
  if (typeof patch.cookieBanner === 'boolean') out.cookieBanner = patch.cookieBanner;
  if (typeof patch.translateTo === 'string' && translate.LANGUAGE_NAMES[translate.normalizeLang(patch.translateTo)]) out.translateTo = translate.normalizeLang(patch.translateTo);
  if (typeof patch.restoreSession === 'boolean') out.restoreSession = patch.restoreSession;
  if (typeof patch.sidebarUrl === 'string') {
    const u = normalizeLinkUrl(patch.sidebarUrl);
    if (u && u.startsWith('https://')) out.sidebarUrl = u.slice(0, 500);
  }
  if (Number.isFinite(patch.sidebarWidth)) out.sidebarWidth = Math.max(300, Math.min(900, Math.round(patch.sidebarWidth)));
  if (Array.isArray(patch.quickLinks)) {
    out.quickLinks = patch.quickLinks
      .map((l) => {
        const url = l && normalizeLinkUrl(l.url);
        if (!url) return null;
        return { title: String((l && l.title) || '').trim().slice(0, 40) || hostOf(url), url };
      })
      .filter(Boolean)
      .slice(0, 48);
  }
  if (patch.permissions && typeof patch.permissions === 'object') {
    // Seiten dürfen gespeicherte Berechtigungen nur entfernen, nicht neue erfinden.
    const current = config.get().permissions || {};
    const next = {};
    for (const [origin, perms] of Object.entries(patch.permissions)) {
      if (!current[origin] || !perms || typeof perms !== 'object') continue;
      const kept = {};
      for (const [perm, value] of Object.entries(perms)) if (current[origin][perm] === value) kept[perm] = value;
      if (Object.keys(kept).length) next[origin] = kept;
    }
    out.permissions = next;
  }
  return out;
}

function pageConfig() {
  const c = config.get();
  return {
    name: c.name,
    searchEngine: c.searchEngine,
    adblock: c.adblock,
    youtubeAdblock: c.youtubeAdblock !== false,
    restoreSession: c.restoreSession,
    sidebarUrl: c.sidebarUrl,
    sidebarWidth: c.sidebarWidth,
    quickLinks: c.quickLinks,
    permissions: c.permissions,
    engines: search.publicEngines(),
    adblockStatus: adblock.status(),
    needsRestart: c.adblock && (c.cookieBanner !== false) !== startCookieBanner,
    toene: c.toene,
    ruhe: ruheStand(),
    downloadStop: c.downloadStop === true,
    adblockOffSites: c.adblockOffSites || [],
    update: updater.status(),
    widevine: { ...widevine },
    tabBudget: budget(),
    autoKorbHours: Number(c.autoKorbHours) || 0,
    sleepHours: sleepHours(),
    translateTo: translateTarget(),
    vpn: vpn.status(),
    httpsOnly: config.get().httpsOnly !== false,
    dangerProtection: config.get().dangerProtection !== false,
    dangerStatus: shield.status(),
    cookieBanner: config.get().cookieBanner !== false,
    httpAllowSites: config.get().httpAllowSites || [],
    translateStorage: translate.storageInfo(),
    net: network.status(),
    stats: tabcare.stats(),
    mood: tabcare.mood(normalTabs().length, budget()),
    korbCount: tabcare.list().length,
    historyCount: history.count(),
    platform: process.platform,
    versions: { katti: app.getVersion(), electron: process.versions.electron, chrome: process.versions.chrome }
  };
}

function broadcastConfig() {
  const cfg = pageConfig();
  for (const t of tabs.values()) {
    if (alive(t) && isKattiPageUrl(t.wc.getURL())) t.wc.send('page:config', cfg);
  }
}

function registerIpc() {
  const onUI = (channel, handler) => ipcMain.on(channel, (e, ...args) => { if (fromUI(e)) handler(...args); });

  onUI('ui:ready', () => scheduleState());
  onUI('ui:height', (h) => {
    const next = Math.max(TABSTRIP_HEIGHT, Math.min(320, Math.round(Number(h) || 0)));
    if (next !== uiHeight) { uiHeight = next; layout(); }
  });
  onUI('ui:navigate', (text) => {
    const url = search.resolveInput(text, config.get().searchEngine);
    loadInTab(active(), url);
  });
  onUI('ui:switch-engine', (engineId, query) => {
    if (search.isEngine(engineId) && query) loadInTab(active(), search.searchUrl(engineId, query));
  });
  onUI('ui:new-tab', () => createTab(NEWTAB, { user: true }));
  onUI('ui:close-tab', (id) => closeTab(id));
  onUI('ui:activate', (id) => activateTab(id));
  onUI('ui:tab-menu', (id) => showTabMenu(id));
  onUI('ui:sound-menu', () => showSoundMenu());
  onUI('ui:translate', () => startTranslate(active()));
  onUI('ui:translate-menu', () => { showTranslateMenu().catch(() => {}); });
  onUI('ui:mute', (id) => {
    const t = tabs.get(id);
    if (alive(t)) { t.wc.setAudioMuted(!t.wc.isAudioMuted()); scheduleState(); }
  });
  onUI('ui:back', () => goBack(active()));
  onUI('ui:forward', () => goForward(active()));
  onUI('ui:reload', () => {
    const t = active();
    if (t && t.pendingUrl) activateTab(t.id);
    else if (alive(t)) t.wc.reload();
  });
  onUI('ui:stop', () => { const t = active(); if (alive(t)) t.wc.stop(); });
  onUI('ui:toggle-sidebar', () => toggleSidebar());
  onUI('ui:adblock-menu', (x, y) => showAdblockMenu(x, y));
  onUI('ui:popup-menu', (x, y) => showPopupMenu(x, y));
  onUI('ui:vpn-toggle', (x) => toggleVpn(x));
  onUI('ui:vpn-panel', (x) => openVpnPanel(x));

  // Länder-Auswahl unter dem VPN-Knopf
  const onPanel = (channel, handler) => ipcMain.handle(channel, (e, ...args) =>
    (vpnPanel && e.sender === vpnPanel.webContents ? handler(...args) : null));
  onPanel('vpn:laden', () => ({ ...vpnPanelData(), neu: true, hinweis: vpnPanelHint }));
  onPanel('vpn:verbinden', (id) => vpnConnect(String(id)));
  onPanel('vpn:tor-ok', () => { vpn.acceptTor(); return true; });
  onPanel('vpn:schalter', async (on) => {
    try { await vpn.setEnabled(!!on); onVpnChange(); return { ok: true }; } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });
  onPanel('vpn:dateien', () => pickVpnFiles());
  onPanel('vpn:neu-laden', () => { const t = active(); if (alive(t)) t.wc.reload(); closeVpnPanel(true); return true; });
  onPanel('vpn:einstellungen', () => { closeVpnPanel(false); openKattiPage(SETTINGS + '#vpn'); return true; });
  onPanel('vpn:zu', () => { closeVpnPanel(true); return true; });
  onUI('ui:star', () => toggleStar());
  onUI('ui:menu', (x, y) => showAppMenu(x, y));
  onUI('ui:zoom-reset', () => zoom(active(), 0));
  onUI('ui:find', (text, forward, isNew) => {
    const t = active();
    if (!alive(t)) return;
    if (!text) {
      t.wc.stopFindInPage('clearSelection');
      sendUI('ui:find-result', { active: 0, total: 0 });
      return;
    }
    t.wc.findInPage(text, { forward: forward !== false, findNext: !!isNew });
  });
  onUI('ui:find-stop', () => {
    const t = active();
    if (alive(t)) { t.wc.stopFindInPage('clearSelection'); t.wc.focus(); }
  });
  onUI('ui:focus-page', () => { const t = active(); if (alive(t)) t.wc.focus(); });
  onUI('ui:update', () => applyUpdate());
  onUI('ui:round', (action) => roundAction(String(action)));
  onUI('ui:banner', (id) => bannerAction(String(id)));
  onUI('ui:korb', () => openKattiPage(KORB_PAGE));
  onUI('ui:new-private', () => createTab(NEWTAB, { kind: 'privat', user: true }));
  onUI('ui:new-tor', () => createTab(NEWTAB, { kind: 'tor', user: true }));
  onUI('ui:newtab-menu', () => popupMenu([
    { label: 'Neuer Tab', accelerator: 'CmdOrCtrl+T', click: () => runAction('newtab') },
    { label: 'Neuer privater Tab 🕶', accelerator: 'CmdOrCtrl+Shift+N', click: () => runAction('private') },
    { label: 'Neuer Tor-Tab 🧅', accelerator: isMac ? 'Alt+Cmd+N' : 'Alt+Shift+N', click: () => runAction('tor') }
  ]));
  ipcMain.handle('ui:complete', (e, text) => (fromUI(e) && active() && active().kind === 'normal' ? history.complete(String(text || '')) : null));
  onUI('ui:open-download', (id) => {
    const e = dl.get(id);
    if (!e) return;
    if (e.state === 'completed') dl.act(id, 'zeigen');
    else openKattiPage(DOWNLOADS_PAGE);
  });
  onUI('ui:dl-stop', () => toggleDownloadStop());
  onUI('ui:ruhe', () => setRuhe({ an: !ruheStand().an }));
  onUI('ui:ruhe-menu', (x, y) => showRuheMenu(x, y));
  ipcMain.on('ruhe:stand', (e) => { e.returnValue = ruheStand(); });
  onUI('ui:dl-menu', (x, y) => showDownloadMenu(x, y));
  onUI('ui:adblock-toggle', () => { setAdblock(!config.get().adblock).catch(() => {}); });
  onUI('ui:mascot-menu', (x, y) => showMascotMenu(x, y));
  onUI('ui:mascot', () => { ton(tabcare.mood(normalTabs().length, budget()).level === 0 ? 'schnurren' : miau()); });
  onUI('ui:tab-order', (id, index) => reorderTab(id, index));
  onUI('ui:tab-hover', (id, x) => { if (id) showTabCard(id, x).catch(() => {}); else hideCard('tab'); });
  onUI('ui:suggest', (text, rect) => showSuggestions(String(text || ''), rect));
  onUI('ui:suggest-mark', (i) => { if (cardOpen === 'vorschlag') card.webContents.send('karte:markiert', i); });
  onUI('ui:suggest-pick', (i, newTab) => pickSuggestion(i, newTab));
  onUI('ui:suggest-hide', () => hideCard('vorschlag'));
  ipcMain.on('karte:waehle', (e, i) => { if (card && e.sender === card.webContents) pickSuggestion(Number(i), false); });

  // YouTube-Blocker (aus dem Tab-Vorlader)
  ipcMain.on('yt:enabled', (e) => { e.returnValue = config.get().youtubeAdblock !== false; });
  // Pop-up-Schutz: Klicks auf Links merken (synchron, damit es vor dem Öffnen ankommt)
  ipcMain.on('klick:link', (e, href) => {
    const t = tabByWc(e.sender);
    if (t && typeof href === 'string' && href.length < 4000) t.lastLink = { href, at: Date.now() };
    e.returnValue = true;
  });
  ipcMain.on('popup:schutz', (e, href) => {
    const t = tabByWc(e.sender);
    const url = typeof href === 'string' ? href : t ? currentUrl(t) : '';
    e.returnValue = !!(t && config.get().adblock && /^https?:/i.test(url || '') && !siteSetting('popupAllowSites', popups.siteOf(url)));
  });
  ipcMain.on('popup:ohne-klick', (e, url) => {
    const t = tabByWc(e.sender);
    if (t) notePopup(t, String(url || '').slice(0, 2000), 'ohne-klick');
  });

  // Übersetzen: Nachrichten aus dem Tab (nur Hauptseite, keine eingebetteten Rahmen)
  const fromTabMain = (e) => {
    const t = tabByWc(e.sender);
    if (!t || e.sender.isDestroyed()) return null;
    if (e.senderFrame && e.sender.mainFrame && e.senderFrame !== e.sender.mainFrame) return null;
    return t;
  };
  ipcMain.on('uebersetzen:sprache', (e, info) => {
    const t = fromTabMain(e);
    if (!t) return;
    t.pageLang = translate.normalizeLang(info && info.lang);
    if (t.id === activeId) scheduleState();
  });
  ipcMain.on('uebersetzen:stand', (e, info) => {
    const t = fromTabMain(e);
    if (!t || !info) return;
    t.translate = {
      phase: String(info.phase || ''),
      from: translate.normalizeLang(info.from),
      done: Number(info.done) || 0,
      total: Number(info.total) || 0,
      error: info.error ? String(info.error).slice(0, 200) : ''
    };
    if (t.translate.phase === 'gleich') t.translate = { phase: 'gleich', from: t.translate.from, done: 0, total: 0 };
    scheduleState();
  });
  ipcMain.handle('uebersetzen:erkennen', async (e, info) => {
    const t = fromTabMain(e);
    if (!t || !info) return { from: '' };
    const tr = t.translate;
    if (tr && tr.from) return { from: tr.from }; // vom Nutzer gewählt
    try { return await translate.detect(String(info.sample || ''), String(info.lang || '')); } catch { return { from: '' }; }
  });
  ipcMain.handle('uebersetzen:stapel', async (e, req) => {
    const t = fromTabMain(e);
    if (!t || !req || !Array.isArray(req.items)) return { error: 'Nicht erlaubt' };
    const items = req.items.slice(0, 40).map((i) => ({ text: String(i && i.text || '').slice(0, 20000), html: !!(i && i.html) }));
    try {
      const texts = await translate.translate(translate.normalizeLang(req.from), translate.normalizeLang(req.to), items);
      return { texts };
    } catch (err) {
      return { error: String((err && err.message) || err) };
    }
  });

  // Hängt ein YouTube-Video, notiert Katti das in einer kleinen Protokolldatei (hilft bei der Fehlersuche).
  ipcMain.on('yt:stall', (e, info) => {
    const stallTab = tabByWc(e.sender);
    if (!stallTab) return;
    const clean = {};
    const vs = videoStats.get(e.sender.id);
    if (vs) Object.assign(info || {}, { videoOk: vs.ok, videoFehler: vs.bad, videoAbbruch: vs.err, videoLetzter: vs.last });
    for (const [key, value] of Object.entries(info || {})) {
      if (['string', 'number', 'boolean'].includes(typeof value)) clean[key] = typeof value === 'string' ? value.slice(0, 80) : value;
    }
    const line = `${new Date().toISOString()} ${JSON.stringify(clean)}\n`;
    console.log('[Katti] YouTube-Video hängt:', line.trim());
    const file = path.join(app.getPath('userData'), 'katti-youtube-protokoll.txt');
    try {
      if (fs.existsSync(file) && fs.statSync(file).size > 100 * 1024) fs.renameSync(file, file + '.alt');
      fs.appendFileSync(file, line);
    } catch (err) { /* egal */ }
  });
  ipcMain.on('yt:blocked', (e) => {
    if (tabByWc(e.sender) && !e.sender.isDestroyed()) adblock.count(e.sender.id);
    scheduleState();
  });

  ipcMain.handle('page:get-config', (e) => (pageTab(e) ? pageConfig() : null));

  // Verlauf
  const onPage = (channel, handler) => ipcMain.handle(channel, async (e, ...args) => {
    const tab = pageTab(e);
    if (!tab) return null;
    return handler(tab, ...args);
  });
  onPage('page:history-query', (tab, opts) => history.query({
    q: String((opts && opts.q) || '').slice(0, 200),
    before: Number(opts && opts.before) || Infinity,
    limit: Math.min(500, Number(opts && opts.limit) || 200)
  }));
  onPage('page:history-remove', (tab, ids) => history.remove(Array.isArray(ids) ? ids.slice(0, 5000) : []));
  onPage('page:history-clear', (tab, range) => history.clear(['stunde', 'heute', 'alles'].includes(range) ? range : 'stunde'));
  onPage('page:closed-list', () => closedTabs.slice().reverse().map((c, i) => ({ ...c, index: closedTabs.length - 1 - i })));
  onPage('page:closed-restore', (tab, index) => { reopenClosed(Number(index)); return true; });
  onPage('page:open', (tab, url, mode) => {
    const u = String(url || '');
    if (!/^(https?|file):\/\//i.test(u)) return false;
    if (mode === 'hier') loadInTab(tab, u);
    else createTab(u, { user: true, kind: tab.kind });
    return true;
  });

  // Korb & Aufräumen
  onPage('page:korb-list', () => ({ items: tabcare.list(), stats: tabcare.stats(), mood: tabcare.mood(normalTabs().length, budget()) }));
  onPage('page:korb-open', (tab, id) => {
    const item = tabcare.take(id);
    if (item) createTab(item.url, { user: true, title: item.title });
    broadcastConfig();
    scheduleState();
    return !!item;
  });
  onPage('page:korb-remove', (tab, id) => { tabcare.take(id); broadcastConfig(); scheduleState(); return true; });
  onPage('page:korb-clear', () => { tabcare.clearKorb(); broadcastConfig(); scheduleState(); return true; });
  onPage('page:round-start', () => { startRound(); return true; });

  // Erweiterungen
  onPage('page:ext-list', () => ({ installed: extensions.list(), recommended: extensions.RECOMMENDED, status: extensions.status() }));
  onPage('page:ext-install', async (tab, id) => {
    try { await extensions.install(String(id)); return { ok: true, installed: extensions.list() }; }
    catch (err) { return { ok: false, error: String(err.message || err) }; }
  });
  onPage('page:ext-remove', async (tab, id) => {
    try { await extensions.remove(String(id)); return { ok: true, installed: extensions.list() }; }
    catch (err) { return { ok: false, error: String(err.message || err) }; }
  });
  onPage('page:ext-store', () => { createTab(WEBSTORE, { user: true }); return true; });

  // Verbindung
  onPage('page:net-set', async (tab, patch) => {
    const cur = config.get().proxy || {};
    const next = { ...cur };
    if (patch && typeof patch === 'object') {
      if (['direkt', 'proxy'].includes(patch.mode)) next.mode = patch.mode;
      if (['socks5', 'http', 'https'].includes(patch.type)) next.type = patch.type;
      if (typeof patch.host === 'string') next.host = patch.host.trim().replace(/^[a-z0-9]+:\/\//i, '').replace(/\/.*$/, '').slice(0, 200);
      if (patch.port !== undefined) { const port = Number(patch.port); next.port = Number.isInteger(port) && port > 0 && port < 65536 ? port : ''; }
      if (typeof patch.user === 'string') next.user = patch.user.slice(0, 200);
      if (typeof patch.pass === 'string') next.pass = patch.pass ? network.encrypt(patch.pass) : '';
      if (typeof patch.dns === 'string' && network.DNS_PROVIDERS[patch.dns]) {
        if (patch.dns === 'eigener') {
          // Eigener Server: nur übernehmen, wenn er wirklich als DoH-Server antwortet.
          const custom = network.cleanDohUrl(patch.dnsCustom !== undefined ? patch.dnsCustom : config.get().dnsCustom);
          if (!custom) return { ...pageConfig(), dnsError: 'Bitte eine https-Adresse eintragen, z. B. https://dns.beispiel.de/dns-query' };
          const test = await network.testDoh(custom);
          if (!test.ok) return { ...pageConfig(), dnsError: 'Nicht übernommen: ' + test.error };
          config.set({ dns: 'eigener', dnsCustom: custom });
        } else {
          config.set({ dns: patch.dns });
        }
      }
      if (typeof patch.dnsStrict === 'boolean') config.set({ dnsStrict: patch.dnsStrict });
    }
    config.set({ proxy: next });
    network.applyDns();
    await network.applyProxy();
    for (const t of tabs.values()) applyWebRtc(t);
    broadcastConfig();
    scheduleState();
    return pageConfig();
  });
  onPage('page:dns-test', async () => network.testDoh());
  onPage('page:vpn-status', async () => vpn.status());
  onPage('page:default-browser', async (tab, action) => {
    if (action === 'setzen') return defaultBrowser.makeDefault();
    return { isDefault: await defaultBrowser.isDefault() };
  });
  onPage('page:bm-list', async () => bookmarks.list());
  onPage('page:bm-remove', async (tab, id) => { bookmarks.remove(Number(id)); scheduleState(); return bookmarks.list(); });
  onPage('page:bm-sources', async () => bookmarks.sources());
  onPage('page:bm-import', async (tab, id, withHistory) => {
    try {
      const r = bookmarks.importBookmarks(String(id));
      let historyCount = 0;
      let historyError = '';
      if (withHistory) {
        try { historyCount = history.importEntries(bookmarks.readHistory(String(id))); } catch (err) { historyError = String((err && err.message) || err); }
      }
      scheduleState();
      return { bookmarks: r.count, history: historyCount, historyError, items: bookmarks.list() };
    } catch (err) {
      return { error: String((err && err.message) || err) };
    }
  });
  onPage('page:allow-http', async (tab, url, always) => {
    const host = hostOfUrl(url);
    if (!host || !/^http:/i.test(String(url))) return false;
    // Für die ganze Seite samt Unterseiten (z. B. www. oder Weiterleitungen auf andere Subdomains).
    const site = popups.siteOf(host) || host;
    httpAllowed.add(site);
    if (always) config.set({ httpAllowSites: [...new Set([...(config.get().httpAllowSites || []), site])].slice(-300) });
    if (alive(tab)) tab.wc.loadURL(String(url)).catch(() => {});
    return true;
  });
  onPage('page:allow-danger', async (tab, url) => {
    const host = hostOfUrl(url);
    if (!host || !/^https?:/i.test(String(url))) return false;
    dangerAllowed.add(host);
    if (alive(tab)) tab.wc.loadURL(String(url)).catch(() => {});
    return true;
  });
  onPage('page:vpn-add', async (tab, text, fileName) => {
    try {
      const p = vpn.addProfile(String(text || ''), String(fileName || ''));
      onVpnChange();
      return { ok: true, profile: { id: p.id, name: p.name }, status: vpn.status() };
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err), status: vpn.status() };
    }
  });
  onPage('page:vpn-remove', async (tab, id) => { vpn.removeProfile(String(id)); onVpnChange(); return vpn.status(); });
  onPage('page:vpn-select', async (tab, id) => { vpn.selectProfile(String(id)); onVpnChange(); return vpn.status(); });
  onPage('page:vpn-enable', async (tab, on) => {
    try { await vpn.setEnabled(!!on); } catch (err) { return { ...vpn.status(), error: String((err && err.message) || err) }; }
    onVpnChange();
    return vpn.status();
  });
  onPage('page:translate-languages', async () => { try { return await translate.languages(); } catch { return []; } });
  onPage('page:translate-clear', async () => translate.clearStorage());
  onPage('page:ip-check', async (tab, kind) => {
    try { return { ok: true, ...(await network.ipInfo(['tor', 'privat'].includes(kind) ? kind : 'normal')) }; }
    catch (err) { return { ok: false, error: String(err.message || err) }; }
  });
  onPage('page:ton', async (tab, name) => { if (['miau', 'schnurren'].includes(name)) ton(name === 'miau' ? miau() : 'schnurren-lang', true); return true; });
  onPage('page:adblock-site', async (tab, site) => { toggleSiteSetting('adblockOffSites', String(site), false); return pageConfig(); });
  onPage('page:dl-list', async () => dl.list());
  onPage('page:dl-act', async (tab, id, action) => { const r = dl.act(id, String(action), reloadDownload); showHeldBanner(); return { ok: r, list: dl.list() }; });
  onPage('page:dl-clear', async () => { dl.clear(); return dl.list(); });
  onPage('page:dl-folder', async () => { shell.openPath(app.getPath('downloads')); return true; });
  onPage('page:tor-start', () => network.startTor().then(() => network.torState()));
  onPage('page:tor-state', () => network.torState());
  onPage('page:tor-tab', () => { createTab(NEWTAB, { kind: 'tor', user: true }); return true; });
  ipcMain.handle('page:set-config', (e, patch) => {
    if (!pageTab(e)) return null;
    const clean = sanitizePatch(patch);
    if (typeof clean.adblock === 'boolean' && clean.adblock !== config.get().adblock) { setAdblock(clean.adblock).catch(() => {}); }
    const before = config.get().sidebarUrl;
    const ytBefore = config.get().youtubeAdblock !== false;
    if (patch && patch.ruhe && typeof patch.ruhe === 'object') setRuhe(patch.ruhe);
    config.set(clean);
    if (typeof clean.youtubeAdblock === 'boolean' && clean.youtubeAdblock !== ytBefore) reloadYouTubeTabs();
    if (clean.sidebarUrl && clean.sidebarUrl !== before && sidebar) sidebar.webContents.loadURL(clean.sidebarUrl).catch(() => {});
    if (clean.sidebarWidth) layout();
    broadcastConfig();
    scheduleState();
    return pageConfig();
  });
  ipcMain.on('page:navigate', (e, text, engineId) => {
    const tab = pageTab(e);
    if (!tab) return;
    const engine = engineId && search.isEngine(engineId) ? engineId : config.get().searchEngine;
    loadInTab(tab, search.resolveInput(text, engine));
  });
  ipcMain.handle('page:clear-data', async (e) => {
    if (!pageTab(e)) return false;
    const ses = session.defaultSession;
    await ses.clearStorageData();
    await ses.clearCache();
    return true;
  });
  ipcMain.on('page:restart', (e) => { if (pageTab(e)) restartApp(); });
  ipcMain.on('page:update-check', (e) => { if (pageTab(e)) updater.check(); });
  ipcMain.on('page:update-apply', (e) => { if (pageTab(e)) applyUpdate(); });
}

// ── Selbsttest-Zugang ────────────────────────────────────────
function selftestApi() {
  return {
    win: () => win,
    uiHeight: () => uiHeight,
    active,
    normalTabs,
    createTab,
    closeTab,
    activateTab,
    loadInTab,
    runAction,
    roundAction,
    openKattiPage,
    buildState,
    history,
    tabcare,
    network,
    extensions,
    translate,
    startTranslate,
    popups,
    vpn,
    vpnPanel: () => (vpnPanelOpen ? vpnPanel.webContents : null),
    card: () => (cardOpen ? card.webContents : null),
    dl, setRuhe, setAdblock, toggleDownloadStop, pinTab, reorderTab, screenshot, showSource, showTabCard, buildSuggestions,
    order: () => order.slice(),
    speaking: () => speaking.size,
    banner: () => banner,
    menu: (wc, params, tab) => { const real = popupMenu; let got = null; popupMenu = (i) => { got = compact(i); }; try { showContextMenu(wc, params, tab); } finally { popupMenu = real; } return got; },
    tabMenu: (id) => { const real = popupMenu; let got = null; popupMenu = (i) => { got = compact(i); }; try { showTabMenu(id); } finally { popupMenu = real; } return got; },
    openVpnPanel,
    toggleVpn,
    offerVpnFile,
    bannerAction,
    shield,
    bookmarks,
    adblock,
    config,
    saveAll: () => {
      saveWindowState();
      saveSessionNow();
      config.saveNow();
      history.saveNow();
      bookmarks.saveNow();
      tabcare.saveNow();
      network.stopTor();
    }
  };
}

// ── Start ────────────────────────────────────────────────────
async function start() {
  config.load();
  startCookieBanner = config.get().cookieBanner !== false;
  history.load();
  bookmarks.load();
  defaultBrowser.refresh().catch(() => {});
  tabcare.load();
  closedTabs.push(...(config.get().closedTabs || []).filter((c) => c && typeof c.url === 'string').slice(-25));
  Menu.setApplicationMenu(buildAppMenu());
  registerProtocol();

  const ses = session.defaultSession;
  setupSession(ses, 'normal');
  registerIpc();
  network.setProxyOverride(() => vpn.rules());
  adblock.setPreHook(requestGuard);
  adblock.setPausedFor((wcId) => { const t = tabByWcId(wcId); return !!t && siteSetting('adblockOffSites', siteOfTab(t)); });
  initDownloads();
  shield.init().catch(() => {});
  watchVideoRequests(ses);
  const netReady = network.init({
    setupSession,
    onChange: () => { scheduleState(); broadcastConfig(); }
  });

  createWindow();
  if (config.get().sidebarOpen) { sidebarOpen = true; createSidebar(); }
  ensureCard(); // gleich beim Start: Das erste Laden einer Ansicht zieht sonst mitten im Tippen den Fokus weg

  // Werbeblocker kurz abwarten, damit schon die ersten Seiten sauber laden.
  const blockerReady = adblock.init(ses, config.get().adblock, (wcId) => {
    const t = tabByWcId(wcId);
    if (t) t.blocked += 1;
    scheduleState();
  }, { cookieBanner: config.get().cookieBanner !== false }).then(scheduleState);
  // Widevine (Netflix & Co.) wird beim ersten Start im Hintergrund nachgeladen.
  const widevineReady = initWidevine();
  // Erweiterungen laden, bevor die ersten Tabs öffnen.
  translate.init({ registerProtocol, onChange: scheduleState });
  popups.init().catch(() => {});
  const extReady = extensions.init({
    createTab: (details) => {
      const tab = createTab((details && details.url) || NEWTAB, { activate: !details || details.active !== false, user: true });
      return tab ? tab.wc : null;
    },
    selectTab: (wc) => { const t = tabByWc(wc); if (t) activateTab(t.id); },
    // Wird auch gerufen, wenn Electron Tabs beim Beenden zerstört – dann nichts tun.
    removeTab: (wc) => { if (quitting) return; const t = tabByWc(wc); if (t) closeTab(t.id); },
    getWindow: () => win
  }).then(() => { scheduleState(); broadcastConfig(); });
  await Promise.race([
    Promise.all([blockerReady, widevineReady, netReady, extReady]),
    new Promise((r) => setTimeout(r, 4000))
  ]);
  // Ist das VPN an, erst den Tunnel abwarten (höchstens 12 s) – vorher geht ohnehin nichts raus.
  const vpnReady = vpn.init({
    encrypt: network.encrypt,
    decrypt: network.decrypt,
    applyProxy: () => network.applyProxy(),
    ipInfo: () => network.ipInfo('normal'),
    torIp: () => network.torIp(),
    geoFile: () => network.geoFile(),
    onChange: onVpnChange
  });
  if (vpn.status().enabled) await Promise.race([vpnReady, new Promise((r) => setTimeout(r, 12000))]);
  updater.init(() => { scheduleState(); broadcastConfig(); });

  started = true;
  restoreTabs();
  layout();
  scheduleState();
  setInterval(() => { autoPark(); scheduleState(); }, 5 * 60 * 1000);
  setTimeout(autoPark, 60 * 1000);

  if (process.argv.includes('--katti-selbsttest')) {
    require('./selftest').run(selftestApi()).catch((err) => {
      console.error('SELBSTTEST ABSTURZ', err);
      app.exit(1);
    });
  }
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
    for (const u of urlsFromArgs(argv)) createTab(u);
  });

  app.on('open-file', (e, file) => {
    e.preventDefault();
    const url = require('url').pathToFileURL(file).toString();
    if (win && started) createTab(url);
    else pendingUrls.push(url);
  });
  app.on('open-url', (e, url) => {
    e.preventDefault();
    if (win && started) createTab(url);
    else pendingUrls.push(url);
  });

  app.on('web-contents-created', (_e, contents) => {
    contents.on('will-attach-webview', (ev) => ev.preventDefault());
    // Google-Anmeldung: auch das JavaScript der Seite sieht die ehrliche Kennung.
    let honest = false;
    contents.on('did-start-navigation', (details, legacyUrl, legacyInPlace, legacyMainFrame) => {
      const isMain = details && typeof details.isMainFrame === 'boolean' ? details.isMainFrame : legacyMainFrame;
      const same = details && typeof details.isSameDocument === 'boolean' ? details.isSameDocument : legacyInPlace;
      const url = (details && details.url) || legacyUrl || '';
      if (!isMain || same) return;
      const wantHonest = GOOGLE_LOGIN_RE.test(url);
      if (wantHonest !== honest && !contents.isDestroyed()) {
        honest = wantHonest;
        contents.setUserAgent(wantHonest ? HONEST_UA : CLEAN_UA);
      }
    });
  });

  app.on('before-quit', () => {
    quitting = true;
    saveWindowState();
    saveSessionNow();
    config.saveNow();
    history.saveNow();
    bookmarks.saveNow();
    tabcare.saveNow();
    network.stopTor();
    vpn.shutdown();
    dl.saveNow();
  });

  app.on('window-all-closed', () => app.quit());

  app.whenReady().then(start).catch((err) => {
    console.error('[Katti] Start fehlgeschlagen:', err);
    app.quit();
  });
}
