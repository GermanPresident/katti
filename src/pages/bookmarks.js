'use strict';
(() => {
  const $ = (s) => document.querySelector(s);
  let all = [];
  let current = 0;

  const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };

  function crumbs() {
    const box = $('#crumbs');
    box.textContent = '';
    const chain = [];
    for (let id = current; id; ) {
      const f = all.find((i) => i.id === id);
      if (!f) break;
      chain.unshift(f);
      id = f.parent;
    }
    const link = (label, id) => {
      const a = document.createElement('a');
      a.textContent = label;
      a.addEventListener('click', () => { current = id; render(); });
      return a;
    };
    box.appendChild(link('Alle Lesezeichen', 0));
    for (const f of chain) {
      box.appendChild(document.createTextNode('›'));
      box.appendChild(link(f.title, f.id));
    }
  }

  function row(item) {
    const li = document.createElement('li');
    li.className = 'row';
    if (item.type === 'ordner') {
      const icon = document.createElement('span');
      icon.className = 'fold';
      icon.textContent = '📁';
      const main = document.createElement('a');
      main.className = 'main';
      main.href = '#';
      const b = document.createElement('b');
      b.textContent = item.title;
      const n = all.filter((i) => i.parent === item.id).length;
      const s = document.createElement('span');
      s.textContent = `${n} Einträge`;
      main.append(b, s);
      main.addEventListener('click', (e) => { e.preventDefault(); current = item.id; render(); });
      li.append(icon, main);
    } else {
      const fav = document.createElement('img');
      fav.className = 'fav';
      fav.alt = '';
      fav.src = `https://icons.duckduckgo.com/ip3/${host(item.url)}.ico`;
      fav.addEventListener('error', () => { fav.style.visibility = 'hidden'; });
      const main = document.createElement('a');
      main.className = 'main';
      main.href = item.url;
      const b = document.createElement('b');
      b.textContent = item.title;
      const s = document.createElement('span');
      s.textContent = item.url;
      main.append(b, s);
      main.addEventListener('click', (e) => { e.preventDefault(); katti.open(item.url, e.ctrlKey || e.metaKey || e.button === 1 ? 'neu' : 'hier'); });
      main.addEventListener('auxclick', (e) => { if (e.button === 1) { e.preventDefault(); katti.open(item.url, 'neu'); } });
      li.append(fav, main);
    }
    const x = document.createElement('button');
    x.className = 'x';
    x.title = 'Löschen';
    x.textContent = '×';
    x.addEventListener('click', async () => {
      if (item.type === 'ordner' && !confirm(`Ordner „${item.title}“ mit allem darin löschen?`)) return;
      all = await katti.bookmarks.remove(item.id);
      render();
    });
    li.appendChild(x);
    return li;
  }

  function render() {
    const q = $('#q').value.trim().toLowerCase();
    const list = $('#list');
    list.textContent = '';
    let shown;
    if (q) {
      shown = all.filter((i) => i.type === 'link' && (i.title.toLowerCase().includes(q) || i.url.toLowerCase().includes(q))).slice(0, 300);
      $('#crumbs').textContent = `${shown.length} Treffer`;
    } else {
      shown = all.filter((i) => i.parent === current)
        .sort((a, b) => (a.type === b.type ? 0 : a.type === 'ordner' ? -1 : 1));
      crumbs();
    }
    for (const i of shown) list.appendChild(row(i));
    $('#empty').hidden = shown.length > 0;
  }

  async function loadSources() {
    const src = await katti.bookmarks.sources();
    const box = $('#sources');
    box.textContent = '';
    if (!src.length) {
      $('#importnote').textContent = 'Auf diesem Rechner hat Katti keinen anderen Browser gefunden (Opera, Edge, Chrome, Brave, Vivaldi).';
      $('#withhistory').parentElement.hidden = true;
      return;
    }
    for (const s of src) {
      const b = document.createElement('button');
      b.className = 'btn';
      b.textContent = `Aus ${s.name} holen`;
      b.addEventListener('click', async () => {
        b.disabled = true;
        const msg = $('#importmsg');
        msg.hidden = false;
        msg.className = 'note';
        msg.textContent = `Hole Daten aus ${s.name} …`;
        const res = await katti.bookmarks.import(s.id, $('#withhistory').checked);
        b.disabled = false;
        if (!res || res.error) { msg.className = 'error'; msg.textContent = (res && res.error) || 'Das hat nicht geklappt.'; return; }
        msg.textContent = `✓ ${res.bookmarks} Lesezeichen aus ${s.name} übernommen${res.history ? `, ${res.history} Einträge im Verlauf` : ''}${res.historyError ? ` (Verlauf: ${res.historyError})` : ''}.`;
        all = res.items;
        render();
      });
      box.appendChild(b);
    }
  }

  $('#q').addEventListener('input', render);
  (async () => {
    all = await katti.bookmarks.list();
    render();
    loadSources().catch(() => {});
  })();
})();
