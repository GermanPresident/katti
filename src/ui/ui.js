'use strict';
/* Katti-Leiste: Tabs, Adressleiste, Such-Umschalter, Suche auf der Seite. */
(() => {
  const api = window.kattiUI;
  const $ = (sel) => document.querySelector(sel);

  const ICONS = {
    back: '<path d="M15 18l-6-6 6-6"/>',
    forward: '<path d="M9 18l6-6-6-6"/>',
    reload: '<path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v5h-5"/>',
    stop: '<path d="M6 6l12 12M18 6L6 18"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    star: '<path d="M12 3.6l2.55 5.2 5.75.83-4.16 4.05.98 5.72L12 16.7l-5.12 2.7.98-5.72L3.7 9.63l5.75-.83z"/>',
    shield: '<path d="M12 3l7.5 3v5.6c0 4.5-3.1 8.2-7.5 9.6-4.4-1.4-7.5-5.1-7.5-9.6V6z"/>',
    shieldOff: '<path d="M12 3l7.5 3v5.6c0 4.5-3.1 8.2-7.5 9.6-4.4-1.4-7.5-5.1-7.5-9.6V6z"/><path d="M4 4l16 16"/>',
    spark: '<path d="M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9z"/><path d="M18.5 15.5l.6 1.6 1.6.6-1.6.6-.6 1.6-.6-1.6-1.6-.6 1.6-.6z"/>',
    dots: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
    lock: '<rect x="5.5" y="10.5" width="13" height="9.5" rx="2.2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
    warn: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17.2v.1"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
    file: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/>',
    globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 2.5 14.4 0 17M12 3.5c-2.5 2.6-2.5 14.4 0 17"/>',
    download: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 20h14"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    speaker: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M15.5 9a4.5 4.5 0 0 1 0 6"/>',
    speakerOff: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M16 10l4 4M20 10l-4 4"/>',
    up: '<path d="M6 15l6-6 6 6"/>',
    upgrade: '<path d="M12 18V5M6.5 10.5L12 5l5.5 5.5"/><path d="M6 21h12"/>',
    down: '<path d="M6 9l6 6 6-6"/>'
  };
  const CAT = '<svg viewBox="0 0 64 64" style="width:16px;height:16px"><path fill="#ff9a3c" d="M13.5 27.5 11.2 8.6c-.3-2.4 2.2-4 4.2-2.7l11.4 7.6a20 20 0 0 1 10.4 0l11.4-7.6c2-1.3 4.5.3 4.2 2.7l-2.3 18.9A21 21 0 0 1 54 38c0 11.6-9.8 19-22 19s-22-7.4-22-19a21 21 0 0 1 3.5-10.5z"/></svg>';

  const icon = (name, extra = '') => `<svg viewBox="0 0 24 24" ${extra}>${ICONS[name]}</svg>`;

  // Statische Knöpfe bestücken
  $('#newtab').innerHTML = icon('plus');
  $('#back').innerHTML = icon('back');
  $('#forward').innerHTML = icon('forward');
  $('#reload').innerHTML = icon('reload');
  $('#star').innerHTML = icon('star');
  $('#shield .ico').innerHTML = icon('shield');
  $('#ki .ico').innerHTML = icon('spark');
  $('#menu').innerHTML = icon('dots');
  $('.find-ico').innerHTML = icon('search');
  $('#findprev').innerHTML = icon('up');
  $('#findnext').innerHTML = icon('down');
  $('#findclose').innerHTML = icon('close');

  let state = null;
  let addressDirty = false;
  let selectOnMouseUp = false;
  let currentDownload = null;
  let downloadHideTimer = null;

  // ── Höhe an den Hauptprozess melden ───────────
  const chrome = $('#chrome');
  const reportHeight = () => api.setHeight(Math.ceil(chrome.getBoundingClientRect().height));
  new ResizeObserver(reportHeight).observe(chrome);

  // ── Tabs ──────────────────────────────────────
  const tabEls = new Map();
  const tabsBox = $('#tabs');

  function createTabEl(id) {
    const el = document.createElement('div');
    el.className = 'tab';
    el.setAttribute('role', 'tab');
    el.dataset.id = id;
    el.innerHTML = '<span class="tab-icon"></span><span class="tab-title"></span>' +
      `<button class="tab-btn tab-audio" hidden title="Stumm schalten"></button>` +
      `<button class="tab-btn tab-close" title="Tab schließen (Strg+W)">${icon('close')}</button>`;
    el.addEventListener('mousedown', (e) => {
      if (e.button === 1) e.preventDefault();
      if (e.button !== 0 || e.target.closest('.tab-btn')) return;
      api.activate(id);
    });
    el.addEventListener('auxclick', (e) => { if (e.button === 1) api.closeTab(id); });
    el.addEventListener('contextmenu', (e) => { e.preventDefault(); api.tabMenu(id); });
    el.querySelector('.tab-close').addEventListener('click', (e) => { e.stopPropagation(); api.closeTab(id); });
    el.querySelector('.tab-audio').addEventListener('click', (e) => { e.stopPropagation(); api.mute(id); });
    return el;
  }

  function setTabIcon(el, t) {
    const box = el.querySelector('.tab-icon');
    const key = t.loading ? 'loading' : (t.favicon ? 'img:' + t.favicon : 'letter:' + (t.title || '?')[0]);
    if (box.dataset.key === key) return;
    box.dataset.key = key;
    box.textContent = '';
    if (t.loading) {
      const s = document.createElement('span');
      s.className = 'spinner';
      box.appendChild(s);
    } else if (t.favicon) {
      const img = document.createElement('img');
      img.alt = '';
      img.src = t.favicon;
      img.addEventListener('error', () => {
        box.dataset.key = '';
        box.innerHTML = '';
        const l = document.createElement('span');
        l.className = 'letter';
        l.textContent = (t.title || '?').trim().charAt(0).toUpperCase() || '?';
        box.appendChild(l);
      });
      box.appendChild(img);
    } else {
      const l = document.createElement('span');
      l.className = 'letter';
      l.textContent = (t.title || '?').trim().charAt(0).toUpperCase() || '?';
      box.appendChild(l);
    }
  }

  function renderTabs(s) {
    const ids = new Set(s.tabs.map((t) => t.id));
    for (const [id, el] of tabEls) {
      if (!ids.has(id)) { el.remove(); tabEls.delete(id); }
    }
    const activeIndex = s.tabs.findIndex((t) => t.id === s.activeId);
    s.tabs.forEach((t, i) => {
      let el = tabEls.get(t.id);
      if (!el) { el = createTabEl(t.id); tabEls.set(t.id, el); }
      el.classList.toggle('active', t.id === s.activeId);
      el.classList.toggle('before-active', i === activeIndex - 1);
      el.setAttribute('aria-selected', t.id === s.activeId ? 'true' : 'false');
      el.title = t.title;
      const titleEl = el.querySelector('.tab-title');
      if (titleEl.textContent !== t.title) titleEl.textContent = t.title;
      setTabIcon(el, t);
      const audio = el.querySelector('.tab-audio');
      const showAudio = t.audible || t.muted;
      audio.hidden = !showAudio;
      if (showAudio) {
        const name = t.muted ? 'speakerOff' : 'speaker';
        if (audio.dataset.icon !== name) { audio.innerHTML = icon(name); audio.dataset.icon = name; }
        audio.classList.toggle('muted', t.muted);
        audio.title = t.muted ? 'Ton wieder an' : 'Stumm schalten';
      }
      if (tabsBox.children[i] !== el) tabsBox.insertBefore(el, tabsBox.children[i] || null);
    });
  }

  // ── Adressleiste ──────────────────────────────
  const address = $('#address');
  const siteIcon = $('#siteicon');

  function setAddress(force) {
    if (!state || !state.active) { address.value = ''; return; }
    if (!force && document.activeElement === address && addressDirty) return;
    if (address.value !== state.active.url) address.value = state.active.url;
  }

  function renderSiteIcon(a) {
    const kind = a ? (a.isNewTab ? 'new' : a.kind) : 'new';
    if (siteIcon.dataset.kind === kind) return;
    siteIcon.dataset.kind = kind;
    siteIcon.className = kind;
    siteIcon.title = { secure: 'Sichere Verbindung', insecure: 'Keine sichere Verbindung', katti: 'Katti-Seite', file: 'Datei auf deinem Computer' }[kind] || '';
    siteIcon.innerHTML = kind === 'secure' ? icon('lock') : kind === 'insecure' ? icon('warn')
      : kind === 'katti' ? CAT : kind === 'file' ? icon('file') : kind === 'other' ? icon('globe') : icon('search');
  }

  $('#addressform').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = address.value.trim();
    if (!text) return;
    addressDirty = false;
    api.navigate(text);
  });
  address.addEventListener('input', () => { addressDirty = true; });
  address.addEventListener('mousedown', () => { selectOnMouseUp = document.activeElement !== address; });
  address.addEventListener('mouseup', (e) => {
    if (selectOnMouseUp && address.selectionStart === address.selectionEnd) { e.preventDefault(); address.select(); }
    selectOnMouseUp = false;
  });
  address.addEventListener('focus', () => { if (!selectOnMouseUp) address.select(); });
  address.addEventListener('blur', () => { addressDirty = false; setAddress(true); });
  address.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (addressDirty) { addressDirty = false; setAddress(true); address.select(); }
      else { address.blur(); api.focusPage(); }
    }
  });

  // ── Knöpfe ────────────────────────────────────
  $('#newtab').addEventListener('click', () => api.newTab());
  $('#back').addEventListener('click', () => api.back());
  $('#forward').addEventListener('click', () => api.forward());
  $('#reload').addEventListener('click', () => (state && state.active && state.active.loading ? api.stop() : api.reload()));
  $('#star').addEventListener('click', () => api.star());
  $('#zoom').addEventListener('click', () => api.zoomReset());
  $('#ki').addEventListener('click', () => api.toggleSidebar());
  $('#shield').addEventListener('click', (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    api.adblockMenu(r.left, r.bottom + 4);
  });
  $('#menu').addEventListener('click', (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    api.menu(r.right - 240, r.bottom + 4);
  });

  // ── Such-Umschalter ───────────────────────────
  function renderSearchBar(s) {
    const bar = $('#searchbar');
    const info = s.active && s.active.search;
    if (!info) { bar.hidden = true; bar.dataset.key = ''; return; }
    const key = info.engineId + '|' + info.query + '|' + s.engines.map((e) => e.id).join(',');
    if (bar.dataset.key === key && !bar.hidden) return;
    bar.dataset.key = key;
    const label = $('#searchlabel');
    label.innerHTML = '';
    label.append('„');
    const b = document.createElement('b');
    b.textContent = info.query;
    label.append(b, '“ auch suchen bei:');
    label.title = info.query;
    const box = $('#enginechips');
    box.innerHTML = '';
    for (const eng of s.engines) {
      const btn = document.createElement('button');
      btn.className = 'chip' + (eng.id === info.engineId ? ' active' : '');
      btn.textContent = eng.name;
      btn.title = eng.id === info.engineId ? 'Hier bist du gerade' : `„${info.query}“ bei ${eng.name} suchen`;
      btn.addEventListener('click', () => { if (eng.id !== info.engineId) api.switchEngine(eng.id, info.query); });
      box.appendChild(btn);
    }
    bar.hidden = false;
  }

  // ── Suche auf der Seite ───────────────────────
  const findbar = $('#findbar');
  const findInput = $('#findinput');
  const findCount = $('#findcount');

  function openFind() {
    findbar.hidden = false;
    findInput.focus();
    findInput.select();
    if (findInput.value) api.find(findInput.value, true, true);
  }
  function closeFind() {
    if (findbar.hidden) return;
    findbar.hidden = true;
    findCount.textContent = '';
    findInput.classList.remove('nomatch');
    api.findStop();
  }
  findInput.addEventListener('input', () => {
    if (!findInput.value) { findCount.textContent = ''; findInput.classList.remove('nomatch'); }
    api.find(findInput.value, true, true);
  });
  findInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); if (findInput.value) api.find(findInput.value, !e.shiftKey, false); }
    if (e.key === 'Escape') { e.preventDefault(); closeFind(); }
  });
  $('#findnext').addEventListener('click', () => findInput.value && api.find(findInput.value, true, false));
  $('#findprev').addEventListener('click', () => findInput.value && api.find(findInput.value, false, false));
  $('#findclose').addEventListener('click', closeFind);

  api.onFindOpen(openFind);
  api.onFindResult((r) => {
    if (!findInput.value) { findCount.textContent = ''; return; }
    findCount.textContent = r.total ? `${r.active} von ${r.total}` : 'Keine Treffer';
    findInput.classList.toggle('nomatch', !r.total);
  });

  // ── Downloads ─────────────────────────────────
  const dl = $('#download');
  function fmtSize(n) {
    if (!n) return '';
    if (n > 1e9) return (n / 1e9).toFixed(1).replace('.', ',') + ' GB';
    if (n > 1e6) return (n / 1e6).toFixed(1).replace('.', ',') + ' MB';
    return Math.max(1, Math.round(n / 1e3)) + ' KB';
  }
  api.onDownload((d) => {
    currentDownload = d;
    clearTimeout(downloadHideTimer);
    dl.hidden = false;
    dl.className = 'pill download';
    let text;
    if (d.state === 'completed') {
      dl.classList.add('done');
      dl.innerHTML = icon('check');
      text = d.name;
      dl.title = 'Fertig – klicken zeigt die Datei im Ordner';
      downloadHideTimer = setTimeout(() => { dl.hidden = true; }, 15000);
    } else if (d.state === 'progressing') {
      dl.innerHTML = icon('download');
      const pct = d.total ? Math.floor((d.received / d.total) * 100) + ' %' : fmtSize(d.received);
      text = `${d.name} · ${pct}`;
      dl.title = 'Lädt herunter – klicken bricht ab';
    } else {
      dl.classList.add('failed');
      dl.innerHTML = icon('close');
      text = d.state === 'cancelled' ? 'Abgebrochen' : 'Download fehlgeschlagen';
      dl.title = d.name;
      downloadHideTimer = setTimeout(() => { dl.hidden = true; }, 6000);
    }
    const span = document.createElement('span');
    span.className = 'name';
    span.textContent = text;
    dl.appendChild(span);
  });
  dl.addEventListener('click', () => { if (currentDownload) api.openDownload(currentDownload.id); });

  // ── Gesamtzustand ─────────────────────────────
  function render(s) {
    state = s;
    document.body.classList.toggle('mac', s.platform === 'darwin');
    document.body.classList.toggle('win', s.platform === 'win32');
    document.body.classList.toggle('linux', s.platform === 'linux');
    document.body.classList.toggle('fullscreen', !!s.fullscreen);
    renderTabs(s);

    const a = s.active;
    $('#back').disabled = !(a && a.canGoBack);
    $('#forward').disabled = !(a && a.canGoForward);
    const reload = $('#reload');
    const loading = !!(a && a.loading);
    if (reload.dataset.mode !== String(loading)) {
      reload.dataset.mode = String(loading);
      reload.innerHTML = icon(loading ? 'stop' : 'reload');
      reload.title = loading ? 'Laden stoppen (Esc)' : 'Neu laden (F5)';
    }
    $('#progress').classList.toggle('on', loading);

    setAddress(false);
    renderSiteIcon(a);

    const star = $('#star');
    star.hidden = !(a && /^https?:/i.test(a.url));
    star.classList.toggle('active', !!(a && a.starred));
    star.title = a && a.starred ? 'Aus Schnellzugriffen entfernen' : 'Zu Schnellzugriffen (Strg+D)';

    const zoomBtn = $('#zoom');
    zoomBtn.hidden = !(a && a.zoom !== 100);
    if (a) zoomBtn.textContent = a.zoom + ' %';

    const shield = $('#shield');
    const ab = s.adblock || {};
    shield.classList.toggle('on', !!ab.enabled);
    shield.classList.toggle('off', !ab.enabled);
    const shieldIcon = ab.enabled ? 'shield' : 'shieldOff';
    if (shield.dataset.icon !== shieldIcon) { shield.querySelector('.ico').innerHTML = icon(shieldIcon); shield.dataset.icon = shieldIcon; }
    $('#blocked').textContent = ab.enabled && a && a.blocked ? (a.blocked > 999 ? '999+' : String(a.blocked)) : '';
    shield.title = ab.enabled
      ? `Werbeblocker an – ${a ? a.blocked : 0} auf dieser Seite, ${ab.total || 0} seit dem Start`
      : 'Werbeblocker aus';

    $('#ki').classList.toggle('active', !!s.sidebarOpen);
    renderUpdate(s.update);
    renderSearchBar(s);
  }

  // ── Update-Hinweis ────────────────────────────
  const updBtn = $('#update');
  function renderUpdate(u) {
    const st = u && u.state;
    let text = '';
    let cls = 'pill update';
    let title = '';
    if (st === 'bereit') {
      text = 'Update bereit – neu starten';
      cls += ' ready';
      title = `Katti ${u.version || ''} ist heruntergeladen. Klick startet Katti neu, deine Tabs bleiben offen.`;
    } else if (st === 'laedt') {
      text = `Update lädt … ${u.percent || 0} %`;
      cls += ' busy';
      title = 'Läuft im Hintergrund – wird sonst beim Beenden installiert.';
    } else if (st === 'verfuegbar') {
      text = `Katti ${u.version || ''} herunterladen`;
      title = 'Neue Version mit Sicherheits-Updates';
    }
    updBtn.hidden = !text;
    if (!text) return;
    const key = cls + '|' + text;
    if (updBtn.dataset.key === key) return;
    updBtn.dataset.key = key;
    updBtn.className = cls;
    updBtn.title = title;
    updBtn.innerHTML = icon('upgrade');
    const span = document.createElement('span');
    span.textContent = text;
    updBtn.appendChild(span);
  }
  updBtn.addEventListener('click', () => api.update());

  api.onState(render);
  api.onTabSwitched(() => {
    addressDirty = false;
    if (!findbar.hidden) { findbar.hidden = true; findCount.textContent = ''; findInput.classList.remove('nomatch'); }
    setAddress(true);
  });
  api.onFocusAddress(() => {
    address.focus();
    address.select();
  });

  // Esc ohne Fokus in der Leiste: zurück zur Webseite.
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.activeElement === document.body) api.focusPage();
  });

  api.ready();
  reportHeight();
})();
