'use strict';
(() => {
  const katti = window.katti;
  const $ = (sel) => document.querySelector(sel);
  let cfg = null;
  let dnsPicking = false; // „Eigener DoH-Server“ gewählt, aber noch nicht geprüft

  const PRESETS = [
    { name: 'Claude', url: 'https://claude.ai/new' },
    { name: 'ChatGPT', url: 'https://chatgpt.com/' },
    { name: 'Gemini', url: 'https://gemini.google.com/app' },
    { name: 'Perplexity', url: 'https://www.perplexity.ai/' }
  ];

  const PERM_NAMES = {
    media: 'Mikrofon/Kamera',
    geolocation: 'Standort',
    notifications: 'Benachrichtigungen',
    'clipboard-read': 'Zwischenablage lesen',
    'display-capture': 'Bildschirm aufnehmen',
    openExternal: 'Programme öffnen',
    midi: 'MIDI',
    midiSysex: 'MIDI-Steuerung',
    'idle-detection': 'Anwesenheit',
    hid: 'Eingabegeräte',
    serial: 'Serielle Geräte',
    usb: 'USB-Geräte',
    fileSystem: 'Dateien',
    'speaker-selection': 'Lautsprecher'
  };

  async function save(patch) {
    const next = await katti.setConfig(patch);
    if (next) { cfg = next; render(); }
  }

  function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v);
    }
    for (const c of children) if (c != null) node.append(c);
    return node;
  }

  function hostOf(url) {
    try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; }
  }

  // ── Bereiche ─────────────────────────────────
  function renderEngines() {
    const box = $('#engines');
    box.innerHTML = '';
    for (const eng of cfg.engines.filter((e) => e.webSearch)) {
      const active = eng.id === cfg.searchEngine;
      const radio = el('input', { type: 'radio', name: 'engine', value: eng.id });
      radio.checked = active;
      radio.addEventListener('change', () => save({ searchEngine: eng.id }));
      box.append(el('label', { class: 'engine' + (active ? ' active' : '') }, radio,
        el('div', {}, el('b', { text: eng.name }), el('span', { text: eng.info }))));
    }
    const bangs = $('#bangs');
    bangs.innerHTML = '';
    for (const eng of cfg.engines) {
      bangs.append(el('span', { class: 'bang' }, el('kbd', { text: '!' + eng.bangs[0] }), eng.name));
    }
  }

  function renderAdblock() {
    $('#adblock').checked = !!cfg.adblock;
    $('#ytblock').checked = cfg.youtubeAdblock !== false;
    $('#cookiebanner').checked = cfg.cookieBanner !== false;
    $('#httpsonly').checked = cfg.httpsOnly !== false;
    $('#danger').checked = cfg.dangerProtection !== false;
    const ds = cfg.dangerStatus || {};
    $('#dangerinfo').textContent = ds.ready
      ? `Blockt ${ds.count.toLocaleString('de-DE')} bekannte Schadsoftware- und Betrugsseiten (Listen von malware-filter, die auch uBlock Origin nutzt). Täglich aktualisiert.`
      : 'Blockt bekannte Schadsoftware- und Betrugsseiten. Die Liste wird gerade geladen …';
    const st = cfg.adblockStatus || {};
    let text = 'Aus';
    if (st.enabled) {
      text = st.mode === 'ghostery' ? 'Läuft mit vollen Filterlisten'
        : st.mode === 'einfach' ? 'Läuft mit der eingebauten Basisliste (Filterlisten nicht erreichbar)'
          : 'Startet …';
      text += ` · ${st.total || 0} Anfragen seit dem Start blockiert`;
    }
    $('#adstatus').textContent = text;
    $('#restartbanner').hidden = !cfg.needsRestart;
  }

  function renderSidebar() {
    const input = $('#sidebarurl');
    if (document.activeElement !== input) input.value = cfg.sidebarUrl || '';
    const box = $('#presets');
    box.innerHTML = '';
    for (const p of PRESETS) {
      const active = hostOf(cfg.sidebarUrl) === hostOf(p.url);
      box.append(el('button', {
        class: 'chip' + (active ? ' active' : ''), type: 'button', text: p.name,
        onclick: () => save({ sidebarUrl: p.url })
      }));
    }
    const range = $('#sidebarwidth');
    if (document.activeElement !== range) range.value = cfg.sidebarWidth || 420;
    $('#widthlabel').textContent = `${range.value} Pixel`;
  }

  function renderLinks() {
    const list = $('#links');
    list.innerHTML = '';
    if (!cfg.quickLinks.length) {
      list.append(el('li', { class: 'empty', text: 'Noch keine Schnellzugriffe.' }));
      return;
    }
    cfg.quickLinks.forEach((link, i) => {
      const move = (delta) => {
        const links = cfg.quickLinks.slice();
        const [item] = links.splice(i, 1);
        links.splice(i + delta, 0, item);
        save({ quickLinks: links });
      };
      const up = el('button', { class: 'iconbtn', title: 'Nach oben', text: '↑', onclick: () => move(-1) });
      const down = el('button', { class: 'iconbtn', title: 'Nach unten', text: '↓', onclick: () => move(1) });
      up.disabled = i === 0;
      down.disabled = i === cfg.quickLinks.length - 1;
      const img = el('img', { alt: '', src: `https://icons.duckduckgo.com/ip3/${encodeURIComponent(hostOf(link.url))}.ico` });
      img.addEventListener('error', () => { img.style.visibility = 'hidden'; });
      list.append(el('li', {},
        img,
        el('div', { class: 'grow' }, el('b', { text: link.title }), el('span', { text: link.url })),
        up, down,
        el('button', {
          class: 'iconbtn del', title: 'Entfernen', text: '×',
          onclick: () => save({ quickLinks: cfg.quickLinks.filter((_, j) => j !== i) })
        })
      ));
    });
  }

  function renderPerms() {
    const list = $('#perms');
    list.innerHTML = '';
    const entries = [];
    for (const [origin, perms] of Object.entries(cfg.permissions || {})) {
      for (const [perm, allowed] of Object.entries(perms)) entries.push({ origin, perm, allowed });
    }
    if (!entries.length) {
      list.append(el('li', { class: 'empty', text: 'Noch nichts gespeichert.' }));
      return;
    }
    for (const { origin, perm, allowed } of entries) {
      list.append(el('li', {},
        el('div', { class: 'grow' }, el('b', { text: hostOf(origin) }), el('span', { text: PERM_NAMES[perm] || perm })),
        el('span', { class: 'tag ' + (allowed ? 'yes' : 'no'), text: allowed ? 'Erlaubt' : 'Blockiert' }),
        el('button', {
          class: 'iconbtn del', title: 'Vergessen', text: '×',
          onclick: () => {
            const next = JSON.parse(JSON.stringify(cfg.permissions));
            delete next[origin][perm];
            if (!Object.keys(next[origin]).length) delete next[origin];
            save({ permissions: next });
          }
        })
      ));
    }
  }

  function renderUpdates() {
    const u = cfg.update || {};
    $('#curversion').textContent = (cfg.versions && cfg.versions.katti) || '';
    const texts = {
      aktuell: 'Du hast die neueste Version.',
      sucht: 'Suche nach Updates …',
      laedt: `Update ${u.version || ''} wird geladen … ${u.percent || 0} %`,
      bereit: `Version ${u.version || ''} ist bereit. Wird beim Beenden installiert.`,
      verfuegbar: `Version ${u.version || ''} ist da – auf dem Mac bitte kurz von Hand installieren.`,
      fehler: 'Update-Prüfung fehlgeschlagen' + (u.error ? `: ${u.error}` : '.'),
      entwicklung: 'Testmodus – automatische Updates gibt es nur in der installierten App.',
      'ohne-quelle': 'Selbst gebaut – automatische Updates gibt es, wenn Katti über GitHub gebaut wird.',
      aus: ''
    };
    $('#updstatus').textContent = texts[u.state] || '';
    $('#updapply').hidden = !(u.state === 'bereit' || u.state === 'verfuegbar');
    $('#updapply').textContent = u.state === 'verfuegbar' ? 'Herunterladen' : 'Jetzt neu starten';
    $('#updcheck').disabled = !(u.state === 'aktuell' || u.state === 'fehler');

    const w = cfg.widevine || {};
    const wv = {
      bereit: 'Bereit' + (w.version ? ` (Version ${w.version})` : ''),
      laedt: 'Wird beim ersten Start geladen …',
      fehler: 'Konnte nicht geladen werden' + (w.error ? `: ${w.error}` : ''),
      fehlt: 'Nicht enthalten – diese Katti-Version läuft ohne castLabs-Electron.'
    };
    $('#wvstatus').textContent = wv[w.state] || '';
  }

  function renderTidy() {
    const range = $('#budget');
    if (document.activeElement !== range) range.value = cfg.tabBudget || 10;
    $('#budgetlabel').textContent = `Ab ${range.value} Tabs wird Katti nervös.`;
    $('#sleep').value = String(cfg.sleepHours || 6);
    $('#autokorb').value = String(cfg.autoKorbHours || 0);
    const st = cfg.stats || {};
    $('#tidystats').textContent = `Bisher: ${st.treats || 0} 🐟 · Rang ${st.rank || 'Kätzchen'}${st.streak ? ` · ${st.streak} Tage Serie 🔥` : ''}.`;
  }

  function renderNet() {
    const n = cfg.net || {};
    const p = n.proxy || {};
    const editing = document.activeElement && $('#proxybox').contains(document.activeElement);
    $('#netmode').value = p.mode === 'proxy' ? 'proxy' : 'direkt';
    $('#proxybox').hidden = $('#netmode').value !== 'proxy';
    if (!editing) {
      $('#ptype').value = p.type || 'socks5';
      $('#phost').value = p.host || '';
      $('#pport').value = p.port || '';
      $('#puser').value = p.user || '';
      $('#ppass').value = '';
      $('#ppass').placeholder = p.hasPass ? '•••••••• (gespeichert)' : 'optional';
    }
    const dns = $('#dns');
    if (!dns.options.length) {
      for (const d of n.dnsProviders || []) {
        const o = document.createElement('option');
        o.value = d.id; o.textContent = d.name;
        dns.appendChild(o);
      }
    }
    if (!dnsPicking) dns.value = n.dns || 'aus';
    const shown = dns.value;
    $('#dnscustombox').hidden = shown !== 'eigener';
    if (document.activeElement !== $('#dnscustom') && !$('#dnscustom').value) $('#dnscustom').value = n.dnsCustom || '';
    for (const el of document.querySelectorAll('.dohonly')) el.hidden = (n.dns || 'aus') === 'aus';
    $('#dnsstrict').checked = n.dnsStrict !== false;
    let host = '';
    try { host = n.dnsActive ? new URL(n.dnsActive.replace(/\{\?dns\}$/, '')).host : ''; } catch { host = ''; }
    $('#dnsinfo').textContent = host
      ? `Aktiv: ${host} · ${n.dnsStrict !== false ? 'nur verschlüsselt' : 'mit Ausweichen aufs Router-DNS'}. Dein Internetanbieter sieht nicht mehr, welche Seiten du aufrufst.`
      : 'Fragt Webadressen verschlüsselt per HTTPS ab statt im Klartext beim Router. Dein Internetanbieter sieht dann nicht mehr, welche Seiten du aufrufst.';
    const t = n.tor || {};
    const texts = {
      aus: t.available ? 'Bereit – startet, sobald du einen Tor-Tab öffnest.' : 'In dieser Version nicht enthalten.',
      startet: `Verbindet … ${t.progress || 0} %`,
      bereit: 'Verbunden.',
      fehler: 'Fehler: ' + (t.error || 'unbekannt'),
      fehlt: 'In dieser Version nicht enthalten.'
    };
    $('#torstatus').textContent = texts[t.state] || '';
    $('#tortab').disabled = !t.available;
    $('#iptor').disabled = !t.available;
  }

  function renderAbout() {
    const v = cfg.versions || {};
    $('#about').textContent = `Katti ${v.katti || ''} · Chromium ${v.chrome || ''} · Electron ${v.electron || ''}`;
  }

  function applyPlatform() {
    if (cfg.platform !== 'darwin') return;
    for (const k of document.querySelectorAll('kbd')) {
      if (k.textContent === 'Strg') k.textContent = '⌘';
      if (k.textContent === 'Umschalt') k.textContent = '⇧';
    }
    $('#backkey').innerHTML = '<kbd>⌘</kbd>+<kbd>[</kbd>';
  }

  let translateLangs = null;
  async function renderTranslate() {
    const sel = $('#translateto');
    if (!translateLangs) {
      translateLangs = [];
      try { translateLangs = await katti.translateLanguages(); } catch { translateLangs = []; }
      if (!translateLangs.length) translateLangs = [{ code: 'de', name: 'Deutsch' }, { code: 'en', name: 'Englisch' }];
      sel.textContent = '';
      for (const l of translateLangs) {
        const o = document.createElement('option');
        o.value = l.code; o.textContent = l.name;
        sel.appendChild(o);
      }
    }
    if (document.activeElement !== sel) sel.value = cfg.translateTo || 'de';
    const st = cfg.translateStorage || { bytes: 0, files: 0 };
    $('#translatestorage').textContent = st.files
      ? `${Math.round(st.bytes / 1e6)} MB auf diesem Rechner`
      : 'Noch keine – das erste wird beim ersten Übersetzen geladen.';
    $('#translateclear').disabled = !st.files;
  }

  // ── Katti-VPN ──
  function vpnMsg(text, kind) {
    const el = $('#vpnmsg');
    el.hidden = !text;
    el.textContent = text || '';
    el.className = 'text small ' + (kind || '');
  }
  function renderVpn(v) {
    if (!v) return;
    const st = $('#vpnstate');
    const phase = v.enabled ? v.phase : 'aus';
    st.className = phase === 'verbunden' ? 'vpnstate-on' : phase === 'fehler' ? 'vpnstate-bad' : '';
    st.textContent = !v.available ? 'Der VPN-Baustein fehlt in dieser Katti-Version.'
      : phase === 'aus' ? (v.usable || v.profiles.length ? 'Aus.' : 'Aus. Wähl oben in der Leiste ein Land oder füg unten eine VPN-Datei hinzu.')
      : phase === 'verbunden' ? `Verbunden${v.profile ? ' mit ' + v.profile : ''}${v.ip ? ' · deine Adresse: ' + v.ip : ''}${v.land ? ' (' + v.land + ')' : ''}`
      : phase === 'fehler' ? `Nicht verbunden – Not-Aus aktiv. ${v.error || ''}`
      : 'Verbindet …';
    const on = $('#vpnon');
    on.checked = !!v.enabled;
    on.disabled = !v.enabled && !v.usable && !v.profiles.length;
    const box = $('#vpnprofiles');
    box.textContent = '';
    for (const p of v.profiles) {
      const row = document.createElement('div');
      row.className = 'vpnprofile';
      const radio = document.createElement('input');
      radio.type = 'radio'; radio.name = 'vpnprofile'; radio.checked = p.id === v.active;
      radio.title = 'Diesen Server benutzen';
      radio.addEventListener('change', async () => renderVpn(await katti.vpnSelect(p.id)));
      const text = document.createElement('div');
      text.className = 'grow';
      const name = document.createElement('b'); name.textContent = p.name;
      const sub = document.createElement('small'); sub.textContent = [p.land, p.endpoint].filter(Boolean).join(' · ');
      const flag = document.createElement('img');
      flag.alt = ''; flag.width = 24; flag.height = 18; flag.style.borderRadius = '3px';
      if (p.cc) flag.src = `katti://flaggen/${p.cc.toLowerCase()}.svg`; else flag.style.visibility = 'hidden';
      text.append(name, sub);
      const del = document.createElement('button');
      del.className = 'btn small'; del.textContent = 'Löschen';
      del.addEventListener('click', async () => {
        if (!confirm(`VPN-Verbindung „${p.name}“ löschen?`)) return;
        renderVpn(await katti.vpnRemove(p.id));
      });
      row.append(radio, flag, text, del);
      box.appendChild(row);
    }
    const logLines = (v.log || []).join('\n');
    $('#vpnlogbox').hidden = !logLines;
    $('#vpnlog').textContent = logLines;
  }
  async function addVpn(text, fileName) {
    vpnMsg('Prüfe die Datei …');
    const res = await katti.vpnAdd(text, fileName || '');
    if (!res || !res.ok) { vpnMsg((res && res.error) || 'Das hat nicht geklappt.', 'bad'); return false; }
    renderVpn(res.status);
    vpnMsg(`✓ „${res.profile.name}“ hinzugefügt.${res.status.enabled ? '' : ' Schalte das VPN oben ein.'}`, 'good');
    $('#vpnpaste').value = '';
    $('#vpnpastebox').hidden = true;
    return true;
  }
  async function readFiles(files) {
    const bad = [];
    let good = 0;
    for (const file of files) {
      if (file.size <= 20000 && await addVpn(await file.text(), file.name)) good++;
      else bad.push(file.name);
    }
    if (files.length > 1 || bad.length) {
      vpnMsg([good ? `✓ ${good} hinzugefügt.` : '', bad.length ? `Keine gültige WireGuard-Datei: ${bad.join(', ')}` : ''].filter(Boolean).join(' '), bad.length ? 'bad' : 'good');
    }
  }

  function render() {
    renderTranslate().catch(() => {});
    renderVpn(cfg.vpn);
    const name = $('#name');
    if (document.activeElement !== name) name.value = cfg.name || '';
    $('#restore').checked = !!cfg.restoreSession;
    $('#dlstop').checked = !!cfg.downloadStop;
    for (const box of document.querySelectorAll('[data-ruhe]')) box.checked = !!(cfg.ruhe || {})[box.dataset.ruhe];
    const ton = cfg.toene || {};
    $('#tonan').checked = !!ton.an;
    if (document.activeElement !== $('#tonlaut')) $('#tonlaut').value = ton.laut || 60;
    const sites = cfg.adblockOffSites || [];
    $('#adoffsites').hidden = !sites.length;
    $('#adofflist').replaceChildren(...sites.map((site) => el('button', { class: 'btn small', title: 'Werbung hier wieder blockieren', text: site + '  ×', onclick: async () => { cfg = await katti.adblockSiteOn(site); render(); } })));
    renderEngines();
    renderAdblock();
    renderSidebar();
    renderLinks();
    renderPerms();
    renderUpdates();
    renderTidy();
    renderNet();
    renderAbout();
  }

  // ── Eingaben ─────────────────────────────────
  $('#name').addEventListener('change', (e) => save({ name: e.target.value }));
  $('#adblock').addEventListener('change', (e) => save({ adblock: e.target.checked }));
  for (const box of document.querySelectorAll('[data-ruhe]')) box.addEventListener('change', () => save({ ruhe: { [box.dataset.ruhe]: box.checked } }));
  $('#dlstop').addEventListener('change', (e) => save({ downloadStop: e.target.checked }));
  $('#tonan').addEventListener('change', (e) => save({ toene: { an: e.target.checked } }));
  $('#tonlaut').addEventListener('change', async (e) => { await save({ toene: { laut: Number(e.target.value) } }); katti.ton('miau'); });
  $('#tonmiau').addEventListener('click', () => katti.ton('miau'));
  $('#tonschnurr').addEventListener('click', () => katti.ton('schnurren'));
  $('#ytblock').addEventListener('change', (e) => save({ youtubeAdblock: e.target.checked }));
  $('#cookiebanner').addEventListener('change', (e) => save({ cookieBanner: e.target.checked }));
  $('#httpsonly').addEventListener('change', (e) => save({ httpsOnly: e.target.checked }));
  $('#danger').addEventListener('change', (e) => save({ dangerProtection: e.target.checked }));
  $('#restore').addEventListener('change', (e) => save({ restoreSession: e.target.checked }));
  $('#sidebarurl').addEventListener('change', async (e) => {
    await save({ sidebarUrl: e.target.value });
    e.target.value = cfg.sidebarUrl || '';
  });
  $('#sidebarwidth').addEventListener('input', (e) => { $('#widthlabel').textContent = `${e.target.value} Pixel`; });
  $('#sidebarwidth').addEventListener('change', (e) => save({ sidebarWidth: Number(e.target.value) }));
  $('#restart').addEventListener('click', () => katti.restart());
  $('#budget').addEventListener('input', (e) => { $('#budgetlabel').textContent = `Ab ${e.target.value} Tabs wird Katti nervös.`; });
  $('#budget').addEventListener('change', (e) => save({ tabBudget: Number(e.target.value) }));
  $('#sleep').addEventListener('change', (e) => save({ sleepHours: Number(e.target.value) }));
  $('#translateto').addEventListener('change', (e) => save({ translateTo: e.target.value }));
  async function renderDefault() {
    try {
      const r = await katti.defaultBrowser('pruefen');
      $('#defaultstate').textContent = r && r.isDefault
        ? '✓ Katti ist dein Standardbrowser.'
        : 'Links aus E-Mails und anderen Programmen öffnen sich dann in Katti.';
      $('#makedefault').hidden = !!(r && r.isDefault);
    } catch { /* egal */ }
  }
  renderDefault();
  $('#makedefault').addEventListener('click', async () => {
    const r = await katti.defaultBrowser('setzen');
    $('#defaultstate').textContent = !r || !r.ok
      ? ((r && r.error) || 'Das hat nicht geklappt.')
      : r.settings ? 'Windows-Einstellungen sind offen: Dort bei Katti auf „Als Standard festlegen“ klicken.' : '✓ Erledigt.';
    setTimeout(renderDefault, 15000);
  });
  $('#vpnon').addEventListener('change', async (e) => {
    const res = await katti.vpnEnable(e.target.checked);
    if (res && res.error) vpnMsg(res.error === 'hinweis' ? 'Schalte dieses Land einmal oben über die Flagge in der Leiste ein.' : res.error, 'bad');
    renderVpn(res);
  });
  $('#vpnfile').addEventListener('change', (e) => { const files = [...e.target.files]; e.target.value = ''; readFiles(files); });
  $('#vpnpastebtn').addEventListener('click', () => { $('#vpnpastebox').hidden = !$('#vpnpastebox').hidden; $('#vpnpaste').focus(); });
  $('#vpnpastesave').addEventListener('click', () => addVpn($('#vpnpaste').value, ''));
  const drop = $('#vpnadd');
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('drag'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('drag'));
  drop.addEventListener('drop', (e) => {
    e.preventDefault();
    drop.classList.remove('drag');
    readFiles([...e.dataTransfer.files]);
  });
  // Solange die Seite offen ist, den VPN-Stand frisch halten.
  setInterval(async () => { if (!document.hidden) { try { renderVpn(await katti.vpnStatus()); } catch { /* egal */ } } }, 2000);
  $('#translateclear').addEventListener('click', async () => {
    if (!confirm('Alle geladenen Sprachpakete löschen? Beim nächsten Übersetzen werden sie neu geladen.')) return;
    const st = await katti.translateClear();
    cfg.translateStorage = st;
    renderTranslate().catch(() => {});
  });
  $('#autokorb').addEventListener('change', (e) => save({ autoKorbHours: Number(e.target.value) }));

  async function saveNet(patch) {
    const next = await katti.setNetwork(patch);
    if (next) { cfg = next; render(); }
  }
  $('#netmode').addEventListener('change', (e) => {
    $('#proxybox').hidden = e.target.value !== 'proxy';
    if (e.target.value === 'direkt') saveNet({ mode: 'direkt' });
  });
  $('#psave').addEventListener('click', () => {
    const patch = {
      mode: 'proxy',
      type: $('#ptype').value,
      host: $('#phost').value,
      port: Number($('#pport').value),
      user: $('#puser').value
    };
    if ($('#ppass').value) patch.pass = $('#ppass').value;
    if (!patch.user) patch.pass = '';
    $('#ipresult').textContent = 'Gespeichert – prüf am besten gleich deine IP.';
    saveNet(patch);
  });
  // DoH: Anbieter sofort übernehmen, eigenen Server erst nach erfolgreicher Prüfung.
  function dnsMsg(text, kind) {
    const el = $('#dnscustommsg');
    el.hidden = !text;
    el.textContent = text || '';
    el.className = 'text small ' + (kind || '');
  }
  $('#dns').addEventListener('change', (e) => {
    dnsMsg('');
    if (e.target.value === 'eigener') {
      dnsPicking = true;
      $('#dnscustombox').hidden = false;
      $('#dnscustom').focus();
      return;
    }
    dnsPicking = false;
    saveNet({ dns: e.target.value });
  });
  async function saveCustomDns() {
    const btn = $('#dnscustomsave');
    btn.disabled = true;
    dnsMsg('Prüfe den Server …');
    const next = await katti.setNetwork({ dns: 'eigener', dnsCustom: $('#dnscustom').value });
    btn.disabled = false;
    if (!next) return dnsMsg('Speichern fehlgeschlagen.', 'bad');
    if (next.dnsError) return dnsMsg(next.dnsError, 'bad');
    dnsPicking = false;
    cfg = next;
    render();
    dnsMsg('✓ Server antwortet und ist jetzt aktiv.', 'good');
  }
  $('#dnscustomsave').addEventListener('click', saveCustomDns);
  $('#dnscustom').addEventListener('keydown', (e) => { if (e.key === 'Enter') saveCustomDns(); });
  $('#dnsstrict').addEventListener('change', (e) => saveNet({ dnsStrict: e.target.checked }));
  $('#dnstest').addEventListener('click', async () => {
    $('#dnsresult').textContent = 'Frage nach …';
    const r = await katti.testDns();
    $('#dnsresult').textContent = r && r.ok
      ? `✓ Antwortet verschlüsselt in ${r.ms} ms.`
      : '✗ ' + ((r && r.error) || 'Keine Antwort');
  });

  async function ipCheck(kind) {
    $('#ipresult').textContent = kind === 'tor' ? 'Frage über Tor nach … (kann dauern)' : 'Frage nach …';
    if (kind === 'tor') {
      let st = await katti.torStart();
      for (let i = 0; i < 120 && st && st.state === 'startet'; i++) {
        await new Promise((r) => setTimeout(r, 500));
        st = await katti.torState();
        $('#ipresult').textContent = `Tor verbindet … ${st.progress || 0} %`;
      }
    }
    const r = await katti.ipCheck(kind);
    $('#ipresult').textContent = r && r.ok
      ? `${kind === 'tor' ? 'Über Tor' : 'Normal'}: ${r.ip}${r.land ? ' · ' + [r.stadt, r.land].filter(Boolean).join(', ') : ''}${r.anbieter ? ' · ' + r.anbieter : ''}`
      : 'Prüfung fehlgeschlagen: ' + ((r && r.error) || 'keine Verbindung');
  }
  $('#ipnormal').addEventListener('click', () => ipCheck('normal'));
  $('#iptor').addEventListener('click', () => ipCheck('tor'));
  $('#tortab').addEventListener('click', () => katti.torTab());
  $('#updcheck').addEventListener('click', () => katti.checkUpdates());
  $('#updapply').addEventListener('click', () => katti.applyUpdate());

  $('#clear').addEventListener('click', () => {
    $('#clear').hidden = true;
    $('#clearconfirm').hidden = false;
    setTimeout(() => { $('#clear').hidden = false; $('#clearconfirm').hidden = true; }, 6000);
  });
  $('#clearconfirm').addEventListener('click', async () => {
    $('#clearconfirm').disabled = true;
    await katti.clearData();
    $('#clearconfirm').disabled = false;
    $('#clearconfirm').hidden = true;
    $('#clear').hidden = false;
    $('#cleared').hidden = false;
  });

  async function init() {
    if (!katti) return;
    cfg = await katti.getConfig();
    if (!cfg) return;
    applyPlatform();
    render();
    katti.onConfig((next) => { cfg = next; render(); });
  }
  init();
})();
