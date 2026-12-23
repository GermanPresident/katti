'use strict';
(() => {
  const katti = window.katti;
  const $ = (s) => document.querySelector(s);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const size = (n) => (!n ? '' : n >= 1e9 ? (n / 1e9).toFixed(1).replace('.', ',') + ' GB' : n >= 1e6 ? (n / 1e6).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB');
  const when = (t) => new Date(t).toLocaleString('de-DE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  function describe(e) {
    const from = e.from ? ' · ' + e.from : '';
    switch (e.state) {
      case 'held': return `Gestoppt${e.total ? ' · ' + size(e.total) : ''}${from}${e.risky ? ' · Achtung, Programm' : ''}`;
      case 'progressing': return `${size(e.received) || '0 KB'}${e.total ? ' von ' + size(e.total) : ''}${from}`;
      case 'paused': return `Pause bei ${size(e.received) || '0 KB'}${e.total ? ' von ' + size(e.total) : ''}${from}`;
      case 'completed': return `${e.exists ? size(e.total || e.received) : 'Datei wurde verschoben oder gelöscht'}${from} · ${when(e.t)}`;
      case 'stopped': return `Verworfen${from} · ${when(e.t)}`;
      case 'cancelled': return `Abgebrochen${from} · ${when(e.t)}`;
      default: return `Nicht fertig geladen${from} · ${when(e.t)}`;
    }
  }
  const BUTTONS = {
    held: [['laden', 'Laden', 'primary'], ['verwerfen', 'Verwerfen']],
    progressing: [['pause', 'Pause'], ['abbrechen', 'Abbrechen']],
    paused: [['weiter', 'Weiter', 'primary'], ['abbrechen', 'Abbrechen']],
    completed: [['zeigen', 'Im Ordner zeigen']]
  };

  async function act(id, action) {
    const r = await katti.downloads.act(id, action);
    if (r) render(r.list);
  }

  function render(list) {
    const ul = $('#list');
    ul.textContent = '';
    const running = list.filter((e) => e.state === 'progressing').length;
    const held = list.filter((e) => e.state === 'held').length;
    $('#count').textContent = [held ? `${held} gestoppt` : '', running ? `${running} lädt gerade` : '', `${list.length} in der Liste`].filter(Boolean).join(' · ');
    $('#clear').disabled = !list.length;
    if (!list.length) { ul.append(el('li', 'empty', 'Noch keine Downloads. Geladene Dateien stehen dann hier.')); return; }
    for (const e of list) {
      const li = el('li', 'row' + (e.state === 'held' ? ' held' : ''));
      li.append(el('span', 'kind', (/\.([a-z0-9]{1,5})$/i.exec(e.name) || ['', '?'])[1].toUpperCase()));
      const main = el('div', 'main');
      const b = el('b', e.state === 'completed' && !e.exists ? 'gone' : '', e.name);
      if (e.state === 'completed' && e.exists) {
        const open = el('button', 'name');
        open.title = 'Datei öffnen';
        open.append(b);
        open.addEventListener('click', () => act(e.id, 'oeffnen'));
        main.append(open);
      } else main.append(b);
      main.append(el('span', 'state', describe(e)));
      if (['progressing', 'paused'].includes(e.state) && e.total) {
        const bar = el('div', 'dl-bar'); const i = el('i'); i.style.width = Math.round((e.received / e.total) * 100) + '%'; bar.append(i); main.append(bar);
      }
      li.append(main);
      const box = el('div', 'buttons');
      const buttons = e.state === 'completed' && !e.exists ? [['nochmal', 'Nochmal laden']] : BUTTONS[e.state] || [['nochmal', 'Nochmal laden']];
      for (const [action, label, cls] of buttons) {
        if (action === 'nochmal' && !e.url) continue;
        const btn = el('button', 'btn small ' + (cls || ''), label);
        btn.addEventListener('click', () => act(e.id, action));
        box.append(btn);
      }
      li.append(box);
      if (!['held', 'progressing', 'paused'].includes(e.state)) {
        const x = el('button', 'x', '×');
        x.title = 'Aus der Liste entfernen';
        x.addEventListener('click', () => act(e.id, 'entfernen'));
        li.append(x);
      }
      ul.append(li);
    }
  }

  $('#folder').addEventListener('click', () => katti.downloads.folder());
  $('#clear').addEventListener('click', async () => render(await katti.downloads.clear()));
  $('#stop').addEventListener('change', (e) => katti.setConfig({ downloadStop: e.target.checked }));
  katti.onConfig((c) => { $('#stop').checked = !!c.downloadStop; });
  katti.downloads.onChange(render);
  katti.downloads.list().then(render);
  katti.getConfig().then((c) => { $('#stop').checked = !!(c && c.downloadStop); });
})();
