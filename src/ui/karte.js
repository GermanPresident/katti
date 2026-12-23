'use strict';
(() => {
  const api = window.kattiKarte;
  const $ = (s) => document.querySelector(s);
  const ICONS = {
    suche: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
    seite: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    tab: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><path d="M3.5 9.5h17M10 5v4.5"/>',
    lesezeichen: '<path d="M12 3.6l2.55 5.2 5.75.83-4.16 4.05.98 5.72L12 16.7l-5.12 2.7.98-5.72L3.7 9.63l5.75-.83z"/>',
    verlauf: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'
  };

  function ago(t) {
    const min = Math.round((Date.now() - t) / 60000);
    if (min < 1) return 'gerade eben angesehen';
    if (min < 60) return `vor ${min} Min. angesehen`;
    const h = Math.round(min / 60);
    if (h < 24) return `vor ${h} Std. angesehen`;
    const d = Math.round(h / 24);
    return d === 1 ? 'gestern angesehen' : `vor ${d} Tagen angesehen`;
  }

  api.onTab((t) => {
    $('#list').hidden = true;
    $('#title').textContent = t.title;
    $('#host').textContent = t.host;
    const facts = [...t.facts];
    if (t.seen) facts.push(ago(t.seen));
    $('#facts').textContent = facts.join(' · ');
    $('#facts').hidden = !facts.length;
    $('#thumb').hidden = !t.thumb;
    if (t.thumb) $('#thumb').src = t.thumb; else $('#thumb').removeAttribute('src');
    $('#tab').hidden = false;
  });

  api.onSuggest((list) => {
    $('#tab').hidden = true;
    const box = $('#list');
    box.textContent = '';
    list.forEach((e, i) => {
      const row = document.createElement('div');
      row.className = 'zeile ' + e.art;
      row.setAttribute('role', 'option');
      row.innerHTML = `<svg viewBox="0 0 24 24">${ICONS[e.art] || ICONS.seite}</svg>`;
      const b = document.createElement('b'); b.textContent = e.title;
      const s = document.createElement('span'); s.textContent = e.sub;
      row.append(b, s);
      row.addEventListener('mousedown', (ev) => { ev.preventDefault(); if (ev.button === 0) api.pick(i); });
      box.append(row);
    });
    box.hidden = false;
    mark(0);
  });
  function mark(i) {
    [...document.querySelectorAll('.zeile')].forEach((r, n) => { r.classList.toggle('an', n === i); r.setAttribute('aria-selected', String(n === i)); });
  }
  api.onMark(mark);
})();
