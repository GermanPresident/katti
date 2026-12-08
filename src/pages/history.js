'use strict';
(() => {
  const katti = window.katti;
  const $ = (s) => document.querySelector(s);
  let oldest = Infinity;
  let query = '';
  let total = 0;
  let timer = null;

  const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };
  const time = (t) => new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  function dayLabel(t) {
    const d = new Date(t); d.setHours(0, 0, 0, 0);
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const diff = Math.round((today - d) / 86400000);
    if (diff === 0) return 'Heute';
    if (diff === 1) return 'Gestern';
    return new Date(t).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: diff > 300 ? 'numeric' : undefined });
  }

  function favicon(url) {
    const host = hostOf(url);
    const img = document.createElement('img');
    img.className = 'fav';
    img.alt = '';
    img.loading = 'lazy';
    img.src = `https://icons.duckduckgo.com/ip3/${encodeURIComponent(host)}.ico`;
    img.addEventListener('error', () => {
      const ph = document.createElement('span');
      ph.className = 'fav ph';
      ph.textContent = (host[0] || '?').toUpperCase();
      img.replaceWith(ph);
    });
    return img;
  }

  function row(entry, { showTime = true, onRemove, onOpen } = {}) {
    const li = document.createElement('li');
    li.className = 'row';
    if (showTime) {
      const t = document.createElement('span');
      t.className = 'time';
      t.textContent = time(entry.t);
      li.appendChild(t);
    }
    li.appendChild(favicon(entry.url));
    const a = document.createElement('a');
    a.className = 'main';
    a.href = entry.url;
    a.title = entry.url;
    const b = document.createElement('b');
    b.textContent = entry.title || hostOf(entry.url);
    const s = document.createElement('span');
    let shown = entry.url.replace(/^https?:\/\/(www\.)?/, '');
    try { shown = decodeURI(shown); } catch { /* bleibt */ }
    s.textContent = shown;
    a.append(b, s);
    if (onOpen) a.addEventListener('click', (e) => { e.preventDefault(); onOpen(); });
    li.appendChild(a);
    if (onRemove) {
      const x = document.createElement('button');
      x.className = 'x';
      x.title = 'Aus dem Verlauf entfernen';
      x.textContent = '×';
      x.addEventListener('click', () => onRemove(li));
      li.appendChild(x);
    }
    return li;
  }

  async function loadClosed() {
    const list = await katti.closedTabs();
    const card = $('#closedcard');
    const ul = $('#closed');
    ul.innerHTML = '';
    if (!list || !list.length || query) { card.hidden = true; return; }
    for (const c of list.slice(0, 8)) {
      ul.appendChild(row({ url: c.url, title: c.title, t: c.t || Date.now() }, {
        showTime: !!c.t,
        onOpen: async () => { await katti.restoreClosed(c.index); loadClosed(); }
      }));
    }
    card.hidden = false;
  }

  async function load(reset) {
    if (reset) { oldest = Infinity; $('#days').innerHTML = ''; total = 0; }
    const res = await katti.history({ q: query, before: oldest, limit: 200 });
    if (!res) return;
    const days = $('#days');
    let section = days.lastElementChild;
    for (const e of res.entries) {
      const label = dayLabel(e.t);
      if (!section || section.dataset.label !== label) {
        section = document.createElement('div');
        section.className = 'day';
        section.dataset.label = label;
        const h = document.createElement('h2');
        h.textContent = label;
        const ul = document.createElement('ul');
        ul.className = 'list';
        section.append(h, ul);
        days.appendChild(section);
      }
      section.querySelector('ul').appendChild(row(e, {
        onRemove: async (li) => { await katti.historyRemove([e.id]); li.remove(); }
      }));
      oldest = Math.min(oldest, e.t);
    }
    total += res.entries.length;
    $('#more').hidden = !res.more;
    if (!total) days.innerHTML = `<p class="empty">${query ? 'Nichts gefunden.' : 'Noch kein Verlauf – fang einfach an zu surfen. 🐾'}</p>`;
    const cfg = await katti.getConfig();
    $('#count').textContent = query ? `${total}${res.more ? '+' : ''} Treffer für „${query}“` : `${(cfg && cfg.historyCount) || 0} Einträge`;
  }

  $('#q').addEventListener('input', (e) => {
    clearTimeout(timer);
    timer = setTimeout(() => { query = e.target.value.trim(); load(true); loadClosed(); }, 200);
  });
  $('#more').addEventListener('click', () => load(false));
  $('#clear').addEventListener('click', () => {
    $('#clear').hidden = true;
    $('#clearok').hidden = false;
    setTimeout(() => { $('#clear').hidden = false; $('#clearok').hidden = true; }, 5000);
  });
  $('#clearok').addEventListener('click', async () => {
    await katti.historyClear($('#range').value);
    $('#clear').hidden = false;
    $('#clearok').hidden = true;
    load(true);
  });

  if (katti) { load(true); loadClosed(); }
})();
