'use strict';
// Läuft in jedem Tab. Nur Katti-eigene Seiten (Startseite, Einstellungen, Fehlerseite)
// bekommen Zugriff auf die Katti-Funktionen – normale Webseiten sehen davon nichts.
const { contextBridge, ipcRenderer, webFrame } = require('electron');

const KATTI_PAGES = ['neuer-tab', 'einstellungen', 'fehler', 'verlauf', 'korb', 'erweiterungen', 'tor'];

if (location.protocol === 'katti:' && KATTI_PAGES.includes(location.hostname)) {
  contextBridge.exposeInMainWorld('katti', {
    getConfig: () => ipcRenderer.invoke('page:get-config'),
    setConfig: (patch) => ipcRenderer.invoke('page:set-config', patch),
    navigate: (text, engineId) => ipcRenderer.send('page:navigate', String(text || ''), engineId ? String(engineId) : ''),
    clearData: () => ipcRenderer.invoke('page:clear-data'),
    restart: () => ipcRenderer.send('page:restart'),
    checkUpdates: () => ipcRenderer.send('page:update-check'),
    applyUpdate: () => ipcRenderer.send('page:update-apply'),
    onConfig: (callback) => ipcRenderer.on('page:config', (_event, cfg) => callback(cfg)),
    history: (opts) => ipcRenderer.invoke('page:history-query', opts || {}),
    historyRemove: (ids) => ipcRenderer.invoke('page:history-remove', ids),
    historyClear: (range) => ipcRenderer.invoke('page:history-clear', range),
    closedTabs: () => ipcRenderer.invoke('page:closed-list'),
    restoreClosed: (index) => ipcRenderer.invoke('page:closed-restore', index),
    open: (url, mode) => ipcRenderer.invoke('page:open', String(url || ''), mode || 'neu'),
    korb: () => ipcRenderer.invoke('page:korb-list'),
    korbOpen: (id) => ipcRenderer.invoke('page:korb-open', id),
    korbRemove: (id) => ipcRenderer.invoke('page:korb-remove', id),
    korbClear: () => ipcRenderer.invoke('page:korb-clear'),
    startRound: () => ipcRenderer.invoke('page:round-start'),
    extensions: () => ipcRenderer.invoke('page:ext-list'),
    installExtension: (id) => ipcRenderer.invoke('page:ext-install', String(id)),
    removeExtension: (id) => ipcRenderer.invoke('page:ext-remove', String(id)),
    openStore: () => ipcRenderer.invoke('page:ext-store'),
    setNetwork: (patch) => ipcRenderer.invoke('page:net-set', patch),
    ipCheck: (kind) => ipcRenderer.invoke('page:ip-check', kind),
    torStart: () => ipcRenderer.invoke('page:tor-start'),
    torState: () => ipcRenderer.invoke('page:tor-state'),
    torTab: () => ipcRenderer.invoke('page:tor-tab')
  });
}

// ─────────────────────────────────────────────────────────────
//  YouTube-Werbeblocker
//  1. Entfernt die Werbe-Daten, bevor der YouTube-Player sie sieht (wie uBlock Origin).
//  2. Rutscht doch eine Werbung durch: stumm, vorspulen, „Überspringen“ klicken.
//  3. Blendet Werbe-Kästen auf Start-, Such- und Videoseiten aus.
// ─────────────────────────────────────────────────────────────

// Läuft in der Welt der Seite – muss vor YouTubes eigenen Skripten starten.
function ytMainWorld(mode) {
  if (window.__kattiYT) return;
  try { Object.defineProperty(window, '__kattiYT', { value: mode || true }); } catch (e) { /* egal */ }

  const AD_KEYS = ['adPlacements', 'adSlots', 'playerAds', 'adBreakHeartbeatParams'];
  const report = () => {
    try { document.dispatchEvent(new CustomEvent('katti-yt-ad')); } catch (e) { /* egal */ }
  };
  const prune = (obj, depth) => {
    if (!obj || typeof obj !== 'object' || depth > 4) return;
    if (Array.isArray(obj)) {
      for (const item of obj) prune(item, depth + 1);
      return;
    }
    let hit = false;
    for (const key of AD_KEYS) {
      if (Object.prototype.hasOwnProperty.call(obj, key)) {
        try { delete obj[key]; hit = true; } catch (e) { /* egal */ }
      }
    }
    if (hit) report();
    if (obj.playerResponse) prune(obj.playerResponse, depth + 1);
  };
  const clean = (obj) => {
    try { prune(obj, 0); } catch (e) { /* nie die Seite kaputtmachen */ }
    return obj;
  };

  JSON.parse = new Proxy(JSON.parse, {
    apply: (target, self, args) => clean(Reflect.apply(target, self, args))
  });
  Response.prototype.json = new Proxy(Response.prototype.json, {
    apply: (target, self, args) => Reflect.apply(target, self, args).then(clean)
  });

  // „var ytInitialPlayerResponse = {…}“ steht direkt im HTML – beim Zuweisen säubern.
  // Nicht löschbar, damit YouTube den Haken nicht einfach entfernen kann.
  for (const name of ['ytInitialPlayerResponse', 'ytInitialData']) {
    let value = clean(window[name]);
    try {
      Object.defineProperty(window, name, {
        configurable: false,
        enumerable: true,
        get: () => value,
        set: (next) => { value = clean(next); }
      });
    } catch (e) { /* egal */ }
  }
}

// Läuft in Kattis eigener, abgeschirmter Welt und arbeitet mit der Seite.
function ytIsolated(send) {
  const CSS = [
    '#masthead-ad', '#player-ads', 'ytd-ad-slot-renderer', 'ytd-in-feed-ad-layout-renderer',
    'ytd-banner-promo-renderer', 'ytd-statement-banner-renderer', 'ytd-promoted-sparkles-web-renderer',
    'ytd-promoted-video-renderer', 'ytd-display-ad-renderer', 'ytd-compact-promoted-video-renderer',
    'ytd-action-companion-ad-renderer', 'ytd-player-legacy-desktop-watch-ads-renderer',
    'ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-ads"]',
    'ytd-rich-item-renderer:has(ytd-ad-slot-renderer)', 'ytd-rich-section-renderer:has(ytd-statement-banner-renderer)',
    'ytd-mealbar-promo-renderer', '.ytp-ad-overlay-container', '.ytp-ad-image-overlay', '.ytp-ad-text-overlay',
    'ad-slot-renderer', 'ytm-promoted-sparkles-web-renderer', 'ytm-companion-ad-renderer',
    'tp-yt-paper-dialog:has(ytd-enforcement-message-view-model)'
  ].join(',\n') + ' { display: none !important; }';

  const SKIP_BUTTONS = [
    '.ytp-ad-skip-button', '.ytp-ad-skip-button-modern', '.ytp-skip-ad-button',
    '.ytp-ad-skip-button-container button', 'button[id^="skip-button"]', '.ytp-ad-overlay-close-button'
  ].join(',');

  let adActive = false;
  let savedMuted = false;
  let savedRate = 1;

  const addStyle = () => {
    if (document.getElementById('katti-yt-style')) return;
    const root = document.head || document.documentElement;
    if (!root) return;
    const style = document.createElement('style');
    style.id = 'katti-yt-style';
    style.textContent = CSS;
    root.appendChild(style);
  };

  const tick = () => {
    addStyle();
    for (const btn of document.querySelectorAll(SKIP_BUTTONS)) {
      try { btn.click(); } catch (e) { /* egal */ }
    }
    const player = document.querySelector('#movie_player, .html5-video-player');
    const video = player ? player.querySelector('video') : null;
    const isAd = !!(player && (player.classList.contains('ad-showing') || player.classList.contains('ad-interrupting')));

    if (isAd && video) {
      if (!adActive) {
        adActive = true;
        savedMuted = video.muted;
        savedRate = video.playbackRate || 1;
        send();
      }
      video.muted = true;
      if (video.playbackRate < 16) video.playbackRate = 16;
      if (Number.isFinite(video.duration) && video.duration > 0 && video.currentTime < video.duration - 0.3) {
        video.currentTime = video.duration - 0.1;
      }
      if (video.paused) { const p = video.play(); if (p && p.catch) p.catch(() => {}); }
    } else if (adActive) {
      adActive = false;
      if (video) {
        video.muted = savedMuted;
        video.playbackRate = savedRate;
      }
    }

    // Hinweis „Werbeblocker sind auf YouTube nicht erlaubt“ wegräumen.
    const warning = document.querySelector('ytd-enforcement-message-view-model');
    if (warning) {
      const dialog = warning.closest('tp-yt-paper-dialog');
      (dialog || warning).remove();
      for (const backdrop of document.querySelectorAll('tp-yt-iron-overlay-backdrop')) backdrop.remove();
      if (video && video.paused) { const p = video.play(); if (p && p.catch) p.catch(() => {}); }
    }
  };

  document.addEventListener('katti-yt-ad', send);
  setInterval(tick, 250);
  document.addEventListener('DOMContentLoaded', tick);
  tick();
}

const YT_HOST = /(^|\.)youtube\.com$/i;
if (location.protocol === 'https:' && YT_HOST.test(location.hostname)) {
  let enabled = true;
  try { enabled = ipcRenderer.sendSync('yt:enabled') !== false; } catch (e) { /* Standard: an */ }
  if (enabled) {
    try {
      if (typeof contextBridge.executeInMainWorld === 'function') {
        contextBridge.executeInMainWorld({ func: ytMainWorld, args: ['executeInMainWorld'] });
      } else {
        webFrame.executeJavaScript('(' + ytMainWorld.toString() + ')("webFrame");');
      }
    } catch (e) {
      try { webFrame.executeJavaScript('(' + ytMainWorld.toString() + ')("webFrame-fallback");'); } catch (e2) { /* egal */ }
    }
    let last = 0;
    ytIsolated(() => {
      const now = Date.now();
      if (now - last < 400) return; // eine Werbung nur einmal zählen
      last = now;
      ipcRenderer.send('yt:blocked');
    });
  }
}
