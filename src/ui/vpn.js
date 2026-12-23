'use strict';
/* Länder-Auswahl: Schalter, Suche, Länder. Ein Klick auf ein Land verbindet sofort. */
(() => {
  const api = window.kattiVpn;
  const $ = (s) => document.querySelector(s);
  let st = null;
  let pending = '';   // Land, für das noch der Hinweis zum Tor-Weg offen ist
  let fresh = '';     // gerade hinzugefügte Verbindung
  let sel = -1;       // mit den Pfeiltasten gewählt
  let switched = false; // in dieser Runde neu verbunden → „Seite neu laden“ anbieten
  let listKey = '';

  const flagUrl = (cc) => `katti://flaggen/${cc.toLowerCase()}.svg`;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

  function say(text, bad) {
    $('#msg').hidden = !text;
    $('#msg').textContent = text || '';
    $('#msg').className = bad ? 'bad' : '';
  }

  // ── Kopf ──────────────────────────────────────
  function renderHead() {
    const phase = st.enabled ? st.phase : 'aus';
    const busy = phase === 'verbindet' || phase === 'verbindet-test';
    const chosen = all().find((e) => e.id === st.active);
    const land = (st.enabled && st.land) || (chosen && chosen.land) || '';
    $('#head').className = phase;
    $('#title').textContent = phase === 'verbunden' ? land || 'Verbunden'
      : phase === 'fehler' ? 'Nicht verbunden'
      : busy ? `Verbinde${land ? ': ' + land : ''} …`
      : 'VPN ist aus';
    const slow = st.kind === 'tor';
    $('#sub').textContent = phase === 'verbunden' ? `${st.ip ? 'Deine Adresse: ' + st.ip : 'VPN ist an'}${slow ? ' · über Tor' : ''}`
      : phase === 'fehler' ? `${st.error} Bis dahin geht nichts ins Internet.`
      : busy ? (slow && st.phase === 'verbindet' && st.progress < 100 ? `Baut den Weg auf: ${st.progress} %` : 'Gleich fertig')
      : land ? `Zuletzt: ${land}` : 'Klick auf ein Land zum Verbinden';
    const cc = (st.enabled && st.code) || (chosen && chosen.cc) || '';
    $('#headflag').hidden = !cc;
    if (cc) $('#headflag').src = flagUrl(cc);
    $('#power').setAttribute('aria-checked', String(!!st.enabled));
    $('#bar').hidden = !busy;
    $('#bar i').style.width = (slow ? Math.max(4, st.progress) : phase === 'verbindet-test' ? 70 : 30) + '%';
    $('#after').hidden = !(phase === 'verbunden' && switched);
  }

  // ── Liste ─────────────────────────────────────
  const all = () => (st ? [...st.fast, ...st.tor] : []);

  function row(e, recent) {
    const active = st.enabled && st.active === e.id;
    const b = el('button', 'land' + (active ? ' on' : '') + (fresh === e.id ? ' new' : ''));
    b.dataset.id = e.id;
    b.setAttribute('role', 'option');
    b.setAttribute('aria-selected', String(active));
    if (e.cc) {
      const img = el('img'); img.alt = ''; img.src = flagUrl(e.cc);
      b.append(img);
    } else b.append(el('span', 'noflag'));
    const name = el('span', 'name', e.land);
    if (e.server && e.server !== e.land) name.append(el('small', '', e.server));
    else if (e.leer) { b.classList.add('leer'); name.append(el('small', '', 'Gerade kein Server ohne Konto')); }
    else if (recent && !e.server) name.append(el('small', '', 'ohne Konto'));
    b.append(name);
    if (active) b.append(el('span', 'mark' + (st.phase === 'verbunden' ? ' good' : ''), st.phase === 'verbunden' ? 'verbunden' : st.phase === 'fehler' ? 'nochmal' : '…'));
    b.addEventListener('click', () => choose(e.id));
    return b;
  }

  function group(title, text) {
    const g = el('div', 'group');
    g.append(el('b', '', title));
    if (text) g.append(el('span', '', text));
    return g;
  }

  function renderList() {
    const q = $('#search').value.trim().toLowerCase();
    const key = JSON.stringify([q, st.fast, st.tor, st.recent, st.active, st.enabled, st.phase, fresh]);
    if (key === listKey) return;
    listKey = key;
    const box = $('#list');
    const top = box.scrollTop;
    const hit = (e) => !q || e.search.includes(q) || e.land.toLowerCase().includes(q);
    const fast = st.fast.filter(hit);
    const tor = st.tor.filter(hit);
    box.textContent = '';
    // Das verbundene Land steht schon oben, hier nur die anderen zum schnellen Zurückspringen.
    const recent = q ? [] : st.recent.filter((e) => !(st.enabled && e.id === st.active)).slice(0, 3);
    if (recent.length) {
      box.append(group('Zuletzt benutzt'));
      for (const e of recent) box.append(row(e, true));
    }
    if (fast.length) {
      box.append(group('Schnell', 'Mit deinen VPN-Dateien'));
      for (const e of fast) box.append(row(e));
    } else if (!q) {
      const tip = el('div', 'tip');
      const b = el('button', 'link', 'Einrichten');
      b.title = 'Zeigt Schritt für Schritt, wie du ein schnelles Land hinzufügst';
      b.addEventListener('click', () => api.settings());
      tip.append(el('span', '', 'Volles Tempo gibt es mit einem VPN-Konto, z. B. kostenlos bei Proton VPN.'), b);
      box.append(tip);
    }
    if (tor.length) {
      box.append(group('Ohne Konto', 'Geht sofort, ist aber langsamer (über Tor)'));
      for (const e of tor) box.append(row(e));
    }
    if (q && !fast.length && !tor.length) box.append(el('div', 'empty', 'Dieses Land ist nicht dabei. Mit einer VPN-Datei für das Land kannst du es hinzufügen.'));
    box.scrollTop = top;
    mark(q ? 0 : -1);
    const n = fresh && box.querySelector('.new');
    if (n) n.scrollIntoView({ block: 'center' });
  }

  function mark(i) {
    const rows = [...document.querySelectorAll('.land')];
    rows.forEach((r) => r.classList.remove('sel'));
    sel = rows.length ? Math.max(-1, Math.min(rows.length - 1, i)) : -1;
    if (sel >= 0) { rows[sel].classList.add('sel'); rows[sel].scrollIntoView({ block: 'nearest' }); }
  }

  // ── Aktionen ──────────────────────────────────
  function askTor(id) {
    const e = all().find((x) => x.id === id);
    pending = id;
    $('#asktitle').textContent = `${e ? e.land : 'Dieses Land'} ohne Konto`;
    $('#ask').hidden = false;
    $('#pick').hidden = true;
    $('#askyes').focus();
  }
  function endAsk() {
    pending = '';
    $('#ask').hidden = true;
    $('#pick').hidden = false;
    $('#search').focus();
  }

  async function choose(id) {
    say('');
    fresh = '';
    if (id.startsWith('tor:') && !st.torOk) return askTor(id);
    if (!(st.enabled && st.active === id && st.phase === 'verbunden')) switched = true;
    const r = await api.connect(id);
    if (r && !r.ok) say(r.error, true);
  }

  $('#askyes').addEventListener('click', async () => {
    const id = pending;
    await api.acceptTor();
    st.torOk = true;
    endAsk();
    choose(id);
  });
  $('#askno').addEventListener('click', endAsk);
  $('#power').addEventListener('click', async () => {
    say('');
    if (!st.enabled && !st.usable && !st.fast.length) { $('#search').focus(); return say('Wähl zuerst ein Land aus.'); }
    if (!st.enabled && st.active.startsWith('tor:') && !st.torOk) return askTor(st.active);
    if (!st.enabled) switched = true;
    const r = await api.power(!st.enabled);
    if (r && !r.ok) say(r.error, true);
  });
  $('#add').addEventListener('click', async () => {
    const r = await api.addFiles();
    if (!r) return;
    if (r.errors.length) say(r.errors.join(' · '), true);
    else if (r.added) say(r.added === 1 ? 'Hinzugefügt. Ein Klick auf das Land verbindet.' : `${r.added} Verbindungen hinzugefügt.`);
  });
  $('#settings').addEventListener('click', () => api.settings());
  $('#reload').addEventListener('click', () => api.reloadPage());
  $('#search').addEventListener('input', renderList);
  $('#search').addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); mark(sel + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); mark(Math.max(0, sel - 1)); }
    else if (e.key === 'Enter') { const r = document.querySelectorAll('.land')[sel]; if (r) choose(r.dataset.id); }
  });

  function show(next) {
    if (!next) return;
    st = next;
    if (next.neu) { // frisch geöffnet
      $('#search').value = '';
      switched = false;
      fresh = '';
      listKey = '';
      say('');
      endAsk();
      $('#list').scrollTop = 0;
      if (next.hinweis && next.hinweis.startsWith('neu:')) { fresh = next.hinweis.slice(4); say('Hinzugefügt. Ein Klick auf das Land verbindet.'); }
      else if (next.hinweis) askTor(next.hinweis);
    }
    renderHead();
    renderList();
  }
  api.onState(show);
  api.load().then((s) => { if (!st) show({ ...s, neu: true }); });
})();
