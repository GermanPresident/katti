'use strict';
(() => {
  const katti = window.katti;
  const $ = (sel) => document.querySelector(sel);
  let cfg = null;
  let selected = null;

  // ── Begrüßung ────────────────────────────────
  function kattiLine() {
    const el = document.querySelector('#katti');
    if (!el || !cfg || !cfg.stats || !cfg.mood) return;
    const st = cfg.stats;
    el.innerHTML = '';
    el.append(cfg.mood.text + ' ');
    if (st.treats) {
      const b = document.createElement('b');
      b.textContent = `${st.treats} 🐟 · ${st.rank}${st.streak > 1 ? ` · ${st.streak} Tage Serie 🔥` : ''}`;
      el.append(b);
    }
    el.hidden = false;
    const korb = document.querySelector('#korblink');
    if (korb) korb.textContent = cfg.korbCount ? `Korb (${cfg.korbCount})` : 'Korb';
  }

  function greet() {
    const h = new Date().getHours();
    const name = cfg && cfg.name ? cfg.name : '';
    const base = h < 5 ? 'Na, noch wach' : h < 11 ? 'Guten Morgen' : h < 17 ? 'Hallo' : h < 22 ? 'Guten Abend' : 'Gute Nacht';
    $('#greeting').textContent = name ? `${base}, ${name}!` : `${base}!`;
    $('#date').textContent = new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
    kattiLine();
  }

  // ── Suchmaschinen-Auswahl ────────────────────
  function engineById(id) {
    return cfg.engines.find((e) => e.id === id) || cfg.engines[0];
  }

  function renderEngines() {
    const box = $('#engines');
    box.innerHTML = '';
    for (const eng of cfg.engines.filter((e) => e.chip)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip' + (eng.id === selected ? ' active' : '');
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', eng.id === selected ? 'true' : 'false');
      btn.textContent = eng.name;
      if (eng.id === cfg.searchEngine) {
        const dot = document.createElement('span');
        dot.className = 'dot';
        dot.title = 'Standard';
        btn.appendChild(dot);
      }
      btn.addEventListener('click', () => {
        selected = eng.id;
        const text = $('#q').value.trim();
        if (text) { katti.navigate(text, eng.id); return; }
        renderEngines();
        $('#q').focus();
      });
      box.appendChild(btn);
    }
    const eng = engineById(selected);
    const info = $('#engineinfo');
    info.textContent = eng.info;
    if (selected !== cfg.searchEngine && eng.webSearch) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = 'Als Standard festlegen';
      b.addEventListener('click', async () => {
        cfg = await katti.setConfig({ searchEngine: selected });
        renderEngines();
      });
      info.appendChild(b);
    }
    $('#q').placeholder = `Mit ${eng.name} suchen oder Adresse eingeben`;
  }

  $('#searchform').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('#q').value.trim();
    if (text) katti.navigate(text, selected);
  });

  // ── Schnellzugriffe ──────────────────────────
  function hostOf(url) {
    try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
  }

  function renderTiles() {
    const box = $('#tiles');
    box.innerHTML = '';
    cfg.quickLinks.forEach((link, index) => {
      const a = document.createElement('a');
      a.className = 'tile';
      a.href = link.url;
      a.title = `${link.title}\n${link.url}`;

      const ico = document.createElement('span');
      ico.className = 'ico';
      const letter = (link.title || hostOf(link.url) || '?').trim().charAt(0).toUpperCase();
      const host = hostOf(link.url);
      if (host) {
        const img = document.createElement('img');
        img.alt = '';
        img.loading = 'lazy';
        img.src = `https://icons.duckduckgo.com/ip3/${encodeURIComponent(host)}.ico`;
        img.addEventListener('error', () => { ico.textContent = letter; });
        ico.appendChild(img);
      } else {
        ico.textContent = letter;
      }

      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = link.title || host;

      const remove = document.createElement('button');
      remove.className = 'remove';
      remove.type = 'button';
      remove.title = 'Entfernen';
      remove.textContent = '×';
      remove.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const links = cfg.quickLinks.filter((_, i) => i !== index);
        cfg = await katti.setConfig({ quickLinks: links });
        renderTiles();
      });

      a.append(ico, name, remove);
      box.appendChild(a);
    });

    if (cfg.quickLinks.length < 48) {
      const add = document.createElement('a');
      add.className = 'tile add';
      add.href = '#';
      add.innerHTML = '<span class="ico">+</span><span class="name">Hinzufügen</span>';
      add.addEventListener('click', (e) => { e.preventDefault(); openAddForm(); });
      box.appendChild(add);
    }
  }

  function openAddForm() {
    const form = $('#addform');
    form.hidden = false;
    $('#adderror').hidden = true;
    $('#addtitle').value = '';
    $('#addurl').value = '';
    $('#addtitle').focus();
    form.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  $('#addcancel').addEventListener('click', () => { $('#addform').hidden = true; });
  $('#addform').addEventListener('submit', async (e) => {
    e.preventDefault();
    const url = $('#addurl').value.trim();
    const title = $('#addtitle').value.trim();
    if (!url) { $('#adderror').hidden = false; return; }
    const before = cfg.quickLinks.length;
    const next = await katti.setConfig({ quickLinks: [...cfg.quickLinks, { title, url }] });
    if (!next || next.quickLinks.length === before) { $('#adderror').hidden = false; return; }
    cfg = next;
    $('#addform').hidden = true;
    renderTiles();
  });

  // ── Start ────────────────────────────────────
  function applyPlatform() {
    if (cfg.platform !== 'darwin') return;
    for (const k of document.querySelectorAll('kbd')) {
      if (k.textContent === 'Strg') k.textContent = '⌘';
      if (k.textContent === 'Umschalt') k.textContent = '⇧';
    }
  }

  async function init() {
    if (!katti) { greet(); return; }
    cfg = await katti.getConfig();
    if (!cfg) return;
    selected = cfg.searchEngine;
    greet();
    applyPlatform();
    renderEngines();
    renderTiles();
    katti.onConfig((next) => {
      const keepSelected = selected !== cfg.searchEngine;
      cfg = next;
      if (!keepSelected) selected = cfg.searchEngine;
      greet();
      renderEngines();
      renderTiles();
    });
    $('#q').focus();
  }

  setInterval(greet, 60 * 1000);
  init();
})();
