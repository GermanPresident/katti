'use strict';
(() => {
  const katti = window.katti;
  const $ = (s) => document.querySelector(s);
  const HEAD = 'M13.5 27.5 11.2 8.6c-.3-2.4 2.2-4 4.2-2.7l11.4 7.6a20 20 0 0 1 10.4 0l11.4-7.6c2-1.3 4.5.3 4.2 2.7l-2.3 18.9A21 21 0 0 1 54 38c0 11.6-9.8 19-22 19s-22-7.4-22-19a21 21 0 0 1 3.5-10.5z';
  const FACES = [
    '<path d="M18.5 38q5-6 10 0M35.5 38q5-6 10 0" fill="none" stroke="#16161b" stroke-width="3.2" stroke-linecap="round"/><path d="M26.5 46.5q5.5 5 11 0" fill="none" stroke="#16161b" stroke-width="2.6" stroke-linecap="round"/>',
    '<ellipse cx="23.6" cy="37" rx="3.4" ry="4.5" fill="#16161b"/><ellipse cx="40.4" cy="37" rx="3.4" ry="4.5" fill="#16161b"/><path d="M29.4 44.6h5.2l-2.6 2.8z" fill="#16161b"/>',
    '<path d="M19.5 35.5h8.5M36 35.5h8.5" stroke="#16161b" stroke-width="3" stroke-linecap="round"/><ellipse cx="23.8" cy="38.2" rx="2.8" ry="2.4" fill="#16161b"/><ellipse cx="40.2" cy="38.2" rx="2.8" ry="2.4" fill="#16161b"/><path d="M27.5 48h9" stroke="#16161b" stroke-width="2.6" stroke-linecap="round"/>',
    '<path d="M17.5 30.5l10 4.5M46.5 30.5l-10 4.5" stroke="#16161b" stroke-width="3.4" stroke-linecap="round"/><ellipse cx="23.8" cy="39" rx="2.8" ry="3.2" fill="#16161b"/><ellipse cx="40.2" cy="39" rx="2.8" ry="3.2" fill="#16161b"/><path d="M26.5 50q5.5-5 11 0" fill="none" stroke="#16161b" stroke-width="2.8" stroke-linecap="round"/>'
  ];
  const FUR = ['#ffb35c', '#ff9a3c', '#ff7d2e', '#ff5a2e'];
  const REASON = { hand: 'von dir geparkt', runde: 'aus der Aufräumrunde', schlaf: 'eingeschlafen' };

  const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };
  function ago(ts) {
    const min = Math.max(0, Math.round((Date.now() - ts) / 60000));
    if (min < 60) return min < 2 ? 'gerade eben' : `vor ${min} Min.`;
    const h = Math.round(min / 60);
    if (h < 24) return `vor ${h} Std.`;
    const d = Math.round(h / 24);
    return d === 1 ? 'gestern' : `vor ${d} Tagen`;
  }

  async function render() {
    const data = await katti.korb();
    if (!data) return;
    const { items, stats, mood } = data;
    $('#cat').innerHTML = `<svg viewBox="0 0 64 64"><path d="${HEAD}" fill="${FUR[mood.level]}"/>${FACES[mood.level]}</svg>`;
    $('#mood').textContent = mood.text;
    $('#rank').textContent = stats.nextRank
      ? `Rang: ${stats.rank} · noch ${stats.toNext} 🐟 bis „${stats.nextRank}“`
      : `Rang: ${stats.rank} – höher geht's nicht!`;
    const span = stats.nextRank ? stats.treats + stats.toNext : stats.treats || 1;
    $('#progress').style.width = Math.min(100, Math.round((stats.treats / span) * 100)) + '%';
    $('#treats').textContent = stats.treats;
    $('#streak').textContent = stats.streak;
    $('#cleared').textContent = stats.cleared;
    $('#count').textContent = items.length;

    const ul = $('#list');
    ul.innerHTML = '';
    if (!items.length) {
      ul.innerHTML = '<li class="empty">Der Korb ist leer. Katti hat es sich drin gemütlich gemacht. 😺</li>';
      return;
    }
    for (const item of items) {
      const li = document.createElement('li');
      li.className = 'row';
      const img = document.createElement('img');
      img.className = 'fav';
      img.alt = '';
      img.src = item.favicon || `https://icons.duckduckgo.com/ip3/${encodeURIComponent(hostOf(item.url))}.ico`;
      img.addEventListener('error', () => { img.style.visibility = 'hidden'; });
      const main = document.createElement('a');
      main.className = 'main';
      main.href = '#';
      main.title = item.url;
      const b = document.createElement('b');
      b.textContent = item.title || hostOf(item.url);
      const s = document.createElement('span');
      s.textContent = `${hostOf(item.url)} · ${REASON[item.reason] || 'geparkt'} ${ago(item.t)}`;
      main.append(b, s);
      const open = async (e) => { e.preventDefault(); await katti.korbOpen(item.id); render(); };
      main.addEventListener('click', open);
      const btn = document.createElement('button');
      btn.className = 'btn small open';
      btn.textContent = 'Öffnen';
      btn.addEventListener('click', open);
      const x = document.createElement('button');
      x.className = 'x';
      x.title = 'Aus dem Korb entfernen';
      x.textContent = '×';
      x.addEventListener('click', async () => { await katti.korbRemove(item.id); render(); });
      li.append(img, main, btn, x);
      ul.appendChild(li);
    }
  }

  $('#round').addEventListener('click', () => katti.startRound());
  $('#clear').addEventListener('click', () => {
    $('#clear').hidden = true; $('#clearok').hidden = false;
    setTimeout(() => { $('#clear').hidden = false; $('#clearok').hidden = true; }, 5000);
  });
  $('#clearok').addEventListener('click', async () => { await katti.korbClear(); $('#clear').hidden = false; $('#clearok').hidden = true; render(); });

  if (katti) {
    render();
    katti.onConfig(() => render());
  }
})();
