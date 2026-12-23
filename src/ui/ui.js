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
    translate: '<path d="M4 5h9"/><path d="M8.5 3v2"/><path d="M11 5c-.9 4-3.4 7-7 8.5"/><path d="M6 8.5c1.2 2 3 3.5 5.2 4.3"/><path d="M13 21l4-9 4 9"/><path d="M14.4 18h5.2"/>',
    star: '<path d="M12 3.6l2.55 5.2 5.75.83-4.16 4.05.98 5.72L12 16.7l-5.12 2.7.98-5.72L3.7 9.63l5.75-.83z"/>',
    shield: '<path d="M12 3l7.5 3v5.6c0 4.5-3.1 8.2-7.5 9.6-4.4-1.4-7.5-5.1-7.5-9.6V6z"/>',
    globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17"/><path d="M12 3.5c2.4 2.4 3.6 5.2 3.6 8.5s-1.2 6.1-3.6 8.5c-2.4-2.4-3.6-5.2-3.6-8.5s1.2-6.1 3.6-8.5z"/>',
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
    korb: '<path d="M4 10h16l-1.6 9.2a2 2 0 0 1-2 1.8H7.6a2 2 0 0 1-2-1.8z"/><path d="M8.5 10l3.5-6 3.5 6M9.5 14v3.5M14.5 14v3.5"/>',
    privat: '<path d="M3 11h18"/><path d="M5.5 11l1.8-5.2c.3-.8 1.3-1.1 2-.6L12 7l2.7-1.8c.7-.5 1.7-.2 2 .6L18.5 11"/><circle cx="7.5" cy="15.5" r="3"/><circle cx="16.5" cy="15.5" r="3"/><path d="M10.5 15.5h3"/>',
    tor: '<path d="M12 21c-4 0-7-2.7-7-6.5 0-3.2 2.4-5.6 5-7.3L12 4l2 3.2c2.6 1.7 5 4.1 5 7.3 0 3.8-3 6.5-7 6.5z"/><path d="M12 18c-2.2 0-3.8-1.5-3.8-3.6 0-1.9 1.3-3.3 2.8-4.3M12 18c2.2 0 3.8-1.5 3.8-3.6 0-1.9-1.3-3.3-2.8-4.3M12 18v-7.5"/>',
    power: '<path d="M12 3.5v8"/><path d="M7.2 6.6a7.5 7.5 0 1 0 9.6 0"/>',
    down: '<path d="M6 9l6 6 6-6"/>'
  };
  const CAT = '<svg viewBox="0 0 64 64" style="width:16px;height:16px"><path fill="#ff9a3c" d="M13.5 27.5 11.2 8.6c-.3-2.4 2.2-4 4.2-2.7l11.4 7.6a20 20 0 0 1 10.4 0l11.4-7.6c2-1.3 4.5.3 4.2 2.7l-2.3 18.9A21 21 0 0 1 54 38c0 11.6-9.8 19-22 19s-22-7.4-22-19a21 21 0 0 1 3.5-10.5z"/></svg>';

  // Kattis eigene Schutz-Symbole. An: ausgefüllt. Aus: nur Umriss und durchgestrichen.
  const SPECIAL = {
    // Schild mit Katzenohren
    schildAn: '<path class="f" d="M4.2 3.1 8.6 5.3a14 14 0 0 1 6.8 0l4.4-2.2v9.2c0 4.6-3 7.6-7.8 9.4-4.8-1.8-7.8-4.8-7.8-9.4z"/><path class="c" d="M8.4 10.2v2.4M15.6 10.2v2.4"/><path class="g" d="M10.4 14.9h3.2L12 16.8z"/>',
    schildAus: '<path d="M4.8 4 8.7 6a13.5 13.5 0 0 1 6.6 0l3.9-2v8.3c0 4.2-2.7 6.9-7.2 8.6-4.5-1.7-7.2-4.4-7.2-8.6z"/><path d="M4 20.5 20 4.5"/>',
    // Katze mit Sonnenbrille: getarnt unterwegs
    maskeAn: '<path class="f" d="M3.8 2.9 8.5 5.5a14 14 0 0 1 7 0l4.7-2.6.6 8.3c.4 6-3.3 9.9-8.8 9.9S2.8 17.2 3.2 11.2z"/><path class="g" d="M5 9.4h14v1.3l-.6.3c-.2 2.2-1.2 3.3-2.9 3.3s-2.7-1.1-2.9-3h-1.2c-.2 1.9-1.2 3-2.9 3s-2.7-1.1-2.9-3.3L5 10.7z"/>',
    maskeAus: '<path d="M4.5 4 8.6 6.2a13.5 13.5 0 0 1 6.8 0L19.5 4l.5 7.4c.4 5.4-2.9 8.9-8 8.9s-8.4-3.5-8-8.9z"/><path d="M8.7 11.6v1.2M15.3 11.6v1.2"/><path d="M10.6 15.6h2.8"/>',
    // Pfote hält den Download auf
    pfoteAn: '<ellipse class="f" cx="5.6" cy="9.2" rx="1.9" ry="2.5" transform="rotate(-24 5.6 9.2)"/><ellipse class="f" cx="9.6" cy="5.6" rx="2" ry="2.7" transform="rotate(-8 9.6 5.6)"/><ellipse class="f" cx="14.4" cy="5.6" rx="2" ry="2.7" transform="rotate(8 14.4 5.6)"/><ellipse class="f" cx="18.4" cy="9.2" rx="1.9" ry="2.5" transform="rotate(24 18.4 9.2)"/><path class="f" d="M12 10.2c2.7 0 5.2 2.5 5.2 4.7 0 1.7-1.3 2.4-2.7 2.2-.9-.1-1.7-.4-2.5-.4s-1.6.3-2.5.4c-1.4.2-2.7-.5-2.7-2.2 0-2.2 2.5-4.7 5.2-4.7z"/><path d="M4 21.2h16"/>',
    pfoteAus: '<path d="M12 3.8v10.4M7.7 10.2 12 14.5l4.3-4.3"/><path d="M4 16.5v2.2c0 1 .8 1.8 1.8 1.8h12.4c1 0 1.8-.8 1.8-1.8v-2.2"/>'
  };
  // Ablenkungs-Stopp. An: Katze schläft in Ruhe. Aus: Video-Symbol.
  SPECIAL.ruheAn = '<path class="f" d="M2.8 6.1 6.6 8.2a12.5 12.5 0 0 1 5.8 0l3.8-2.1.5 6.6c.3 5-2.7 8.3-7.2 8.3s-7.5-3.3-7.2-8.3z"/><path class="c" d="M5.3 13.2q1.2 1.3 2.4 0M11.3 13.2q1.2 1.3 2.4 0"/><path d="M17 3.2h4.2L17 8.2h4.2"/>';
  SPECIAL.ruheAus = '<rect x="3.2" y="5.2" width="17.6" height="13.6" rx="3.5"/><path d="M10.4 9.3v5.4l4.5-2.7z"/>';
  const special = (name) => `<svg class="spezial" viewBox="0 0 24 24">${SPECIAL[name]}</svg>`;
  const setSpecial = (box, name) => { if (box.dataset.icon !== name) { box.innerHTML = special(name); box.dataset.icon = name; } };

  const icon = (name, extra = '') => `<svg viewBox="0 0 24 24" ${extra}>${ICONS[name]}</svg>`;

  // Katti-Gesicht je nach Laune: 0 zufrieden · 1 wach · 2 genervt · 3 sauer
  const HEAD = 'M13.5 27.5 11.2 8.6c-.3-2.4 2.2-4 4.2-2.7l11.4 7.6a20 20 0 0 1 10.4 0l11.4-7.6c2-1.3 4.5.3 4.2 2.7l-2.3 18.9A21 21 0 0 1 54 38c0 11.6-9.8 19-22 19s-22-7.4-22-19a21 21 0 0 1 3.5-10.5z';
  const FACES = [
    '<path d="M18.5 38q5-6 10 0M35.5 38q5-6 10 0" fill="none" stroke="#16161b" stroke-width="3.2" stroke-linecap="round"/><path d="M26.5 46.5q5.5 5 11 0" fill="none" stroke="#16161b" stroke-width="2.6" stroke-linecap="round"/>',
    '<ellipse cx="23.6" cy="37" rx="3.4" ry="4.5" fill="#16161b"/><ellipse cx="40.4" cy="37" rx="3.4" ry="4.5" fill="#16161b"/><circle cx="24.8" cy="35.3" r="1.1" fill="#fff"/><circle cx="41.6" cy="35.3" r="1.1" fill="#fff"/><path d="M29.4 44.6h5.2l-2.6 2.8z" fill="#16161b"/>',
    '<path d="M19.5 35.5h8.5M36 35.5h8.5" stroke="#16161b" stroke-width="3" stroke-linecap="round"/><ellipse cx="23.8" cy="38.2" rx="2.8" ry="2.4" fill="#16161b"/><ellipse cx="40.2" cy="38.2" rx="2.8" ry="2.4" fill="#16161b"/><path d="M27.5 48h9" stroke="#16161b" stroke-width="2.6" stroke-linecap="round"/>',
    '<path d="M17.5 30.5l10 4.5M46.5 30.5l-10 4.5" stroke="#16161b" stroke-width="3.4" stroke-linecap="round"/><ellipse cx="23.8" cy="39" rx="2.8" ry="3.2" fill="#16161b"/><ellipse cx="40.2" cy="39" rx="2.8" ry="3.2" fill="#16161b"/><path d="M26.5 50q5.5-5 11 0" fill="none" stroke="#16161b" stroke-width="2.8" stroke-linecap="round"/>'
  ];
  const FUR = ['#ffb35c', '#ff9a3c', '#ff7d2e', '#ff5a2e'];
  const catSvg = (level) => {
    const l = Math.max(0, Math.min(3, level || 0));
    return `<svg viewBox="0 0 64 64"><path d="${HEAD}" fill="${FUR[l]}"/>${FACES[l]}</svg>`;
  };

  // Statische Knöpfe bestücken
  $('#newtab').innerHTML = icon('plus');
  $('#back').innerHTML = icon('back');
  $('#forward').innerHTML = icon('forward');
  $('#reload').innerHTML = icon('reload');
  $('#star').innerHTML = icon('star');
  $('#shieldmenu .ico').innerHTML = icon('down');
  $('#ki .ico').innerHTML = icon('spark');
  $('#menu').innerHTML = icon('dots');
  $('#korbbtn .ico').innerHTML = icon('korb');
  $('#katticlose').innerHTML = icon('close');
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
    el.addEventListener('pointerdown', (e) => {
      if (e.button === 0 && !e.target.closest('.tab-btn')) startDrag(el, id, e);
    });
    el.addEventListener('mouseenter', () => hoverTab(el, id));
    el.addEventListener('mouseleave', () => hoverTab(null));
    el.addEventListener('auxclick', (e) => { if (e.button === 1) api.closeTab(id); });
    el.addEventListener('contextmenu', (e) => { e.preventDefault(); api.tabMenu(id); });
    el.querySelector('.tab-close').addEventListener('click', (e) => { e.stopPropagation(); api.closeTab(id); });
    el.querySelector('.tab-audio').addEventListener('click', (e) => { e.stopPropagation(); api.mute(id); });
    return el;
  }

  // Tab-Details: kurz warten, dann Karte zeigen. Ist schon eine offen, geht der Wechsel schneller.
  let hoverTimer = null;
  let hoverShown = 0;
  function hoverTab(el, id) {
    clearTimeout(hoverTimer);
    if (!el || drag) {
      if (hoverShown) hoverTimer = setTimeout(() => { hoverShown = 0; api.tabHover(0); }, 90);
      return;
    }
    hoverTimer = setTimeout(() => { hoverShown = id; api.tabHover(id, el.getBoundingClientRect().left); }, hoverShown ? 120 : 550);
  }

  // Viele Tabs: mit dem Mausrad durchscrollen, der aktive Tab bleibt immer sichtbar.
  tabsBox.addEventListener('wheel', (e) => {
    if (tabsBox.scrollWidth <= tabsBox.clientWidth) return;
    e.preventDefault();
    tabsBox.scrollLeft += e.deltaY || e.deltaX;
  }, { passive: false });
  let shownTab = '';

  // Tabs mit der Maus verschieben
  let drag = null;
  function startDrag(el, id, e) {
    const x0 = e.clientX;
    const grab = x0 - el.getBoundingClientRect().left;
    const move = (ev) => {
      if (!drag) {
        if (Math.abs(ev.clientX - x0) < 6) return;
        drag = { id, index: [...tabsBox.children].indexOf(el) };
        clearTimeout(hoverTimer);
        if (hoverShown) { hoverShown = 0; api.tabHover(0); }
        el.setPointerCapture(e.pointerId);
        el.classList.add('dragging');
      }
      el.style.transform = '';
      const all = [...tabsBox.children];
      const now = all.indexOf(el);
      const w = el.offsetWidth;
      const left = ev.clientX - grab;
      const pinned = el.classList.contains('pinned');
      let next = now;
      // Erst wechseln, wenn die Mitte des Nachbarn überschritten ist.
      while (next < all.length - 1 && all[next + 1].classList.contains('pinned') === pinned && left + w > all[next + 1].getBoundingClientRect().left + all[next + 1].offsetWidth / 2) next++;
      while (next > 0 && next <= now && all[next - 1].classList.contains('pinned') === pinned && left < all[next - 1].getBoundingClientRect().left + all[next - 1].offsetWidth / 2) next--;
      if (next !== now) {
        tabsBox.insertBefore(el, next > now ? all[next].nextSibling : all[next]);
        drag.index = next;
        api.tabOrder(id, next);
      }
      const box = tabsBox.getBoundingClientRect();
      if (ev.clientX > box.right - 24) tabsBox.scrollLeft += 14; else if (ev.clientX < box.left + 24) tabsBox.scrollLeft -= 14;
      const base = el.getBoundingClientRect().left;
      const want = Math.max(box.left, Math.min(box.right - w, left));
      el.style.transform = `translateX(${Math.round(want - base)}px)`;
    };
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      el.classList.remove('dragging');
      el.style.transform = '';
      drag = null;
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  }

  function setTabIcon(el, t) {
    const box = el.querySelector('.tab-icon');
    const kindIcon = t.tabKind === 'privat' || t.tabKind === 'tor' ? t.tabKind : null;
    const key = t.loading ? 'loading' : (t.favicon ? 'img:' + t.favicon : kindIcon ? 'kind:' + kindIcon : 'letter:' + (t.title || '?')[0]);
    if (box.dataset.key === key) return;
    box.dataset.key = key;
    box.textContent = '';
    if (t.loading) {
      const s = document.createElement('span');
      s.className = 'spinner';
      box.appendChild(s);
    } else if (!t.favicon && kindIcon) {
      box.innerHTML = `<span class="kind">${icon(kindIcon)}</span>`;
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
      el.classList.toggle('privat', t.tabKind === 'privat');
      el.classList.toggle('tor', t.tabKind === 'tor');
      el.classList.toggle('sleeping', !!t.sleeping);
      el.classList.toggle('pinned', !!t.pinned);
      el.setAttribute('aria-selected', t.id === s.activeId ? 'true' : 'false');
      el.setAttribute('aria-label', t.title);
      const titleEl = el.querySelector('.tab-title');
      if (titleEl.textContent !== t.title) titleEl.textContent = t.title;
      setTabIcon(el, t);
      const audio = el.querySelector('.tab-audio');
      const playing = !!t.audible && !t.muted;
      const showAudio = playing || t.muted;
      audio.hidden = !showAudio;
      el.classList.toggle('audible', playing);
      el.classList.toggle('muted', !!t.muted);
      if (showAudio) {
        // Spielt: hüpfende Balken. Stumm: durchgestrichener Lautsprecher.
        const name = t.muted ? 'muted' : 'eq';
        if (audio.dataset.icon !== name) {
          audio.innerHTML = t.muted ? icon('speakerOff') : '<span class="eq"><i></i><i></i><i></i></span>';
          audio.dataset.icon = name;
        }
        audio.classList.toggle('muted', !!t.muted);
        audio.title = t.muted ? 'Stumm – klicken für Ton' : 'Spielt Ton – klicken zum Stummschalten';
      }
      if (!drag && tabsBox.children[i] !== el) tabsBox.insertBefore(el, tabsBox.children[i] || null);
    });
    const now = s.activeId + '|' + s.tabs.length;
    if (!drag && now !== shownTab) {
      shownTab = now;
      const el = tabEls.get(s.activeId);
      if (el) el.scrollIntoView({ inline: 'nearest', block: 'nearest' });
    }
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
    const kind = a && (a.tabKind === 'privat' || a.tabKind === 'tor') ? a.tabKind : a ? (a.isNewTab ? 'new' : a.kind) : 'new';
    if (siteIcon.dataset.kind === kind) return;
    siteIcon.dataset.kind = kind;
    siteIcon.className = kind;
    siteIcon.title = { privat: 'Privater Tab – nichts wird gespeichert', tor: 'Tor-Tab – anonym über das Tor-Netz', secure: 'Sichere Verbindung', insecure: 'Keine sichere Verbindung', katti: 'Katti-Seite', file: 'Datei auf deinem Computer' }[kind] || '';
    siteIcon.innerHTML = kind === 'privat' || kind === 'tor' ? icon(kind) : kind === 'secure' ? icon('lock') : kind === 'insecure' ? icon('warn')
      : kind === 'katti' ? CAT : kind === 'file' ? icon('file') : kind === 'other' ? icon('globe') : icon('search');
  }

  $('#addressform').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = address.value.trim();
    if (!text) return;
    addressDirty = false;
    const pick = sugIndex > 0 ? sugIndex : -1;
    closeSuggest();
    if (pick > 0) api.suggestPick(pick, false); else api.navigate(text);
  });

  // Vorschläge unter der Adressleiste (offene Tabs, Lesezeichen, Verlauf)
  let sugCount = 0;
  let sugIndex = 0;
  let sugTimer = null;
  let typedText = '';
  function askSuggest() {
    clearTimeout(sugTimer);
    typedText = address.value.slice(0, address.selectionStart === address.selectionEnd ? undefined : address.selectionStart);
    if (!typedText.trim()) return closeSuggest();
    sugTimer = setTimeout(() => {
      const r = $('#addressform').getBoundingClientRect();
      sugIndex = 0;
      api.suggest(typedText, { x: r.left, y: r.bottom + 5, width: r.width });
    }, 40);
  }
  function closeSuggest() {
    clearTimeout(sugTimer);
    sugIndex = 0;
    if (sugCount) api.suggestHide();
    sugCount = 0;
  }
  function moveSuggest(delta) {
    if (sugCount < 2) return false;
    sugIndex = (sugIndex + delta + sugCount) % sugCount;
    api.suggestMark(sugIndex);
    return true;
  }
  api.onSuggestions((n) => { sugCount = document.activeElement === address ? n : 0; if (!sugCount) api.suggestHide(); });
  let completeSeq = 0;
  address.addEventListener('input', (e) => {
    addressDirty = true;
    askSuggest();
    const typed = address.value;
    const atEnd = address.selectionStart === typed.length && address.selectionEnd === typed.length;
    if (!e.inputType || !e.inputType.startsWith('insert') || !atEnd || typed.length < 2) return;
    const seq = ++completeSeq;
    api.complete(typed).then((full) => {
      if (seq !== completeSeq || !full || address.value !== typed || document.activeElement !== address) return;
      if (!full.toLowerCase().startsWith(typed.toLowerCase())) return;
      address.value = typed + full.slice(typed.length);
      address.setSelectionRange(typed.length, address.value.length);
    }).catch(() => {});
  });
  address.addEventListener('mousedown', () => { selectOnMouseUp = document.activeElement !== address; });
  address.addEventListener('mouseup', (e) => {
    if (selectOnMouseUp && address.selectionStart === address.selectionEnd) { e.preventDefault(); address.select(); }
    selectOnMouseUp = false;
  });
  address.addEventListener('focus', () => { if (!selectOnMouseUp) address.select(); });
  address.addEventListener('blur', () => { addressDirty = false; setTimeout(closeSuggest, 160); setAddress(true); });
  address.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (moveSuggest(e.key === 'ArrowDown' ? 1 : -1)) e.preventDefault(); return; }
    if (e.key === 'Enter' && e.altKey && sugIndex > 0) { e.preventDefault(); const i = sugIndex; closeSuggest(); api.suggestPick(i, true); return; }
    if (e.key === 'Escape') {
      if (sugCount > 1) { closeSuggest(); return; }
      if (addressDirty) { addressDirty = false; setAddress(true); address.select(); }
      else { address.blur(); api.focusPage(); }
    }
  });

  // ── Knöpfe ────────────────────────────────────
  $('#newtab').addEventListener('click', (e) => (e.shiftKey ? api.newPrivate() : api.newTab()));
  $('#newtab').addEventListener('contextmenu', (e) => { e.preventDefault(); api.newtabMenu(); });
  $('#mascot').addEventListener('click', () => { api.mascot(); api.round('start'); });
  $('#mascot').addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const r = $('#mascot').getBoundingClientRect();
    api.mascotMenu(r.left, r.bottom + 4);
  });

  // Kattis leise Töne
  let audio = null;
  const sounds = new Map();
  async function play(name, volume) {
    try {
      audio = audio || new AudioContext();
      if (audio.state === 'suspended') await audio.resume();
      if (!sounds.has(name)) sounds.set(name, fetch(`toene/${name}.ogg`).then((r) => r.arrayBuffer()).then((b) => audio.decodeAudioData(b)));
      const src = audio.createBufferSource();
      src.buffer = await sounds.get(name);
      const gain = audio.createGain();
      gain.gain.value = volume * volume * 1.6; // leise Stufen feiner regelbar
      src.connect(gain).connect(audio.destination);
      src.start();
      window.kattiLastTon = { name, volume, length: src.buffer.duration };
    } catch (err) { sounds.delete(name); console.error('Ton:', err); }
  }
  api.onTon((t) => play(t.name, t.laut));
  $('#korbbtn').addEventListener('click', () => api.korb());
  $('#katticlose').addEventListener('click', () => api.banner('ok'));
  $('#rounddone').addEventListener('click', () => api.round('done'));
  $('#roundkorb').addEventListener('click', () => api.round('korb'));
  $('#roundkeep').addEventListener('click', () => api.round('keep'));
  $('#roundstop').addEventListener('click', () => api.round('stop'));
  $('#back').addEventListener('click', () => api.back());
  $('#forward').addEventListener('click', () => api.forward());
  $('#reload').addEventListener('click', () => (state && state.active && state.active.loading ? api.stop() : api.reload()));
  $('#star').addEventListener('click', () => api.star());
  $('#translate').querySelector('.ico').innerHTML = icon('translate');
  $('#translate').addEventListener('click', () => api.translate());
  $('#translate').addEventListener('contextmenu', (e) => { e.preventDefault(); api.translateMenu(); });
  $('#zoom').addEventListener('click', () => api.zoomReset());
  $('#ki').addEventListener('click', () => api.toggleSidebar());
  $('#vpnland .ico').innerHTML = icon('down');
  const vpnRight = () => $('#vpnbox').getBoundingClientRect().right;
  $('#vpnbtn').addEventListener('click', () => api.vpnToggle(vpnRight()));
  $('#vpnbox').addEventListener('contextmenu', (e) => { e.preventDefault(); api.vpnPanel(vpnRight()); });
  $('#vpnland').addEventListener('click', () => api.vpnPanel(vpnRight()));
  api.onVpnOpen(() => api.vpnPanel(vpnRight()));
  $('#popupchip').addEventListener('click', () => {
    const r = $('#popupchip').getBoundingClientRect();
    api.popupMenu(r.left, r.bottom + 4);
  });
  const shieldMenu = () => { const r = $('#shieldbox').getBoundingClientRect(); api.adblockMenu(r.left, r.bottom + 4); };
  $('#shield').addEventListener('click', () => api.adblockToggle());
  $('#shieldmenu').addEventListener('click', shieldMenu);
  $('#shieldbox').addEventListener('contextmenu', (e) => { e.preventDefault(); shieldMenu(); });
  $('#ruhe').addEventListener('click', () => api.ruhe());
  $('#ruhe').addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const r = $('#ruhe').getBoundingClientRect();
    api.ruheMenu(r.left, r.bottom + 4);
  });
  $('#dlstop').addEventListener('click', () => api.downloadStop());
  $('#dlstop').addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const r = $('#dlstop').getBoundingClientRect();
    api.downloadMenu(r.left, r.bottom + 4);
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
    } else if (d.state === 'paused') {
      dl.innerHTML = icon('download');
      text = `${d.name} · Pause`;
      dl.title = 'Pausiert – klicken für alle Downloads';
    } else if (d.state === 'progressing') {
      dl.innerHTML = icon('download');
      const pct = d.total ? Math.floor((d.received / d.total) * 100) + ' %' : fmtSize(d.received);
      text = `${d.name} · ${pct}`;
      dl.title = 'Lädt herunter – klicken für alle Downloads';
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
  // ── Ton-Anzeige in der Leiste: welcher Tab im Hintergrund spielt ──
  let soundTabs = [];
  function renderSound(s) {
    soundTabs = s.tabs.filter((t) => t.audible && !t.muted && t.id !== s.activeId);
    const chip = $('#soundchip');
    chip.hidden = soundTabs.length === 0;
    if (!soundTabs.length) return;
    const first = soundTabs[0];
    setTabIcon(chip, first);
    $('#soundtitle').textContent = first.title || 'Tab';
    $('#soundmore').hidden = soundTabs.length < 2;
    $('#soundmore').textContent = '+' + (soundTabs.length - 1);
    $('#soundgo').title = soundTabs.length > 1
      ? `${soundTabs.length} Tabs spielen Ton – klicken: zum ersten, Rechtsklick: alle anzeigen`
      : `Spielt Ton: ${first.title} – klicken zum Hinwechseln`;
  }
  $('#soundgo').addEventListener('click', () => { if (soundTabs[0]) api.activate(soundTabs[0].id); });
  $('#soundgo').addEventListener('contextmenu', (e) => { e.preventDefault(); api.soundMenu(); });
  $('#soundmute').innerHTML = icon('speakerOff');
  $('#soundmute').addEventListener('click', () => { for (const t of soundTabs) api.mute(t.id); });

  // ── Übersetzen-Knopf ──
  function renderTranslate(a) {
    const btn = $('#translate');
    const tr = a && a.translate;
    btn.hidden = !tr || !tr.possible;
    if (btn.hidden) return;
    const busy = ['start', 'erkennen', 'arbeitet'].includes(tr.phase);
    const done = tr.phase === 'fertig';
    const text = $('#translatetext');
    btn.classList.toggle('offer', tr.offer);
    btn.classList.toggle('busy', busy);
    btn.classList.toggle('done', done);
    btn.classList.toggle('error', tr.phase === 'fehler');
    let label = 'Übersetzen';
    if (tr.download !== null && busy) label = `Sprachpaket ${tr.download} %`;
    else if (busy && tr.total) label = `${Math.min(99, Math.round((tr.done / tr.total) * 100))} %`;
    else if (busy) label = 'Übersetze …';
    else if (done) label = 'Original';
    text.textContent = label;
    btn.title = done
      ? `Übersetzt aus ${tr.fromName || 'der Originalsprache'} – klicken für das Original. Rechtsklick: mehr`
      : busy ? 'Katti übersetzt die Seite auf deinem Rechner …'
      : tr.phase === 'fehler' ? `Übersetzen hat nicht geklappt: ${tr.error || 'unbekannter Fehler'} – Rechtsklick für Google Translate`
      : tr.phase === 'gleich' ? `Die Seite ist schon auf ${tr.toName}.`
      : tr.offer ? `Diese Seite ist auf ${tr.pageLangName} – klicken zum Übersetzen auf ${tr.toName} (Strg+Umschalt+U)`
      : `Seite auf ${tr.toName} übersetzen (Strg+Umschalt+U) – Rechtsklick: mehr`;
  }

  // ── VPN-Knopf: links an/aus, rechts das Land ──
  function renderVpn(v) {
    const st = v || { phase: 'aus', enabled: false, profiles: [] };
    const phase = st.enabled ? st.phase : 'aus';
    const busy = phase === 'verbindet' || phase === 'verbindet-test';
    $('#vpnbox').className = 'vpnbox ' + phase;
    setSpecial($('#vpnbtn .ico'), st.enabled ? 'maskeAn' : 'maskeAus');
    $('#vpnlabel').textContent = phase === 'verbunden' ? 'VPN an'
      : phase === 'fehler' ? 'VPN !'
      : busy ? (st.kind === 'tor' && st.progress < 100 ? `VPN ${st.progress} %` : 'VPN …')
      : 'VPN';
    const flag = $('#vpnflag');
    const cc = (st.activeCc || '').toLowerCase();
    if (flag.dataset.cc !== cc) {
      flag.dataset.cc = cc;
      flag.hidden = !cc;
      if (cc) flag.src = `katti://flaggen/${cc}.svg`;
    }
    const where = st.land || st.profile || '';
    $('#vpnbtn').title = phase === 'verbunden' ? `VPN ist an${where ? ': ' + where : ''}${st.ip ? ' – deine Adresse: ' + st.ip : ''}. Klick schaltet es aus.`
      : phase === 'fehler' ? `VPN nicht verbunden – Not-Aus: nichts geht raus. ${st.error || ''} Klick schaltet das VPN aus.`
      : busy ? 'VPN verbindet … bis dahin geht nichts ins Internet. Klick bricht ab.'
      : st.usable ? 'VPN ist aus – ein Klick schaltet es ein' : 'VPN ist aus – klicken und Land wählen';
  }

  // ── Hinweis „Pop-up blockiert“ ──
  function renderPopup(a) {
    const chip = $('#popupchip');
    const p = a && a.popup;
    chip.hidden = !p || !p.recent;
    if (chip.hidden) return;
    chip.textContent = p.blocked > 1 ? `🚫 ${p.blocked} Pop-ups blockiert` : '🚫 Pop-up blockiert';
    chip.title = `Blockiert: ${p.lastHost}${p.strict ? ' (strenger Schutz)' : ''} – klicken für mehr`;
  }

  function render(s) {
    state = s;
    document.body.classList.toggle('mac', s.platform === 'darwin');
    document.body.classList.toggle('win', s.platform === 'win32');
    document.body.classList.toggle('linux', s.platform === 'linux');
    document.body.classList.toggle('fullscreen', !!s.fullscreen);
    renderTabs(s);
    renderSound(s);
    renderTranslate(s.active);
    renderPopup(s.active);
    renderVpn(s.vpn);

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
    star.title = a && a.starred ? 'Lesezeichen entfernen' : 'Als Lesezeichen merken (Strg+D)';

    const zoomBtn = $('#zoom');
    zoomBtn.hidden = !(a && a.zoom !== 100);
    if (a) zoomBtn.textContent = a.zoom + ' %';

    // Werbeblocker: an, aus oder nur auf dieser Seite Pause
    const ab = s.adblock || {};
    const abOn = !!ab.enabled && ab.here !== false;
    $('#shieldbox').className = 'vpnbox shieldbox ' + (abOn ? 'an' : ab.enabled ? 'pause' : 'aus');
    setSpecial($('#shield .ico'), abOn ? 'schildAn' : 'schildAus');
    $('#shield').setAttribute('aria-pressed', String(!!ab.enabled));
    $('#blocked').textContent = abOn && a && a.blocked ? (a.blocked > 999 ? '999+' : String(a.blocked)) : '';
    $('#shield').title = abOn ? `Werbeblocker ist an: ${a ? a.blocked : 0} auf dieser Seite, ${ab.total || 0} seit dem Start. Klick schaltet ihn aus.`
      : ab.enabled ? 'Werbeblocker macht auf dieser Seite Pause. Klick schaltet ihn ganz aus, der Pfeil daneben zeigt mehr.'
      : 'Werbeblocker ist aus. Klick schaltet ihn ein.';

    const ruhe = $('#ruhe');
    ruhe.classList.toggle('an', !!s.ruhe);
    ruhe.classList.toggle('passt', !!(a && /^https:\/\/(www\.|m\.)?youtube\.com\//i.test(a.url)));
    ruhe.setAttribute('aria-pressed', String(!!s.ruhe));
    setSpecial($('#ruhe .ico'), s.ruhe ? 'ruheAn' : 'ruheAus');
    ruhe.title = s.ruhe ? 'Ablenkungs-Stopp ist an: YouTube ohne Vorschläge, Shorts und Autoplay. Klick schaltet ihn aus, Rechtsklick zeigt mehr.'
      : 'Ablenkungs-Stopp ist aus. Klick blendet auf YouTube Vorschläge, Shorts und Autoplay aus, Rechtsklick zeigt mehr.';

    // Download-Stopp
    const ds = s.downloads || {};
    const stop = $('#dlstop');
    stop.classList.toggle('an', !!ds.stop);
    stop.classList.toggle('held', !!ds.held);
    stop.setAttribute('aria-pressed', String(!!ds.stop));
    setSpecial($('#dlstop .ico'), ds.stop ? 'pfoteAn' : 'pfoteAus');
    $('#dlheld').textContent = ds.held ? String(ds.held) : '';
    stop.title = ds.stop ? `Download-Stopp ist an: Katti fragt vor jeder Datei.${ds.held ? ` ${ds.held} angehalten.` : ''} Klick schaltet ihn aus, Rechtsklick zeigt mehr.`
      : 'Download-Stopp ist aus: Dateien laden sofort. Klick schaltet ihn ein, Rechtsklick zeigt mehr.';

    $('#ki').classList.toggle('active', !!s.sidebarOpen);
    renderUpdate(s.update);
    renderKatti(s);
    renderSearchBar(s);
  }

  // ── Katti: Laune, Korb, Hinweise, Aufräumrunde ─
  function ago(ts) {
    const min = Math.max(0, Math.round((Date.now() - ts) / 60000));
    if (min < 2) return 'gerade eben';
    if (min < 60) return `vor ${min} Min.`;
    const h = Math.round(min / 60);
    if (h < 24) return `vor ${h} Std.`;
    const d = Math.round(h / 24);
    return d === 1 ? 'gestern' : `vor ${d} Tagen`;
  }

  function renderKatti(s) {
    const kind = (s.active && s.active.tabKind) || 'normal';
    document.body.classList.toggle('privat', kind === 'privat');
    document.body.classList.toggle('tor', kind === 'tor');
    address.placeholder = kind === 'privat' ? 'Privat suchen – nichts wird gespeichert'
      : kind === 'tor' ? (s.tor && s.tor.state === 'bereit' ? 'Über Tor suchen oder Adresse eingeben' : `Tor verbindet … ${(s.tor && s.tor.progress) || 0} %`)
        : 'Suchen oder Adresse eingeben';

    const m = s.mascot || { level: 0, count: 0, budget: 10, text: '' };
    const mascot = $('#mascot');
    const mkey = m.level + '|' + m.count;
    if (mascot.dataset.key !== mkey) {
      mascot.dataset.key = mkey;
      mascot.className = 'mascot l' + m.level;
      mascot.innerHTML = catSvg(m.level) + (m.level >= 2 ? `<span class="count">${m.count}</span>` : '');
    }
    mascot.title = `${m.text}\n${m.count} von ${m.budget} Tabs · ${s.treats || 0} 🐟\nKlick: Aufräumrunde starten · Rechtsklick: mehr`;

    const kc = $('#korbcount');
    kc.textContent = s.korbCount ? String(s.korbCount) : '';
    $('#korbbtn').title = s.korbCount ? `Korb: ${s.korbCount} geparkte Tabs` : 'Korb – hier landen geparkte Tabs';

    const ext = $('#extbar');
    if (ext && s.active && s.active.wcId && s.active.tabKind === 'normal') {
      if (ext.getAttribute('tab') !== String(s.active.wcId)) ext.setAttribute('tab', String(s.active.wcId));
    }

    // Hinweis-Leiste
    const bar = $('#kattibar');
    const b = s.banner;
    if (!b) { bar.hidden = true; bar.dataset.key = ''; }
    else {
      const key = b.kind + '|' + b.text;
      if (bar.dataset.key !== key) {
        bar.dataset.key = key;
        $('#katticat').innerHTML = catSvg(b.level || 0);
        $('#kattitext').textContent = b.text;
        const box = $('#kattiactions');
        box.innerHTML = '';
        for (const a of b.actions || []) {
          const btn = document.createElement('button');
          btn.className = 'kbtn' + (a.primary ? ' primary' : '');
          btn.textContent = a.label;
          btn.addEventListener('click', () => api.banner(a.id));
          box.appendChild(btn);
        }
      }
      bar.hidden = false;
    }

    // Aufräumrunde
    const rb = $('#roundbar');
    const r = s.round;
    if (!r) { rb.hidden = true; }
    else {
      rb.hidden = false;
      $('#roundpos').textContent = `Tab ${r.position} von ${r.total}`;
      $('#roundage').textContent = `· zuletzt angeschaut ${ago(r.since)}`;
      $('#roundtreats').textContent = r.treats ? `+${r.treats} 🐟` : '';
    }
  }

  // ── Update-Hinweis ────────────────────────────
  const updBtn = $('#update');
  function renderUpdate(u) {
    const st = u && u.state;
    let text = '';
    let cls = 'pill update';
    let title = '';
    if (st === 'bereit') {
      text = 'Update bereit – installieren';
      cls += ' ready';
      title = `Katti ${u.version || ''} ist heruntergeladen. Ein Klick schließt Katti, zeigt kurz den Installer und startet Katti wieder. Deine Tabs bleiben offen.`;
    } else if (st === 'laedt') {
      text = `Update lädt … ${u.percent || 0} %`;
      cls += ' busy';
      title = 'Lädt im Hintergrund. Installiert wird erst, wenn du auf „installieren“ klickst.';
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
