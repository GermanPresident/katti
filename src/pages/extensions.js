'use strict';
(() => {
  const katti = window.katti;
  const $ = (s) => document.querySelector(s);
  let busy = false;

  function showError(text) {
    const el = $('#status');
    el.textContent = text || '';
    el.hidden = !text;
  }

  async function render(data) {
    data = data || await katti.extensions();
    if (!data) return;
    const { installed, recommended, status } = data;
    if (status && status.error && !(status.apis && status.store)) showError('Hinweis: ' + status.error);

    const ul = $('#installed');
    ul.innerHTML = '';
    if (!installed.length) ul.innerHTML = '<li class="empty">Noch keine Erweiterungen installiert.</li>';
    for (const ext of installed) {
      const li = document.createElement('li');
      li.className = 'row';
      const img = document.createElement('img');
      img.className = 'ext-icon';
      img.alt = '';
      img.src = ext.icon;
      img.addEventListener('error', () => { img.style.visibility = 'hidden'; });
      const main = document.createElement('div');
      main.className = 'main';
      const b = document.createElement('b');
      b.textContent = ext.name;
      const s = document.createElement('span');
      s.textContent = [ext.version ? 'Version ' + ext.version : '', ext.description].filter(Boolean).join(' · ');
      main.append(b, s);
      const rm = document.createElement('button');
      rm.className = 'btn small danger';
      rm.textContent = 'Entfernen';
      rm.addEventListener('click', async () => {
        if (busy) return;
        busy = true; rm.disabled = true; rm.textContent = 'Entferne …';
        const res = await katti.removeExtension(ext.id);
        busy = false;
        if (!res || !res.ok) showError('Entfernen fehlgeschlagen: ' + ((res && res.error) || 'unbekannt'));
        render();
      });
      li.append(img, main, rm);
      ul.appendChild(li);
    }

    const ids = new Set(installed.map((e) => e.id));
    const grid = $('#recommended');
    grid.innerHTML = '';
    for (const rec of recommended) {
      const card = document.createElement('div');
      card.className = 'rec';
      const b = document.createElement('b');
      b.textContent = rec.name;
      const p = document.createElement('p');
      p.textContent = rec.text;
      const btn = document.createElement('button');
      btn.className = 'btn small' + (ids.has(rec.id) ? '' : ' primary');
      btn.textContent = ids.has(rec.id) ? '✓ Installiert' : 'Hinzufügen';
      btn.disabled = ids.has(rec.id);
      btn.addEventListener('click', async () => {
        if (busy) return;
        busy = true; btn.disabled = true; btn.textContent = 'Wird installiert …';
        showError('');
        const res = await katti.installExtension(rec.id);
        busy = false;
        if (!res || !res.ok) {
          showError(`„${rec.name}“ konnte nicht installiert werden: ${(res && res.error) || 'unbekannter Fehler'}`);
          btn.disabled = false; btn.textContent = 'Nochmal versuchen';
          return;
        }
        render();
      });
      card.append(b, p, btn);
      grid.appendChild(card);
    }
  }

  $('#store').addEventListener('click', () => katti.openStore());
  if (katti) {
    render();
    katti.onConfig(() => { if (!busy) render(); });
  }
})();
