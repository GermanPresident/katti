'use strict';
// Läuft in jedem Tab. Nur Katti-eigene Seiten (Startseite, Einstellungen, Fehlerseite)
// bekommen Zugriff auf die Katti-Funktionen – normale Webseiten sehen davon nichts.
const { contextBridge, ipcRenderer, webFrame } = require('electron');

const KATTI_PAGES = ['neuer-tab', 'einstellungen', 'fehler', 'verlauf', 'korb', 'erweiterungen', 'tor', 'lesezeichen', 'downloads'];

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
    testDns: () => ipcRenderer.invoke('page:dns-test'),
    translateLanguages: () => ipcRenderer.invoke('page:translate-languages'),
    translateClear: () => ipcRenderer.invoke('page:translate-clear'),
    vpnStatus: () => ipcRenderer.invoke('page:vpn-status'),
    defaultBrowser: (action) => ipcRenderer.invoke('page:default-browser', String(action || '')),
    bookmarks: {
      list: () => ipcRenderer.invoke('page:bm-list'),
      remove: (id) => ipcRenderer.invoke('page:bm-remove', Number(id)),
      sources: () => ipcRenderer.invoke('page:bm-sources'),
      import: (id, withHistory) => ipcRenderer.invoke('page:bm-import', String(id), !!withHistory)
    },
    downloads: {
      list: () => ipcRenderer.invoke('page:dl-list'),
      act: (id, action) => ipcRenderer.invoke('page:dl-act', Number(id), String(action)),
      clear: () => ipcRenderer.invoke('page:dl-clear'),
      folder: () => ipcRenderer.invoke('page:dl-folder'),
      onChange: (fn) => ipcRenderer.on('page:downloads', (_e, list) => fn(list))
    },
    ton: (name) => ipcRenderer.invoke('page:ton', String(name)),
    adblockSiteOn: (site) => ipcRenderer.invoke('page:adblock-site', String(site)),
    allowHttp: (url, always) => ipcRenderer.invoke('page:allow-http', String(url || ''), !!always),
    allowDanger: (url) => ipcRenderer.invoke('page:allow-danger', String(url || '')),
    vpnAdd: (text, fileName) => ipcRenderer.invoke('page:vpn-add', String(text || ''), String(fileName || '')),
    vpnRemove: (id) => ipcRenderer.invoke('page:vpn-remove', String(id)),
    vpnSelect: (id) => ipcRenderer.invoke('page:vpn-select', String(id)),
    vpnEnable: (on) => ipcRenderer.invoke('page:vpn-enable', !!on),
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
  // Nur Antworten anfassen, die wirklich zum Player gehören – alles andere bleibt, wie YouTube es schickt.
  const isPlayer = (o) => 'playabilityStatus' in o || 'streamingData' in o || 'videoDetails' in o;
  const prune = (obj, depth) => {
    if (!obj || typeof obj !== 'object' || depth > 4) return;
    if (Array.isArray(obj)) {
      for (const item of obj) prune(item, depth + 1);
      return;
    }
    if (isPlayer(obj)) {
      // Abspiel-Status merken (z. B. „LOGIN_REQUIRED“): dann gibt es für den Wächter nichts zu retten.
      try {
        const vid = obj.videoDetails && obj.videoDetails.videoId;
        const status = obj.playabilityStatus && obj.playabilityStatus.status;
        if (vid && status) document.documentElement.setAttribute('data-katti-yt-status', vid + ':' + status);
      } catch (e) { /* egal */ }
      let hit = false;
      for (const key of AD_KEYS) {
        if (Object.prototype.hasOwnProperty.call(obj, key)) {
          try { delete obj[key]; hit = true; } catch (e) { /* egal */ }
        }
      }
      if (hit) {
        report();
        try { window.__kattiYTpruned = (window.__kattiYTpruned || 0) + 1; } catch (e) { /* egal */ }
      }
    }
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
  for (const name of ['ytInitialPlayerResponse']) {
    let value = clean(window[name]);
    try {
      Object.defineProperty(window, name, {
        configurable: true,
        enumerable: true,
        get: () => value,
        set: (next) => { value = clean(next); }
      });
    } catch (e) { /* egal */ }
  }
}

// Läuft in Kattis eigener, abgeschirmter Welt und arbeitet mit der Seite.
function ytIsolated(send, onStall) {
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

  // Der große Player auf der Videoseite – nicht die kleinen Vorschau-Player in der Suche.
  const mainPlayer = () => document.querySelector('ytd-watch-flexy #movie_player, ytd-watch-grid #movie_player')
    || document.querySelector('#movie_player, .html5-video-player');

  const tick = () => {
    addStyle();
    for (const btn of document.querySelectorAll(SKIP_BUTTONS)) {
      try { btn.click(); } catch (e) { /* egal */ }
    }
    const player = mainPlayer();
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
      // Nur bei echten, kurzen Werbe-Clips ans Ende springen. Ist die Werbung in den Videostrom
      // eingebaut (dann ist „duration“ das ganze Video), würde ein Sprung das Video selbst beenden.
      if (Number.isFinite(video.duration) && video.duration > 0 && video.duration <= 120 &&
          video.currentTime < video.duration - 0.3) {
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

  // Wächter: Startet ein angeklicktes Video nicht, hilft Katti nach –
  // erst „Abspielen“ drücken, dann die Seite einmal neu laden (dann ohne Kattis Player-Eingriff).
  let watchId = null;
  let watchSince = 0;
  let nudged = false;
  const currentId = () => (location.pathname === '/watch' ? new URLSearchParams(location.search).get('v') : null);
  const visibleError = () => [...document.querySelectorAll('#movie_player .ytp-error, #movie_player .ytp-offline-slate, yt-playability-error-supported-renderers')]
    .some((el) => el.offsetParent !== null || el.getClientRects().length > 0);
  const describe = (player, video) => ({
    readyState: video ? video.readyState : -1,
    networkState: video ? video.networkState : -1,
    currentTime: video ? Math.round(video.currentTime * 10) / 10 : -1,
    paused: video ? video.paused : null,
    hasSource: !!(video && (video.currentSrc || video.srcObject)),
    playerClasses: player ? String(player.className).split(/\s+/).filter((c) => /ad-|playing|paused|unstarted|buffering|ended|error/.test(c)).join(' ') : ''
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && watchSince !== Infinity) watchSince = Date.now(); });
  const watch = () => {
    const id = currentId();
    if (id !== watchId) { watchId = id; watchSince = Date.now(); nudged = false; }
    if (!id || watchSince === Infinity || document.hidden) return;
    const player = mainPlayer();
    const video = player ? player.querySelector('video') : null;
    const running = [...document.querySelectorAll('video')]
      .some((v) => v.currentTime > 0.3 && !v.closest('ytd-video-preview, #inline-preview-player, ytd-miniplayer'));
    if (running || (video && video.currentTime > 0.3)) { watchSince = Infinity; return; } // läuft
    if (adActive || (player && player.classList.contains('ad-showing'))) { watchSince = Date.now(); return; }
    const status = document.documentElement.getAttribute('data-katti-yt-status') || '';
    if (status.startsWith(id + ':') && !status.endsWith(':OK')) { watchSince = Infinity; return; } // YouTube verweigert selbst
    if (visibleError()) { watchSince = Infinity; return; } // Video gesperrt, Premiere o. Ä. – nichts zu retten
    const waited = Date.now() - watchSince;
    // Typischer Hänger: Der Player hat eine Quelle, aber nach Sekunden noch kein einziges Bild.
    const stuck = video && video.readyState === 0 && !!(video.currentSrc || video.srcObject);
    if (waited > 6000 && !nudged) {
      nudged = true;
      onStall({ id, step: 'abspielen', ...describe(player, video) });
      if (video) { const p = video.play(); if (p && p.catch) p.catch(() => {}); }
    }
    if (waited > (stuck ? 7000 : 11000)) {
      watchSince = Infinity;
      let again = false;
      try { again = sessionStorage.getItem('katti-yt-retry') === id; } catch (e) { /* egal */ }
      onStall({ id, step: again ? 'aufgegeben' : 'neu-laden', ...describe(player, video) });
      if (!again) {
        try {
          sessionStorage.setItem('katti-yt-retry', id);
          sessionStorage.setItem('katti-yt-safe', id);
        } catch (e) { /* egal */ }
        location.reload();
      }
    }
  };

  document.addEventListener('katti-yt-ad', send);
  setInterval(() => { tick(); try { watch(); } catch (e) { /* nie die Seite stören */ } }, 250);
  document.addEventListener('DOMContentLoaded', tick);
  tick();
}

const YT_HOST = /(^|\.)youtube\.com$/i;
if (location.protocol === 'https:' && YT_HOST.test(location.hostname)) {
  let enabled = true;
  try { enabled = ipcRenderer.sendSync('yt:enabled') !== false; } catch (e) { /* Standard: an */ }
  // Hing dieses Video eben, lädt Katti es ohne eigenen Player-Eingriff neu (Werbung wird dann nur übersprungen).
  let safe = false;
  try {
    const id = new URLSearchParams(location.search).get('v');
    safe = !!id && sessionStorage.getItem('katti-yt-safe') === id;
    if (safe) sessionStorage.removeItem('katti-yt-safe');
  } catch (e) { /* egal */ }
  if (enabled && !safe) {
    try {
      if (typeof contextBridge.executeInMainWorld === 'function') {
        contextBridge.executeInMainWorld({ func: ytMainWorld, args: ['executeInMainWorld'] });
      } else {
        webFrame.executeJavaScript('(' + ytMainWorld.toString() + ')("webFrame");');
      }
    } catch (e) {
      try { webFrame.executeJavaScript('(' + ytMainWorld.toString() + ')("webFrame-fallback");'); } catch (e2) { /* egal */ }
    }
  }
  if (enabled) {
    let last = 0;
    ytIsolated(() => {
      const now = Date.now();
      if (now - last < 400) return; // eine Werbung nur einmal zählen
      last = now;
      ipcRenderer.send('yt:blocked');
    }, (info) => ipcRenderer.send('yt:stall', { ...info, safe }));
  }
}

// ─────────────────────────────────────────────────────────────
//  Ablenkungs-Stopp: blendet auf YouTube aus, was zum Weiterklicken verführt
//  (Vorschläge, Shorts, Startseite, Endkarten, Autoplay, auf Wunsch Kommentare).
//  Suche, Abos, Playlists und das Video selbst bleiben.
// ─────────────────────────────────────────────────────────────
if (location.protocol === 'https:' && /^(www\.|m\.)?youtube\.com$/i.test(location.hostname)) {
  const HIDE = {
    start: [
      'ytd-browse[page-subtype="home"] ytd-rich-grid-renderer', 'ytd-browse[page-subtype="home"] #header',
      'ytd-guide-entry-renderer:has(a[href^="/feed/trending"])', 'ytd-guide-entry-renderer:has(a[href^="/feed/explore"])'
    ],
    vorschlaege: [
      'ytd-watch-flexy #related', 'ytd-watch-grid #related', 'ytd-watch-next-secondary-results-renderer', 'ytd-watch-metadata + #related'
    ],
    shorts: [
      'ytd-rich-shelf-renderer[is-shorts]', 'ytd-reel-shelf-renderer', 'grid-shelf-view-model:has(ytm-shorts-lockup-view-model)',
      'ytm-shorts-lockup-view-model', 'ytm-shorts-lockup-view-model-v2',
      'ytd-guide-entry-renderer:has(a[title="Shorts"], a[href^="/shorts"])', 'ytd-mini-guide-entry-renderer:has(a[title="Shorts"], a[href^="/shorts"])',
      'ytd-mini-guide-entry-renderer[aria-label="Shorts"]', 'yt-tab-shape[tab-title="Shorts"]',
      ...['ytd-video-renderer', 'ytd-rich-item-renderer', 'ytd-grid-video-renderer', 'ytd-compact-video-renderer', 'yt-lockup-view-model']
        .map((t) => `${t}:has(a[href^="/shorts/"])`)
    ],
    ende: [
      '.ytp-endscreen-content', '.html5-endscreen', '.ytp-ce-element', '.ytp-suggestion-set', '.ytp-pause-overlay',
      '.ytp-fullscreen-grid', '.ytp-autonav-endscreen-countdown-overlay'
    ],
    kommentare: ['ytd-comments', '#comments.ytd-watch-flexy', 'ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-comments-section"]']
  };
  const NOTE = `ytd-browse[page-subtype="home"]::before {
    content: 'Hier ist Ruhe. Such oben, was du wirklich sehen willst.'; display: block; padding: 22vh 24px 0; text-align: center;
    font: 500 20px/1.5 Roboto, Arial, sans-serif; color: var(--yt-spec-text-secondary, #888); }`;
  let set = null;
  let css = '';
  let autoplayDone = '';

  const paint = () => {
    const root = document.head || document.documentElement;
    if (!root) return;
    let style = document.getElementById('katti-ruhe');
    if (!css) { if (style) style.remove(); return; }
    if (!style) { style = document.createElement('style'); style.id = 'katti-ruhe'; root.appendChild(style); }
    if (style.textContent !== css) style.textContent = css;
  };
  const use = (next) => {
    set = next && next.an ? next : null;
    css = '';
    if (set) {
      const list = Object.keys(HIDE).filter((k) => set[k]).flatMap((k) => HIDE[k]);
      // Jede Regel einzeln: kennt YouTube eine nicht mehr, gelten die anderen weiter.
      css = list.map((s) => `${s} { display: none !important; }`).join('\n') + (set.start ? '\n' + NOTE : '');
    }
    autoplayDone = '';
    paint();
  };
  const check = () => {
    paint();
    if (!set) return;
    // Shorts als normales Video öffnen, ohne das endlose Weiterwischen.
    const short = /^\/shorts\/([\w-]{5,20})/.exec(location.pathname);
    if (set.shorts && short) { location.replace('/watch?v=' + short[1]); return; }
    if (set.autoplay && location.pathname === '/watch' && autoplayDone !== location.search) {
      const button = document.querySelector('.ytp-autonav-toggle-button');
      if (button) {
        autoplayDone = location.search; // nur einmal pro Video, danach entscheidest du
        if (button.getAttribute('aria-checked') === 'true') button.click();
      }
    }
  };
  try { use(ipcRenderer.sendSync('ruhe:stand')); } catch (e) { /* dann eben ohne */ }
  ipcRenderer.on('ruhe:stand', (_e, next) => use(next));
  new MutationObserver((_m, o) => { if (document.documentElement) { paint(); o.disconnect(); } }).observe(document, { childList: true });
  document.addEventListener('DOMContentLoaded', check);
  setInterval(check, 400);
}

// ─────────────────────────────────────────────────────────────
//  Seite übersetzen (Kattis Übersetzer läuft lokal, siehe translate.js)
//  Übersetzt Textabschnitte. Links, Knöpfe, Bilder und alle anderen Elemente bleiben
//  dieselben Elemente – nur der Text dazwischen wird ersetzt. So funktionieren Seiten weiter.
// ─────────────────────────────────────────────────────────────
if (/^(https?|file):$/.test(location.protocol)) {
  const SKIP = new Set(['script', 'style', 'noscript', 'template', 'code', 'pre', 'textarea', 'input', 'select',
    'option', 'svg', 'math', 'canvas', 'iframe', 'object', 'embed', 'video', 'audio', 'kbd', 'samp', 'var', 'head', 'title']);
  // Elemente, die mitten im Satz stehen dürfen.
  const PHRASING = new Set(['a', 'abbr', 'b', 'bdi', 'bdo', 'br', 'cite', 'data', 'dfn', 'em', 'font', 'i', 'ins',
    'del', 'mark', 'q', 's', 'small', 'span', 'strong', 'sub', 'sup', 'time', 'u', 'wbr', 'big', 'tt', 'img']);
  const VOID = new Set(['br', 'wbr', 'img']);
  const LETTER = /\p{L}/u;

  const skipCache = new WeakMap();
  const skipped = (el) => {
    if (!el) return true;
    if (skipCache.has(el)) return skipCache.get(el);
    let result = false;
    if (SKIP.has(el.localName) || el.isContentEditable || el.getAttribute('translate') === 'no' ||
        (el.classList && el.classList.contains('notranslate'))) result = true;
    else if (el.parentElement) result = skipped(el.parentElement);
    skipCache.set(el, result);
    return result;
  };

  const ours = new WeakSet(); // Textknoten, die Katti schon übersetzt hat
  // Ein Element zählt als „im Satz“, wenn es selbst und alles darin nur Text-Auszeichnung ist.
  const phrasing = (el) => {
    if (!PHRASING.has(el.localName) || skipped(el)) return false;
    for (const d of el.getElementsByTagName('*')) if (!PHRASING.has(d.localName)) return false;
    return true;
  };
  const inRun = (n) => (n.nodeType === 3 ? !ours.has(n) : n.nodeType === 1 && phrasing(n));

  // Abschnitt = Folge von Text und Satz-Elementen zwischen zwei „festen“ Elementen.
  function unitOf(textNode) {
    let top = textNode;
    while (top.parentElement && top.parentElement !== document.body && phrasing(top.parentElement)) top = top.parentElement;
    const parent = top.parentNode;
    if (!parent) return null;
    let first = top;
    while (first.previousSibling && inRun(first.previousSibling)) first = first.previousSibling;
    const nodes = [];
    for (let n = first; n && inRun(n); n = n.nextSibling) nodes.push(n);
    return nodes.length ? { parent, nodes } : null;
  }

  function collect(roots) {
    const list = (Array.isArray(roots) ? roots : [roots]).filter((r) => r && r.isConnected);
    // Nur die äußersten Bereiche durchsuchen.
    const tops = list.filter((r) => !list.some((o) => o !== r && o.contains(r)));
    const units = [];
    const claimed = new WeakSet();
    for (const root of tops) collectInto(root, units, claimed);
    return units;
  }

  function collectInto(root, units, claimed) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (LETTER.test(n.nodeValue) && !ours.has(n) && !skipped(n.parentElement)
        ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT)
    });
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (claimed.has(n)) continue;
      const u = unitOf(n);
      if (!u) continue;
      for (const m of u.nodes) {
        claimed.add(m);
        if (m.nodeType === 1) {
          const inner = document.createTreeWalker(m, NodeFilter.SHOW_TEXT);
          for (let t = inner.nextNode(); t; t = inner.nextNode()) claimed.add(t);
        }
      }
      units.push(u);
    }
  }

  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  // Abschnitt als HTML, jedes Element mit einer Nummer, damit es nachher wiedergefunden wird.
  function serialize(unit) {
    const ids = [];
    const walk = (list) => {
      let html = '';
      for (const n of list) {
        if (n.nodeType === 3) { html += esc(n.nodeValue); continue; }
        if (n.nodeType !== 1) continue;
        const id = ids.push(n) - 1;
        const tag = n.localName;
        if (VOID.has(tag)) html += `<${tag} data-kt="${id}">`;
        else html += `<${tag} data-kt="${id}">${walk([...n.childNodes])}</${tag}>`;
      }
      return html;
    };
    return { html: walk(unit.nodes), ids };
  }

  // Übersetzung einsetzen: vorhandene Elemente wiederverwenden, nur Text neu anlegen.
  function apply(unit, ids, translated) {
    const { parent, nodes } = unit;
    if (!nodes.every((n) => n.parentNode === parent)) return; // Seite hat sich inzwischen geändert
    const doc = new DOMParser().parseFromString('<body>' + translated + '</body>', 'text/html');
    const used = new Set();
    const build = (source) => {
      const out = [];
      for (const n of source.childNodes) {
        if (n.nodeType === 3) {
          const t = document.createTextNode(n.nodeValue);
          ours.add(t);
          out.push(t);
        } else if (n.nodeType === 1) {
          const orig = ids[Number(n.getAttribute('data-kt'))];
          if (orig && !used.has(orig)) {
            used.add(orig);
            if (!VOID.has(orig.localName)) orig.replaceChildren(...build(n));
            out.push(orig);
          } else if (n.textContent) {
            const t = document.createTextNode(n.textContent);
            ours.add(t);
            out.push(t);
          }
        }
      }
      return out;
    };
    const fresh = build(doc.body);
    // Was die Übersetzung verschluckt hat (z. B. ein Bild), hinten wieder anhängen.
    for (const n of nodes) if (n.nodeType === 1 && !used.has(n)) fresh.push(n);
    const anchor = document.createTextNode('');
    parent.insertBefore(anchor, nodes[0]);
    for (const n of nodes) if (!used.has(n) && n.parentNode === parent) n.remove();
    const frag = document.createDocumentFragment();
    frag.append(...fresh);
    parent.insertBefore(frag, anchor);
    anchor.remove();
  }

  let job = null; // { from, to, queue, total, doneCount, running, observer }

  const report = (extra) => {
    if (!job) return;
    ipcRenderer.send('uebersetzen:stand', { from: job.from, to: job.to, done: job.doneCount, total: job.total, ...extra });
  };

  // Sichtbares zuerst.
  function byDistance(units) {
    const h = window.innerHeight || 800;
    const range = document.createRange();
    return units
      .map((u) => {
        let d = 1e9;
        try {
          range.setStartBefore(u.nodes[0]);
          range.setEndAfter(u.nodes[u.nodes.length - 1]);
          const r = range.getBoundingClientRect();
          if (r.width || r.height) d = r.bottom < 0 ? -r.bottom + h : r.top > h ? r.top - h : 0;
        } catch (e) { /* egal */ }
        return { u, d };
      })
      .sort((a, b) => a.d - b.d)
      .map((x) => x.u);
  }

  async function runQueue() {
    if (!job || job.running) return;
    const current = job;
    current.running = true;
    try {
      while (current === job && current.queue.length) {
        const batch = [];
        let chars = 0;
        while (current.queue.length && batch.length < 24 && chars < 5000) {
          const u = current.queue.shift();
          if (!u.nodes.every((n) => n.isConnected && n.parentNode === u.parent)) { current.doneCount++; continue; }
          const s = serialize(u);
          chars += s.html.length;
          batch.push({ u, ...s });
        }
        if (!batch.length) continue;
        const res = await ipcRenderer.invoke('uebersetzen:stapel', {
          from: current.from, to: current.to, items: batch.map((b) => ({ text: b.html, html: true }))
        });
        if (current !== job) return;
        if (!res || res.error) throw new Error((res && res.error) || 'Übersetzung fehlgeschlagen');
        batch.forEach((b, i) => {
          try { if (typeof res.texts[i] === 'string') apply(b.u, b.ids, res.texts[i]); } catch (e) { /* diesen Abschnitt lassen */ }
          current.doneCount++;
        });
        if (current.observer) current.observer.takeRecords(); // eigene Änderungen nicht erneut übersetzen
        report({ phase: 'arbeitet' });
      }
      if (current === job) report({ phase: 'fertig' });
    } catch (err) {
      if (current === job) report({ phase: 'fehler', error: String((err && err.message) || err) });
    } finally {
      current.running = false;
    }
  }

  function enqueue(units) {
    if (!job || !units.length) return;
    job.total += units.length;
    job.queue.push(...byDistance(units));
    report({ phase: 'arbeitet' });
    runQueue();
  }

  function sample() {
    const parts = [];
    let len = 0;
    for (const u of collect(document.body)) {
      const t = u.nodes.map((n) => n.textContent).join('').replace(/\s+/g, ' ').trim();
      if (t.length < 20) continue;
      parts.push(t);
      len += t.length;
      if (len > 3000) break;
    }
    return parts.join('\n').slice(0, 4000);
  }

  async function start({ to, from }) {
    if (job || !document.body) return;
    job = { from: '', to, queue: [], total: 0, doneCount: 0, running: false, observer: null };
    report({ phase: 'erkennen' });
    let source = from;
    if (!source) {
      const res = await ipcRenderer.invoke('uebersetzen:erkennen', { sample: sample(), lang: document.documentElement.lang || '' });
      source = res && res.from;
    }
    if (!source) { report({ phase: 'fehler', error: 'Sprache der Seite nicht erkannt' }); job = null; return; }
    job.from = source;
    if (source === to) { report({ phase: 'gleich' }); job = null; return; }
    document.documentElement.setAttribute('data-katti-uebersetzt', to);
    report({ phase: 'arbeitet' });
    enqueue(collect(document.body));
    // Nachgeladene Inhalte (Kommentare, endloses Scrollen …) gleich mitübersetzen.
    let timer = null;
    const roots = new Set();
    job.observer = new MutationObserver((records) => {
      for (const r of records) {
        if (r.type === 'characterData') {
          if (ours.has(r.target)) ours.delete(r.target); // Seite hat Text geändert
          if (r.target.parentNode) roots.add(r.target.parentNode);
        } else if (r.addedNodes.length) {
          roots.add(r.target);
        }
      }
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!job) return;
        const list = [...roots].filter((n) => n.nodeType === 1 && !skipped(n));
        roots.clear();
        enqueue(collect(list));
      }, 700);
    });
    job.observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  ipcRenderer.on('katti:uebersetzen', (_e, opts) => { start(opts || {}).catch(() => {}); });

  // Sprache der Seite melden (für den Übersetzen-Knopf).
  const tellLang = () => {
    try { ipcRenderer.send('uebersetzen:sprache', { lang: document.documentElement.lang || '' }); } catch (e) { /* egal */ }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', tellLang, { once: true });
  else tellLang();
}

// ─────────────────────────────────────────────────────────────
//  Pop-up-Schutz (Gegenstück in main.js und popups.js)
// ─────────────────────────────────────────────────────────────
if (/^https?:$/.test(location.protocol)) {
  let protect = false;
  try { protect = ipcRenderer.sendSync('popup:schutz', location.href) === true; } catch (e) { protect = false; }

  // Merken, welchen Link du wirklich angeklickt hast – nur der darf beim strengen Schutz aufgehen.
  const linkClick = (e) => {
    const path = typeof e.composedPath === 'function' ? e.composedPath() : [e.target];
    for (const el of path) {
      if (el && el.tagName === 'A' && el.href) {
        try { ipcRenderer.sendSync('klick:link', String(el.href)); } catch (err) { /* egal */ }
        return;
      }
    }
  };
  window.addEventListener('click', linkClick, true);
  window.addEventListener('auxclick', linkClick, true);

  // Fenster, die ohne Klick aufgehen wollen (z. B. per Zeitschalter), blockiert Katti – wie Chrome.
  if (protect) {
    const noClickPopups = () => {
      if (window.__kattiPopup) return;
      try { Object.defineProperty(window, '__kattiPopup', { value: true }); } catch (e) { /* egal */ }
      const original = window.open;
      const open = function open(...args) {
        try {
          if (navigator.userActivation && !navigator.userActivation.isActive) {
            document.documentElement.setAttribute('data-katti-popup', String(args[0] || ''));
            document.dispatchEvent(new Event('katti-popup-ohne-klick'));
            return null;
          }
        } catch (e) { /* im Zweifel normal öffnen */ }
        return original.apply(this, args);
      };
      try { Object.defineProperty(open, 'toString', { value: () => 'function open() { [native code] }' }); } catch (e) { /* egal */ }
      window.open = open;
    };
    try {
      if (typeof contextBridge.executeInMainWorld === 'function') contextBridge.executeInMainWorld({ func: noClickPopups });
      else webFrame.executeJavaScript('(' + noClickPopups.toString() + ')();');
    } catch (e) { /* egal */ }
    document.addEventListener('katti-popup-ohne-klick', () => {
      const url = document.documentElement.getAttribute('data-katti-popup') || '';
      document.documentElement.removeAttribute('data-katti-popup');
      ipcRenderer.send('popup:ohne-klick', url);
    });
  }
}
