'use strict';
// Selbsttest: startet Katti wirklich und probiert alles einmal durch.
// Aufruf: electron . --katti-selbsttest   (danach: --katti-selbsttest --phase2 für den Neustart-Test)
// Ergebnisse und kleine Bildschirmfotos landen im Protokoll (für GitHub Actions).
const fs = require('fs');
const path = require('path');
const { app, net, session } = require('electron');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let passed = 0;
let failed = 0;
const consoleErrors = [];

function ok(cond, name, extra) {
  if (cond) passed++; else failed++;
  console.log(`SELBSTTEST ${cond ? '✓' : '✗'} ${name}${extra !== undefined ? ' – ' + String(extra).slice(0, 300) : ''}`);
  return !!cond;
}

async function waitFor(fn, ms = 15000, step = 250) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch { /* weiter warten */ }
    await sleep(step);
  }
  return null;
}

async function settle(wc, ms = 20000) {
  await sleep(300);
  await waitFor(() => !wc.isLoading(), ms);
  await sleep(500);
}

function watchConsole(wc, label) {
  wc.on('console-message', (e, level, message) => {
    const lvl = e && e.level !== undefined ? e.level : level;
    const msg = e && e.message !== undefined ? e.message : message;
    if (lvl === 'error' || lvl === 3) consoleErrors.push(`${label}: ${String(msg).slice(0, 200)}`);
  });
}

async function shot(name, wc, rect) {
  try {
    const img = await wc.capturePage(rect);
    const size = img.getSize();
    const small = size.width > 1100 ? img.resize({ width: 1100 }) : img;
    console.log(`SCREENSHOT ${name} ${small.toJPEG(60).toString('base64')}`);
  } catch (err) {
    console.log(`SCREENSHOT-FEHLER ${name} ${err.message}`);
  }
}

async function shotAll(name, k) {
  const win = k.win();
  const [w] = win.getContentSize();
  await shot(name + '-leiste', win.webContents, { x: 0, y: 0, width: w, height: k.uiHeight() });
  const t = k.active();
  if (t) await shot(name + '-seite', t.wc);
}

async function js(wc, code) {
  return wc.executeJavaScript(code, true);
}

async function phase1(k) {
  const win = k.win();
  const ui = win.webContents;
  watchConsole(ui, 'Leiste');
  await settle(ui);
  await sleep(1500);

  // 1. Leiste
  ok(await js(ui, "!!document.querySelector('#mascot svg')"), 'Katti-Maskottchen in der Leiste');
  ok(await js(ui, "!!customElements.get('browser-action-list')"), 'Erweiterungs-Knopfleiste geladen');

  // 2. Startseite
  const first = k.active();
  watchConsole(first.wc, 'Startseite');
  await settle(first.wc);
  ok(String(first.wc.getURL()).startsWith('katti://neuer-tab'), 'Startseite offen', first.wc.getURL());
  ok(await waitFor(() => js(first.wc, "document.querySelectorAll('.tile').length >= 8"), 8000), 'Schnellzugriffe sichtbar');
  await shotAll('01-start', k);

  // 3. Verlauf + Vervollständigung
  k.loadInTab(first, 'https://example.com/');
  await settle(first.wc);
  ok(await waitFor(() => k.history.count() > 0, 5000), 'Besuch landet im Verlauf', k.history.count());
  ok(k.history.complete('exa') === 'example.com/', 'Adressleiste vervollständigt „exa“', k.history.complete('exa'));
  const vt = k.openKattiPage('katti://verlauf/');
  watchConsole(vt.wc, 'Verlauf');
  await settle(vt.wc);
  ok(await waitFor(() => js(vt.wc, "document.querySelectorAll('#days .row').length >= 1"), 8000), 'Verlauf-Seite zeigt Einträge');
  await shotAll('02-verlauf', k);

  // 4. Tab-Flut → Katti wird sauer
  for (let i = 0; i < 14; i++) k.createTab(`https://example.com/?tab=${i}`, { activate: false, user: true });
  await sleep(600);
  let st = k.buildState();
  ok(st.mascot.level >= 2, 'Viele Tabs: Katti wird nervös', `Stufe ${st.mascot.level} bei ${st.mascot.count} Tabs`);
  ok(st.banner && st.banner.kind === 'zuviel', 'Katti schlägt Aufräumrunde vor', st.banner && st.banner.text);
  await shotAll('03-zu-viele-tabs', k);

  // 5. Aufräumrunde
  const treatsBefore = k.tabcare.stats().treats;
  const korbBefore = k.tabcare.list().length;
  const tabsBefore = k.normalTabs().length;
  k.roundAction('start');
  await sleep(500);
  st = k.buildState();
  ok(!!st.round, 'Aufräumrunde läuft', st.round && `Tab ${st.round.position} von ${st.round.total}`);
  await shotAll('04-aufraeumrunde', k);
  k.roundAction('done');
  k.roundAction('done');
  k.roundAction('korb');
  k.roundAction('keep');
  k.roundAction('stop');
  await sleep(300);
  st = k.buildState();
  ok(k.tabcare.stats().treats === treatsBefore + 3, 'Leckerlis gutgeschrieben', `${treatsBefore} → ${k.tabcare.stats().treats}`);
  ok(k.tabcare.list().length === korbBefore + 1, 'Ein Tab im Korb');
  ok(k.normalTabs().length === tabsBefore - 3, 'Drei Tabs weniger', `${tabsBefore} → ${k.normalTabs().length}`);
  ok(st.banner && st.banner.kind === 'fertig', 'Abschluss-Meldung', st.banner && st.banner.text);
  await shot('05-runde-fertig-leiste', ui, { x: 0, y: 0, width: win.getContentSize()[0], height: k.uiHeight() });
  const kt = k.openKattiPage('katti://korb/');
  watchConsole(kt.wc, 'Korb');
  await settle(kt.wc);
  ok(await waitFor(() => js(kt.wc, "document.querySelectorAll('#list .row').length >= 1"), 8000), 'Korb-Seite zeigt geparkten Tab');
  await shotAll('06-korb', k);

  // 6. Erweiterungen
  await waitFor(() => k.extensions.status().ready, 30000);
  const es = k.extensions.status();
  ok(es.apis, 'Erweiterungs-Schnittstellen aktiv', es.error || '');
  ok(es.store, 'Chrome Web Store aktiv', es.error || '');
  try {
    await Promise.race([k.extensions.install('eimadpbcbfnmbkopoojfekhnkhdbieeh'), sleep(90000).then(() => { throw new Error('Zeitüberschreitung'); })]);
    ok(k.extensions.list().some((e) => e.id === 'eimadpbcbfnmbkopoojfekhnkhdbieeh'), 'Dark Reader aus dem Web Store installiert');
  } catch (err) {
    ok(false, 'Dark Reader aus dem Web Store installiert', err.message);
  }
  await sleep(2500);
  const actionCount = await js(ui, "(() => { const el = document.querySelector('browser-action-list'); if (!el) return -1; const root = el.shadowRoot || el; return root.querySelectorAll('button, .action, browser-action').length; })()");
  ok(actionCount > 0, 'Erweiterungs-Knopf in der Leiste', actionCount);
  for (const rec of k.extensions.RECOMMENDED) {
    try {
      const res = await net.fetch(`https://chromewebstore.google.com/detail/${rec.id}`, { redirect: 'follow' });
      ok(res.status === 200, `Empfehlung existiert: ${rec.name}`, res.status);
    } catch (err) {
      ok(false, `Empfehlung existiert: ${rec.name}`, err.message);
    }
  }
  const et = k.openKattiPage('katti://erweiterungen/');
  watchConsole(et.wc, 'Erweiterungen');
  await settle(et.wc);
  ok(await waitFor(() => js(et.wc, "document.querySelectorAll('#installed .row').length >= 1"), 8000), 'Erweiterungs-Seite listet Dark Reader');
  await shotAll('07-erweiterungen', k);

  // 7. Einstellungen
  k.runAction('settings');
  const set = k.active();
  watchConsole(set.wc, 'Einstellungen');
  await settle(set.wc);
  ok(await js(set.wc, "!!document.querySelector('#dns option')"), 'Einstellungen: DNS-Auswahl gefüllt');
  ok(await js(set.wc, "document.querySelector('#dns').options.length") >= 8, 'Einstellungen: DoH-Anbieter und eigener Server wählbar');
  // Eigener DoH-Server über die Oberfläche: falscher Server wird abgelehnt, richtiger übernommen.
  const pick = async (value) => js(set.wc, `(() => { const s = document.querySelector('#dns'); s.value = ${JSON.stringify(value)}; s.dispatchEvent(new Event('change')); return true; })()`);
  const typeCustom = async (value) => js(set.wc, `(() => { const i = document.querySelector('#dnscustom'); i.value = ${JSON.stringify(value)}; document.querySelector('#dnscustomsave').click(); return true; })()`);
  const msgClass = () => js(set.wc, "document.querySelector('#dnscustommsg').className");
  await pick('eigener');
  ok(await js(set.wc, "!document.querySelector('#dnscustombox').hidden"), 'Eigener DoH-Server: Eingabefeld erscheint');
  await typeCustom('https://example.com/dns-query');
  await waitFor(async () => /bad|good/.test(await msgClass()), 20000);
  ok(/bad/.test(await msgClass()) && k.config.get().dns !== 'eigener', 'Eigener DoH-Server: falsche Adresse wird abgelehnt', await js(set.wc, "document.querySelector('#dnscustommsg').textContent"));
  await typeCustom('https://cloudflare-dns.com/dns-query{?dns}');
  await waitFor(async () => /good/.test(await msgClass()), 20000);
  ok(k.config.get().dns === 'eigener' && /good/.test(await msgClass()), 'Eigener DoH-Server: echte Adresse wird geprüft und übernommen', await js(set.wc, "document.querySelector('#dnscustommsg').textContent"));
  await js(set.wc, "document.querySelector('#dnstest').click(), true");
  await waitFor(async () => /✓|✗/.test(await js(set.wc, "document.querySelector('#dnsresult').textContent")), 20000);
  const dohResult = await js(set.wc, "document.querySelector('#dnsresult').textContent");
  ok(dohResult.startsWith('✓'), 'DoH-Test-Knopf meldet Erfolg', dohResult);
  let customWorks = false;
  try { customWorks = (await session.defaultSession.fetch('https://example.org/', { cache: 'no-store' })).ok; } catch { customWorks = false; }
  ok(customWorks, 'Surfen über eigenen DoH-Server klappt');
  await js(set.wc, "document.querySelector('#dns').scrollIntoView({ block: 'center' }), true");
  await sleep(400);
  await shotAll('08-einstellungen', k);
  k.config.set({ dns: 'aus', dnsCustom: '' });
  k.network.applyDns();

  // 8. YouTube-Blocker im echten YouTube
  const yt = k.createTab('https://www.youtube.com/watch?v=jNQXAC9IVRw', { activate: true });
  await settle(yt.wc, 30000);
  await sleep(3000);
  const ytInfo = await js(yt.wc, "(() => { const d = Object.getOwnPropertyDescriptor(window, 'ytInitialPlayerResponse'); return { blocker: !!window.__kattiYT, mode: String(window.__kattiYT), hook: !!(d && d.get), hasData: !!window.ytInitialPlayerResponse, ads: window.ytInitialPlayerResponse ? ['adPlacements','playerAds','adSlots'].filter(k => { const v = window.ytInitialPlayerResponse[k]; return Array.isArray(v) ? v.length > 0 : !!v; }) : null, title: document.title, host: location.hostname, retry: sessionStorage.getItem('katti-yt-retry') }; })()").catch((e) => ({ error: e.message }));
  if (ytInfo && ytInfo.host && !/(^|\.)youtube\.com$/.test(ytInfo.host)) {
    // Google schickt Test-Servern manchmal statt YouTube eine Roboter-Prüfseite.
    ok(true, 'YouTube-Blocker läuft auf youtube.com (übersprungen: Google-Roboterprüfung statt YouTube)', ytInfo.host);
  } else {
    ok(ytInfo && ytInfo.blocker, 'YouTube-Blocker läuft auf youtube.com', JSON.stringify(ytInfo));
  }
  if (ytInfo && ytInfo.hasData) ok(ytInfo.ads.length === 0, 'Werbe-Daten aus dem Player entfernt', JSON.stringify(ytInfo.ads));
  await shotAll('09-youtube', k);

  // 9. Privater Tab
  const before = k.history.count();
  const pt = k.createTab('https://example.org/', { kind: 'privat', activate: true });
  await settle(pt.wc);
  ok(pt.wc.session !== session.defaultSession, 'Privater Tab hat eigene Sitzung');
  ok(k.history.count() === before, 'Privater Tab landet nicht im Verlauf');
  await shotAll('10-privat', k);

  // 10. Tor
  if (k.network.torAvailable()) {
    const tt = k.createTab('https://check.torproject.org/api/ip', { kind: 'tor', activate: true });
    const ready = await waitFor(() => k.network.torState().state === 'bereit', 150000, 1000);
    ok(!!ready, 'Tor verbindet sich', JSON.stringify(k.network.torState()));
    await shotAll('11-tor-verbindet', k);
    if (ready) {
      await waitFor(() => String(tt.wc.getURL()).includes('check.torproject.org'), 20000);
      await settle(tt.wc, 60000);
      let body = await js(tt.wc, 'document.body ? document.body.innerText : ""').catch(() => '');
      // Erste Tor-Wege brechen manchmal ab – wie ein Mensch: noch mal laden.
      for (let i = 0; i < 2 && !/"IsTor"/.test(body); i++) {
        console.log('SELBSTTEST Info: Tor-Seite noch mal laden –', body.slice(0, 60));
        k.loadInTab(tt, 'https://check.torproject.org/api/ip');
        await sleep(1500);
        await settle(tt.wc, 60000);
        body = await js(tt.wc, 'document.body ? document.body.innerText : ""').catch(() => '');
      }
      ok(/"IsTor"\s*:\s*true/.test(body), 'Tor-Tab surft wirklich über Tor', body.slice(0, 120));
      await shotAll('12-tor', k);
    }
  } else {
    ok(false, 'Tor ist eingebaut', 'Tor-Programm nicht gefunden');
  }

  // 11. Proxy & sicheres DNS
  const ses = session.defaultSession;
  k.config.set({ proxy: { mode: 'proxy', type: 'socks5', host: '127.0.0.1', port: 9, user: '', pass: '' } });
  await k.network.applyProxy();
  let proxyBlocked = false;
  try { await ses.fetch('https://example.com/', { cache: 'no-store' }); } catch { proxyBlocked = true; }
  ok(proxyBlocked, 'Proxy-Einstellung greift (toter Proxy blockiert)');
  k.config.set({ proxy: { mode: 'direkt', type: 'socks5', host: '', port: '', user: '', pass: '' }, dns: 'cloudflare' });
  await k.network.applyProxy();
  k.network.applyDns();
  let dnsOk = false;
  try { dnsOk = (await ses.fetch('https://example.com/', { cache: 'no-store' })).ok; } catch (err) { dnsOk = false; }
  ok(dnsOk, 'Sicheres DNS (Cloudflare) funktioniert');
  // Jeder Anbieter in der Liste muss als DoH-Server antworten (einer darf mal kurz hängen).
  const dohFails = [];
  for (const [id, p] of Object.entries(k.network.DNS_PROVIDERS)) {
    if (!p.servers.length) continue;
    let r = await k.network.testDoh(p.servers[0]);
    if (!r.ok) r = await k.network.testDoh(p.servers[0]);
    console.log(`SELBSTTEST Info: DoH ${id}: ${r.ok ? r.ms + ' ms' : r.error}`);
    if (!r.ok) dohFails.push(`${id}: ${r.error}`);
  }
  ok(dohFails.length <= 1, 'DoH-Anbieter antworten', dohFails.join(' · ') || 'alle');
  k.config.set({ dns: 'quad9', dnsStrict: false });
  k.network.applyDns();
  let looseOk = false;
  try { looseOk = (await ses.fetch('https://example.net/', { cache: 'no-store' })).ok; } catch { looseOk = false; }
  ok(looseOk, 'DoH mit Ausweichen aufs Router-DNS funktioniert');
  k.config.set({ dns: 'aus', dnsStrict: true });
  k.network.applyDns();

  // 12. Konsole sauber?
  const relevant = consoleErrors.filter((e) => !/^(Leiste|Startseite|Verlauf|Korb|Erweiterungen|Einstellungen): .*(Failed to load resource|icons\.duckduckgo)/.test(e));
  ok(relevant.length === 0, 'Keine Fehler in Kattis eigenen Seiten', relevant.join(' | '));

  // Für Phase 2 merken
  const expect = {
    tabs: k.normalTabs().length,
    history: k.history.count(),
    korb: k.tabcare.list().length,
    treats: k.tabcare.stats().treats,
    extensions: k.extensions.list().length
  };
  fs.writeFileSync(path.join(app.getPath('userData'), 'selbsttest.json'), JSON.stringify(expect));
  console.log('SELBSTTEST Erwartung für Neustart:', JSON.stringify(expect));
}

async function phase2(k) {
  const expect = JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'selbsttest.json'), 'utf8'));
  await sleep(3000);
  ok(k.normalTabs().length === expect.tabs, 'Tabs nach Neustart wieder da', `${k.normalTabs().length} von ${expect.tabs}`);
  ok(k.history.count() >= expect.history, 'Verlauf nach Neustart erhalten', `${k.history.count()} von ${expect.history}`);
  ok(k.tabcare.list().length === expect.korb, 'Korb nach Neustart erhalten');
  ok(k.tabcare.stats().treats === expect.treats, 'Leckerlis nach Neustart erhalten');
  await waitFor(() => k.extensions.status().ready, 30000);
  ok(k.extensions.list().length === expect.extensions, 'Erweiterungen nach Neustart geladen', `${k.extensions.list().length} von ${expect.extensions}`);
  await shotAll('13-nach-neustart', k);
  await sleep(5000);
}

// YouTube-Attrappe: prüft den Wächter für hängende Videos ohne echtes YouTube
// (www.youtube.com zeigt dabei auf einen kleinen Server in diesem Test).
async function ytAttrappe(k) {
  const https = require('https');
  const fs = require('fs');
  const path = require('path');
  const loads = {};
  const page = `<!doctype html><html><head><meta charset="utf-8"><title>Attrappe</title></head><body>
<ytd-app><ytd-watch-flexy><div id="player"><div id="movie_player" class="html5-video-player">
<video class="html5-main-video" muted playsinline style="width:320px;height:180px;background:#000"></video></div></div></ytd-watch-flexy></ytd-app>
<script>
  const id = new URLSearchParams(location.search).get('v') || '';
  window.__info = { kattiYT: window.__kattiYT || null };
  const video = document.querySelector('video');
  if (id.startsWith('laeuft')) {
    const c = document.createElement('canvas'); c.width = 64; c.height = 64;
    const g = c.getContext('2d');
    setInterval(() => { g.fillStyle = 'hsl(' + (Date.now() / 10 % 360) + ',80%,50%)'; g.fillRect(0, 0, 64, 64); }, 40);
    video.srcObject = c.captureStream(25);
    video.play().catch(() => {});
  }
  if (id.startsWith('fehler')) document.querySelector('#movie_player').insertAdjacentHTML('beforeend', '<div class="ytp-error">Dieses Video ist nicht verfügbar.</div>');
  fetch('/youtubei/v1/player?v=' + id).then((r) => r.json()).then((j) => { window.__player = j; });
  fetch('/youtubei/v1/next').then((r) => r.json()).then((j) => { window.__next = j; });
</script></body></html>`;
  // Für den Ablenkungs-Stopp: die Bausteine der echten Seite, einmal Startseite, einmal Video.
  const quiet = (inner, home) => `<!doctype html><html><head><meta charset="utf-8"><title>Ruhe</title></head><body><ytd-app>
<ytd-guide-entry-renderer id="g-shorts"><a title="Shorts" href="/shorts/">Shorts</a></ytd-guide-entry-renderer>
<ytd-mini-guide-entry-renderer id="g-klein"><a href="/shorts/xyz">Symbol</a></ytd-mini-guide-entry-renderer>
<ytd-guide-entry-renderer id="g-abos"><a title="Abos" href="/feed/subscriptions">Abos</a></ytd-guide-entry-renderer>
${home ? '<ytd-browse page-subtype="home"><ytd-rich-grid-renderer id="feed">Vorschläge</ytd-rich-grid-renderer></ytd-browse>' : ''}${inner}</ytd-app></body></html>`;
  const quietWatch = quiet(`<ytd-watch-flexy><div id="movie_player" class="html5-video-player"><div class="ytp-ce-element" id="karte">Karte</div>
<button id="auto"><div class="ytp-autonav-toggle-button" aria-checked="true" onclick="this.setAttribute('aria-checked', this.getAttribute('aria-checked') === 'true' ? 'false' : 'true')">Autoplay</div></button></div>
<h1 id="titel">Video</h1><div id="playlist">Playlist</div><div id="related">Vorschläge</div><ytd-comments id="comments">Kommentare</ytd-comments></ytd-watch-flexy>`);
  const server = https.createServer({ cert: fs.readFileSync(process.env.KATTI_TEST_CERT), key: fs.readFileSync(process.env.KATTI_TEST_KEY) }, (req, res) => {
    const url = new URL(req.url, 'https://www.youtube.com');
    if (url.pathname === '/' || url.pathname.startsWith('/shorts/') || (url.searchParams.get('v') || '').startsWith('ruhe')) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return res.end(url.pathname === '/' ? quiet('', true) : quietWatch);
    }
    if (url.pathname === '/watch') {
      const id = url.searchParams.get('v');
      loads[id] = (loads[id] || 0) + 1;
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return res.end(page);
    }
    if (url.pathname === '/youtubei/v1/player') {
      const id = url.searchParams.get('v') || '';
      res.writeHead(200, { 'content-type': 'application/json' });
      if (id.startsWith('login')) return res.end(JSON.stringify({ playabilityStatus: { status: 'LOGIN_REQUIRED' }, videoDetails: { videoId: id } }));
      return res.end(JSON.stringify({ playabilityStatus: { status: 'OK' }, streamingData: {}, adPlacements: [{ x: 1 }], playerAds: [{ x: 1 }] }));
    }
    if (url.pathname === '/youtubei/v1/next') {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ contents: {}, adSlots: [{ x: 1 }] }));
    }
    res.writeHead(404); res.end();
  });
  await new Promise((resolve) => server.listen(8443, '127.0.0.1', resolve));
  const logFile = path.join(app.getPath('userData'), 'katti-youtube-protokoll.txt');
  try { fs.unlinkSync(logFile); } catch { /* noch keins */ }
  const logText = () => { try { return fs.readFileSync(logFile, 'utf8'); } catch { return ''; } };

  // 1. Video läuft: nichts tun, Werbedaten nur im Player entfernen.
  const a = k.createTab('https://www.youtube.com/watch?v=laeuft1', { activate: true });
  await settle(a.wc);
  await sleep(16000);
  const infoA = await js(a.wc, '({ yt: !!window.__kattiYT, info: window.__info, player: window.__player, next: window.__next, t: document.querySelector("video").currentTime })');
  ok(infoA && infoA.yt && infoA.t > 1, 'Attrappe: laufendes Video spielt', JSON.stringify({ yt: infoA && infoA.yt, t: infoA && infoA.t }));
  ok(loads.laeuft1 === 1, 'Attrappe: laufendes Video wird nicht neu geladen', `${loads.laeuft1} Ladevorgänge`);
  ok(infoA && infoA.player && !infoA.player.adPlacements && !infoA.player.playerAds && infoA.player.streamingData, 'Attrappe: Werbedaten aus der Player-Antwort entfernt', JSON.stringify(infoA && infoA.player));
  ok(infoA && infoA.next && Array.isArray(infoA.next.adSlots), 'Attrappe: andere YouTube-Antworten bleiben unverändert', JSON.stringify(infoA && infoA.next));
  k.closeTab(a.id);

  // 2. Video hängt: erst anstoßen, dann einmal neu laden (ohne Player-Eingriff), dann aufgeben.
  const b = k.createTab('https://www.youtube.com/watch?v=haengt1', { activate: true });
  await settle(b.wc);
  await waitFor(() => loads.haengt1 >= 2, 35000);
  ok(loads.haengt1 === 2, 'Attrappe: hängendes Video wird einmal neu geladen', `${loads.haengt1} Ladevorgänge`);
  await settle(b.wc);
  await sleep(1500);
  const infoB = await js(b.wc, '({ yt: !!window.__kattiYT, info: window.__info })');
  ok(infoB && !infoB.yt, 'Attrappe: nach dem Neuladen ohne Kattis Player-Eingriff', JSON.stringify(infoB));
  await sleep(17000);
  ok(loads.haengt1 === 2, 'Attrappe: keine Neulade-Schleife', `${loads.haengt1} Ladevorgänge`);
  const log = logText();
  ok(/"step":"abspielen"/.test(log) && /"step":"neu-laden"/.test(log) && /"step":"aufgegeben"/.test(log), 'Attrappe: Hänger stehen im YouTube-Protokoll', log.split('\n').length - 1 + ' Zeilen');
  console.log('SELBSTTEST Protokoll:\n' + log.trim());
  await shotAll('14-attrappe-haengt', k);
  k.closeTab(b.id);

  // 3. Gesperrtes Video: nicht neu laden.
  const c = k.createTab('https://www.youtube.com/watch?v=fehler1', { activate: true });
  await settle(c.wc);
  await sleep(16000);
  ok(loads.fehler1 === 1, 'Attrappe: gesperrtes Video wird in Ruhe gelassen', `${loads.fehler1} Ladevorgänge`);
  k.closeTab(c.id);

  // 4. YouTube verlangt Anmeldung: auch nicht neu laden.
  const d = k.createTab('https://www.youtube.com/watch?v=login1', { activate: true });
  await settle(d.wc);
  await sleep(16000);
  ok(loads.login1 === 1, 'Attrappe: Video mit Anmeldepflicht wird in Ruhe gelassen', `${loads.login1} Ladevorgänge`);
  k.closeTab(d.id);

  // Ablenkungs-Stopp
  const seen = (wc) => js(wc, "Object.fromEntries([...document.querySelectorAll('[id]')].map((e) => [e.id, e.offsetParent !== null && getComputedStyle(e).display !== 'none']))");
  const q = k.createTab('https://www.youtube.com/watch?v=ruhe1', { activate: true });
  await settle(q.wc);
  let v = await seen(q.wc);
  ok(v.related && v.comments && v['g-shorts'] && v.karte, 'Ablenkungs-Stopp aus: YouTube bleibt, wie es ist', JSON.stringify(v));
  await js(k.win().webContents, "document.querySelector('#ruhe').click()");
  await sleep(900);
  v = await seen(q.wc);
  ok(!v.related && !v['g-shorts'] && !v['g-klein'] && !v.karte, 'Ein Klick: Vorschläge, Shorts und Endkarten weg', JSON.stringify(v));
  ok(v.titel && v.playlist && v['g-abos'] && v.comments, 'Titel, Playlist, Abos und Kommentare bleiben');
  ok((await js(q.wc, "document.querySelector('.ytp-autonav-toggle-button').getAttribute('aria-checked')")) === 'false', 'Autoplay ist aus');
  ok(/an/.test(await js(k.win().webContents, "document.querySelector('#ruhe').className")), 'Symbol zeigt „an“');
  k.setRuhe({ kommentare: true });
  await sleep(300);
  ok(!(await seen(q.wc)).comments, 'Kommentare auf Wunsch weg');
  k.loadInTab(q, 'https://www.youtube.com/');
  await settle(q.wc);
  ok(!(await seen(q.wc)).feed && /Ruhe/.test(await js(q.wc, "getComputedStyle(document.querySelector('ytd-browse'), '::before').content")), 'Startseite ist leer und sagt warum');
  k.loadInTab(q, 'https://www.youtube.com/shorts/ruhe12345');
  await waitFor(() => /watch\?v=ruhe12345/.test(q.wc.getURL()), 6000, 100);
  ok(/watch\?v=ruhe12345/.test(q.wc.getURL()), 'Short öffnet sich als normales Video', q.wc.getURL());
  await settle(q.wc);
  await shotAll('60-ablenkungs-stopp', k);
  k.setRuhe({ an: false, kommentare: false });
  await sleep(400);
  ok((await seen(q.wc)).related, 'Ausgeschaltet: alles wieder da, ohne Neuladen');
  server.close();
}

// Ton-Anzeige und Übersetzen (eigener Start, damit die großen Sprachpakete nur hier laden).
async function neueFunktionen(k) {
  const http = require('http');
  const pages = {
    '/ton': `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>Tonquelle</title></head><body><h1>Ton</h1>
<script>
  const ctx = new AudioContext();
  const o = ctx.createOscillator(); const g = ctx.createGain(); g.gain.value = 0.2;
  o.connect(g); g.connect(ctx.destination); o.start();
  setInterval(() => { document.title = 'Tonquelle ' + ctx.state; }, 500);
</script></body></html>`,
    '/englisch': `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Weather today</title></head><body>
<h1 id="h">The weather is nice today</h1>
<p id="p1">This is a simple sentence about the weather. <a id="link" href="#x">Click here</a> to read more about the forecast for tomorrow.</p>
<ul><li id="li1">The first item in the list is very important.</li><li id="li2">The second item has <b id="bold">bold words</b> inside the sentence.</li></ul>
<button id="btn">Save changes</button>
<p id="codep"><code id="code">const x = 1;</code> is a line of code.</p>
<div id="later"></div>
<script>
  window.__link = 0; window.__btn = 0;
  document.getElementById('link').addEventListener('click', (e) => { e.preventDefault(); window.__link++; });
  document.getElementById('btn').addEventListener('click', () => { window.__btn++; });
  window.addLater = () => { document.getElementById('later').textContent = 'This new text was loaded later by the page.'; };
</script></body></html>`,
    '/franzoesisch': `<!doctype html><html><head><meta charset="utf-8"><title>Météo</title></head><body>
<h1 id="h">Le temps est beau aujourd'hui</h1>
<p id="p1">Bonjour à tous. Ceci est une phrase simple sur la météo de demain. Il va faire chaud et le soleil va briller toute la journée dans le sud du pays.</p>
<p>Nous vous souhaitons une très bonne semaine et beaucoup de plaisir avec la lecture de ce petit article.</p>
</body></html>`
  };
  const server = http.createServer((req, res) => {
    const body = pages[req.url.split('?')[0]];
    if (!body) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(body);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const ui = k.win().webContents;
  const tabEl = (id) => js(ui, `(() => { const el = document.querySelector('.tab[data-id="${id}"]'); return el ? el.className : ''; })()`);

  // ── Ton ──
  const ton = k.createTab(base + '/ton', { activate: true });
  await settle(ton.wc);
  const audible = await waitFor(() => ton.audible, 10000);
  ok(audible, 'Ton: Katti merkt, dass der Tab Ton spielt', await js(ton.wc, 'document.title'));
  await sleep(300);
  ok(/audible/.test(await tabEl(ton.id)), 'Ton: Tab zeigt hüpfende Balken', await tabEl(ton.id));
  const other = k.createTab('katti://neuer-tab/', { activate: true });
  await settle(other.wc);
  await sleep(400);
  const chip = await js(ui, "(() => { const c = document.querySelector('#soundchip'); return { shown: !c.hidden, title: document.querySelector('#soundtitle').textContent }; })()");
  ok(chip.shown && /Tonquelle/.test(chip.title), 'Ton: Leiste zeigt, welcher Hintergrund-Tab spielt', JSON.stringify(chip));
  await shotAll('15-ton', k);
  await js(ui, "document.querySelector('#soundmute').click(), true");
  await waitFor(() => ton.wc.isAudioMuted(), 3000);
  await sleep(300);
  ok(ton.wc.isAudioMuted() && /muted/.test(await tabEl(ton.id)), 'Ton: Stumm-Knopf in der Leiste schaltet den Tab stumm', await tabEl(ton.id));
  ok(await js(ui, "document.querySelector('#soundchip').hidden"), 'Ton: Anzeige verschwindet, wenn stumm');
  await js(ui, `document.querySelector('.tab[data-id="${ton.id}"] .tab-audio').click(), true`);
  await waitFor(() => !ton.wc.isAudioMuted(), 3000);
  ok(!ton.wc.isAudioMuted(), 'Ton: Klick auf den Lautsprecher im Tab schaltet Ton wieder an');
  k.closeTab(ton.id);
  k.closeTab(other.id);

  // ── Übersetzen ──
  try {
    const reg = await k.translate.getRegistry();
    const pick = (a, b) => { const m = reg.find((x) => x.from === a && x.to === b); return m ? `${a}→${b} v${m.version} (${Object.keys(m.files).join(',')})` : `${a}→${b} fehlt`; };
    console.log('SELBSTTEST Info: Sprachpakete', reg.length, '·', pick('en', 'de'), '·', pick('fr', 'en'), '·', pick('de', 'en'));
  } catch (err) {
    ok(false, 'Übersetzen: Verzeichnis der Sprachpakete laden', err.message);
  }
  const en = k.createTab(base + '/englisch', { activate: true });
  await settle(en.wc);
  await sleep(500);
  const before = k.buildState().active.translate;
  ok(before && before.offer && before.pageLang === 'en', 'Übersetzen: Knopf bietet sich bei englischer Seite an', JSON.stringify(before));
  ok(!(await js(ui, "document.querySelector('#translate').hidden")), 'Übersetzen: Knopf ist in der Leiste zu sehen');
  const started = Date.now();
  await js(ui, "document.querySelector('#translate').click(), true");
  await waitFor(() => en.translate && ['fertig', 'fehler'].includes(en.translate.phase), 240000, 500);
  const secs = Math.round((Date.now() - started) / 100) / 10;
  ok(en.translate && en.translate.phase === 'fertig', 'Übersetzen: englische Seite fertig übersetzt', `${secs} s · ${JSON.stringify(en.translate)}`);
  const after = await js(en.wc, `({
    h: document.getElementById('h').textContent,
    p: document.getElementById('p1').textContent,
    li2: document.getElementById('li2').textContent,
    link: document.getElementById('link') ? document.getElementById('link').textContent : null,
    linkInP: !!document.querySelector('#p1 #link'),
    bold: !!document.querySelector('#li2 #bold'),
    btn: document.getElementById('btn').textContent,
    code: document.getElementById('code').textContent
  })`);
  console.log('SELBSTTEST Info: Übersetzung', JSON.stringify(after));
  const german = /\b(der|die|das|und|ist|ein|eine|einen|zu|über|für|morgen|hier|heute|Wetter|Liste|Satz|Element|Punkt|Änderungen|speichern)\b/i;
  ok(german.test(after.h) && german.test(after.p), 'Übersetzen: Text ist jetzt Deutsch', after.h + ' | ' + after.p);
  ok(after.linkInP && after.link && !/^Click here$/.test(after.link), 'Übersetzen: Link bleibt derselbe und ist mitübersetzt', after.link);
  ok(after.bold, 'Übersetzen: Hervorhebung bleibt erhalten', after.li2);
  ok(after.code === 'const x = 1;', 'Übersetzen: Programmcode bleibt unverändert', after.code);
  ok(!/^Save changes$/.test(after.btn.trim()), 'Übersetzen: Knopf-Beschriftung übersetzt', after.btn);
  await js(en.wc, "document.getElementById('link').click(); document.getElementById('btn').click(); true");
  const clicks = await js(en.wc, '({ link: window.__link, btn: window.__btn })');
  ok(clicks.link === 1 && clicks.btn === 1, 'Übersetzen: Links und Knöpfe der Seite funktionieren weiter', JSON.stringify(clicks));
  await js(en.wc, 'window.addLater(), true');
  await waitFor(async () => german.test(await js(en.wc, "document.getElementById('later').textContent")), 15000);
  const later = await js(en.wc, "document.getElementById('later').textContent");
  ok(german.test(later), 'Übersetzen: später nachgeladener Text wird mitübersetzt', later);
  await sleep(300);
  ok(await js(ui, "document.querySelector('#translate').classList.contains('done')"), 'Übersetzen: Knopf zeigt „übersetzt“');
  await shotAll('16-uebersetzt', k);
  const st = k.translate.storageInfo();
  ok(st.files >= 3, 'Übersetzen: Sprachpaket liegt auf dem Rechner', `${st.files} Dateien, ${Math.round(st.bytes / 1e6)} MB`);
  // Zweiter Klick: Original
  await js(ui, "document.querySelector('#translate').click(), true");
  await sleep(500);
  await settle(en.wc);
  await sleep(500);
  const orig = await js(en.wc, "document.getElementById('h').textContent");
  ok(orig === 'The weather is nice today', 'Übersetzen: zweiter Klick zeigt das Original', orig);
  k.closeTab(en.id);

  // Französisch ohne Sprachangabe: Katti erkennt die Sprache selbst und übersetzt über Englisch.
  const fr = k.createTab(base + '/franzoesisch', { activate: true });
  await settle(fr.wc);
  const t2 = Date.now();
  k.startTranslate(fr);
  await waitFor(() => fr.translate && ['fertig', 'fehler'].includes(fr.translate.phase), 240000, 500);
  const frText = await js(fr.wc, "document.getElementById('h').textContent + ' | ' + document.getElementById('p1').textContent");
  ok(fr.translate && fr.translate.phase === 'fertig' && fr.translate.from === 'fr', 'Übersetzen: Französisch erkannt und übersetzt', `${Math.round((Date.now() - t2) / 1000)} s · ${JSON.stringify(fr.translate)}`);
  ok(german.test(frText), 'Übersetzen: französischer Text ist jetzt Deutsch', frText);
  k.closeTab(fr.id);
  server.close();
}

// Pop-up-Schutz: Werbe-Fenster, strenger Schutz, Umleitungen.
async function popupTest(k) {
  const http = require('http');
  const hits = {};
  let port = 0;
  const server = http.createServer((req, res) => {
    const p = req.url.split('?')[0];
    hits[p] = (hits[p] || 0) + 1;
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    if (p !== '/start') return res.end(`<!doctype html><title>${p}</title><h1>${p}</h1>`);
    res.end(`<!doctype html><html><head><meta charset="utf-8"><title>Startseite</title></head><body style="margin:0">
<button id="werbung" style="position:absolute;left:20px;top:40px;width:220px;height:40px">Video abspielen</button>
<a id="echt" href="http://localhost:${port}/ziel" target="_blank" style="position:absolute;left:20px;top:110px;font-size:20px">Echter Link</a>
<button id="umleiten" style="position:absolute;left:20px;top:170px;width:220px;height:40px">Weiter</button>
<button id="liste" style="position:absolute;left:20px;top:240px;width:220px;height:40px">Liste</button>
<script>
  const listHost = new URLSearchParams(location.search).get('liste');
  document.getElementById('werbung').onclick = () => { window.open('http://localhost:${port}/werbung'); };
  document.getElementById('umleiten').onclick = () => { location.href = 'http://localhost:${port}/fremd'; };
  document.getElementById('liste').onclick = () => { window.open('https://' + listHost + '/'); };
  setTimeout(() => { window.__auto = String(window.open('http://localhost:${port}/auto')); }, 800);
</script></body></html>`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  port = server.address().port;

  await waitFor(() => k.popups.status().ready, 60000, 500);
  const st = k.popups.status();
  ok(st.ready && st.count > 1000, 'Pop-up-Schutz: Regeln wie bei uBlock Origin geladen', `${st.count} Werbe-Domains`);
  const listHost = k.popups.sampleHost();
  ok(!!listHost, 'Pop-up-Schutz: Beispiel-Domain aus der Liste', listHost);

  const clickAt = async (wc, sel) => {
    const r = await js(wc, `(() => { const b = document.querySelector('${sel}').getBoundingClientRect(); return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) }; })()`);
    wc.focus();
    wc.sendInputEvent({ type: 'mouseMove', x: r.x, y: r.y });
    wc.sendInputEvent({ type: 'mouseDown', x: r.x, y: r.y, button: 'left', clickCount: 1 });
    wc.sendInputEvent({ type: 'mouseUp', x: r.x, y: r.y, button: 'left', clickCount: 1 });
    await sleep(1200);
  };
  const ui = k.win().webContents;
  const count = () => k.normalTabs().length;

  const tab = k.createTab(`http://127.0.0.1:${port}/start?liste=${encodeURIComponent(listHost || 'example.invalid')}`, { activate: true });
  await settle(tab.wc);
  await sleep(1500);
  ok(!hits['/auto'] && tab.lastBlocked && tab.lastBlocked.why === 'ohne-klick', 'Pop-up-Schutz: Fenster ohne Klick wird blockiert', JSON.stringify({ hits: hits['/auto'] || 0, last: tab.lastBlocked }));
  await sleep(200);
  ok(!(await js(ui, "document.querySelector('#popupchip').hidden")), 'Pop-up-Schutz: Leiste zeigt „Pop-up blockiert“', await js(ui, "document.querySelector('#popupchip').textContent"));

  let before = count();
  await clickAt(tab.wc, '#werbung');
  ok(hits['/werbung'] === 1 && count() === before + 1, 'Pop-up-Schutz: normales Fenster nach Klick geht auf (ohne strengen Schutz)', `${hits['/werbung'] || 0} Aufrufe`);
  for (const t of k.normalTabs()) if (t !== tab && /\/werbung$/.test(t.wc.getURL())) k.closeTab(t.id);
  k.activateTab(tab.id);
  await sleep(500);

  before = count();
  await clickAt(tab.wc, '#liste');
  ok(count() === before && tab.lastBlocked && tab.lastBlocked.why === 'liste', 'Pop-up-Schutz: Werbe-Domain aus der Liste wird blockiert', JSON.stringify(tab.lastBlocked));
  await sleep(300);
  const banner = k.buildState().banner;
  ok(banner && banner.kind === 'popup', 'Pop-up-Schutz: Katti schlägt den strengen Schutz vor', banner && banner.text);
  await shotAll('17-popup-vorschlag', k);
  const pressed = await js(ui, "(() => { const b = [...document.querySelectorAll('#kattibar button')].find((x) => /Streng/.test(x.textContent)); if (b) b.click(); return !!b; })()");
  await sleep(400);
  ok(pressed && (k.config.get().strictSites || []).includes('127.0.0.1'), 'Pop-up-Schutz: strenger Schutz per Klick eingeschaltet', JSON.stringify(k.config.get().strictSites));

  before = count();
  await clickAt(tab.wc, '#werbung');
  ok(hits['/werbung'] === 1 && count() === before && tab.lastBlocked.why === 'streng', 'Strenger Schutz: Werbe-Fenster nach Klick blockiert', JSON.stringify(tab.lastBlocked));
  await clickAt(tab.wc, '#echt');
  ok(hits['/ziel'] === 1 && count() === before + 1, 'Strenger Schutz: echter Link öffnet sich weiter', `${hits['/ziel'] || 0} Aufrufe`);
  for (const t of k.normalTabs()) if (t !== tab && /\/ziel$/.test(t.wc.getURL())) k.closeTab(t.id);
  k.activateTab(tab.id);
  await sleep(500);
  await clickAt(tab.wc, '#umleiten');
  await sleep(800);
  ok(!hits['/fremd'] && /\/start/.test(tab.wc.getURL()) && tab.lastBlocked.why === 'umleitung', 'Strenger Schutz: heimliche Umleitung blockiert', tab.wc.getURL());
  await shotAll('18-strenger-schutz', k);

  k.config.set({ strictSites: [], popupAllowSites: ['127.0.0.1'] });
  before = count();
  await clickAt(tab.wc, '#werbung');
  ok(hits['/werbung'] === 2, 'Pop-up-Schutz: „Pop-ups erlauben“ wirkt', `${hits['/werbung']} Aufrufe`);
  k.config.set({ popupAllowSites: [] });
  server.close();
}

// Katti-VPN mit einem echten WireGuard-Server (im Test-Rechner eingerichtet).
async function vpnTest(k) {
  const fs = require('fs');
  const conf = fs.readFileSync(process.env.KATTI_TEST_WG, 'utf8');
  ok(!!k.vpn.binary(), 'VPN: Baustein (wireproxy) ist dabei', k.vpn.binary());
  let err = '';
  try { k.vpn.addProfile('[Interface]\nAddress = 10.0.0.2/32\n\n[Peer]\nEndpoint = 1.2.3.4:51820\n', 'kaputt.conf'); } catch (e) { err = e.message; }
  ok(/Schlüssel|WireGuard/.test(err), 'VPN: kaputte Datei wird abgelehnt', err);

  const set = k.openKattiPage('katti://einstellungen/#vpn');
  await settle(set.wc);
  await sleep(800);
  await js(set.wc, `(() => { document.querySelector('#vpnpastebtn').click(); document.querySelector('#vpnpaste').value = ${JSON.stringify(conf)}; document.querySelector('#vpnpastesave').click(); return true; })()`);
  await waitFor(() => k.vpn.status().profiles.length === 1, 5000);
  ok(k.vpn.status().profiles.length === 1, 'VPN: WireGuard-Datei über die Einstellungen hinzugefügt', JSON.stringify(k.vpn.status().profiles));
  const stored = JSON.stringify(k.config.get().vpn || {});
  ok(!/PrivateKey/.test(stored), 'VPN: Schlüssel wird nur verschlüsselt gespeichert');

  const started = Date.now();
  await js(set.wc, "(() => { const s = document.querySelector('#vpnon'); s.checked = true; s.dispatchEvent(new Event('change')); return true; })()");
  await waitFor(() => ['verbunden', 'fehler'].includes(k.vpn.status().phase), 40000, 500);
  let st = k.vpn.status();
  ok(st.phase === 'verbunden', 'VPN: Tunnel steht (WireGuard-Handschlag)', `${Math.round((Date.now() - started) / 1000)} s · ${JSON.stringify({ phase: st.phase, error: st.error, log: st.log })}`);

  const t = k.createTab('http://10.77.0.1:8077/', { activate: true });
  await settle(t.wc);
  await sleep(500);
  const body = await js(t.wc, 'document.body ? document.body.innerText : ""');
  ok(/VPN-OK von 10\.77\.0\.2/.test(body), 'VPN: Verkehr läuft durch den Tunnel', body);
  const leakTest = async (url) => {
    try {
      const res = await session.defaultSession.fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
      return `offen (${res.status})`;
    } catch (e) { return 'gesperrt'; }
  };
  const direct = await leakTest('https://example.com/');
  ok(direct === 'gesperrt', 'VPN: kein Weg am Tunnel vorbei', direct);
  ok(t.wc.getWebRTCIPHandlingPolicy() === 'disable_non_proxied_udp', 'VPN: WebRTC verrät die echte Adresse nicht', t.wc.getWebRTCIPHandlingPolicy());
  const ui = k.win().webContents;
  await sleep(300);
  const btn = await js(ui, "(() => { const b = document.querySelector('#vpnbox'); return { cls: b.className, text: b.textContent.trim() }; })()");
  ok(/verbunden/.test(btn.cls), 'VPN: Knopf in der Leiste zeigt „an“', JSON.stringify(btn));
  await shotAll('19-vpn', k);

  // Not-Aus: Baustein stürzt ab → nichts geht mehr raus, auch nicht direkt.
  k.vpn.simulateCrash();
  await waitFor(() => k.vpn.status().phase === 'fehler', 5000, 100);
  ok(k.vpn.status().phase === 'fehler', 'VPN-Not-Aus: Absturz wird bemerkt', k.vpn.status().error);
  const afterCrash = await leakTest('https://example.com/');
  ok(afterCrash === 'gesperrt', 'VPN-Not-Aus: ohne Tunnel geht nichts ins Internet', afterCrash);
  await shotAll('20-vpn-notaus', k);
  await waitFor(() => k.vpn.status().phase === 'verbunden', 30000, 500);
  ok(k.vpn.status().phase === 'verbunden', 'VPN: verbindet sich nach dem Absturz von selbst neu', k.vpn.status().phase);

  await k.vpn.setEnabled(false);
  await sleep(800);
  const off = await leakTest('https://example.com/');
  ok(/offen/.test(off), 'VPN aus: normale Verbindung wieder da', off);
  ok(t.wc.getWebRTCIPHandlingPolicy() === 'default', 'VPN aus: WebRTC wieder normal', t.wc.getWebRTCIPHandlingPolicy());
}

// VPN-Knopf mit Länder-Auswahl. Braucht ein Tor-Netz (echt oder über KATTI_TEST_TORRC).
// KATTI_TEST_WG_DATEIEN: WireGuard-Dateien mit laufenden Test-Servern, durch Komma getrennt (freiwillig).
async function laenderTest(k) {
  const ui = k.win().webContents;
  await settle(ui);
  const foto = async (name) => {
    await sleep(350);
    if (process.env.KATTI_TEST_FOTOS) {
      try { require('child_process').execFileSync('import', ['-window', 'root', path.join(process.env.KATTI_TEST_FOTOS, name + '.png')]); } catch (e) { console.log('Foto', e.message); }
    } else if (k.vpnPanel()) await shot(name, k.vpnPanel());
  };
  const page = k.active();
  const p = (code) => js(k.vpnPanel(), code);
  const st = () => k.vpn.status();
  const done = (ms = 100000) => waitFor(() => ['verbunden', 'fehler'].includes(st().phase), ms, 150);
  const route = () => session.defaultSession.resolveProxy('https://example.com/');
  const open = async () => {
    if (!k.vpnPanel()) { await sleep(300); await js(ui, "document.querySelector('#vpnland').click()"); }
    await waitFor(async () => k.vpnPanel() && await p("document.querySelectorAll('.land').length > 0"), 5000, 50);
    return k.vpnPanel();
  };
  const pickLand = (id) => p(`(() => { const all = [...document.querySelectorAll('.land')].filter((r) => r.dataset.id === ${JSON.stringify(id)}); if (all.length) all[all.length - 1].click(); return all.length; })()`);

  await foto('30-aus');
  await js(ui, "document.querySelector('#vpnbtn').click()");
  await waitFor(() => !!k.vpnPanel(), 3000, 50);
  await open();
  watchConsole(k.vpnPanel(), 'Länder-Auswahl');
  ok(!!k.vpnPanel(), 'VPN-Knopf ohne Land: Auswahl geht auf');
  const lands = await p("[...document.querySelectorAll('.land .name')].map((n) => n.textContent)");
  ok(lands.includes('Deutschland') && lands.includes('Niederlande') && lands.includes('USA'), 'Auswahl zeigt Länder ohne Konto', lands.join(', '));
  ok(await waitFor(() => p("[...document.querySelectorAll('.land img')].every((i) => i.complete && i.naturalWidth > 0)"), 4000), 'Flaggen sind da');
  await foto('31-auswahl');

  await p("(() => { const s = document.querySelector('#search'); s.value = 'holland'; s.dispatchEvent(new Event('input')); })()");
  const hits = await p("[...document.querySelectorAll('.land')].map((r) => r.dataset.id).join()");
  ok(hits === 'tor:NL', 'Suche findet „holland“', hits);
  await p("(() => { const s = document.querySelector('#search'); s.value = ''; s.dispatchEvent(new Event('input')); })()");

  await pickLand('tor:DE');
  await sleep(200);
  ok(await p("!document.querySelector('#ask').hidden") && st().phase === 'aus', 'Erstes Mal ohne Konto: Hinweis kommt vor dem Verbinden');
  await foto('32-hinweis');
  let t0 = Date.now();
  await p("document.querySelector('#askyes').click()");
  await waitFor(() => st().enabled, 3000, 20);
  const early = await route();
  ok(/127\.0\.0\.1:9\b/.test(early), 'Not-Aus gilt schon beim Verbinden', early);
  await waitFor(() => st().progress > 10, 20000, 30);
  await foto('33-verbindet');
  await done();
  ok(st().phase === 'verbunden' && st().code === 'DE', 'Deutschland verbunden', `${((Date.now() - t0) / 1000).toFixed(1)} s · ${JSON.stringify({ phase: st().phase, ip: st().ip, code: st().code, error: st().error, log: st().log })}`);
  const ipDe = st().ip;
  ok(/SOCKS5 127\.0\.0\.1:\d+$/.test(await route()), 'Alles läuft durch den Weg, kein Ausweichen', await route());
  ok(page.wc.getWebRTCIPHandlingPolicy() === 'disable_non_proxied_udp', 'WebRTC verrät die echte Adresse nicht');
  await foto('34-verbunden');

  await open();
  t0 = Date.now();
  await pickLand('tor:NL');
  await waitFor(() => st().active === 'tor:NL', 2000, 10);
  await done();
  ok(st().phase === 'verbunden' && st().code === 'NL' && st().ip !== ipDe, 'Wechsel in die Niederlande', `${((Date.now() - t0) / 1000).toFixed(1)} s · ${st().ip} ${st().code} ${st().error}`);
  // Im echten Tor-Netz bricht schon mal eine Verbindung ab. Das zählt extra und nicht als falsches Land.
  const where = [];
  const broken = [];
  for (let i = 0; i < 14 && where.length < 6; i++) {
    await session.defaultSession.closeAllConnections();
    try {
      const { IP } = await (await session.defaultSession.fetch('https://check.torproject.org/api/ip?' + i, { cache: 'no-store', signal: AbortSignal.timeout(15000) })).json();
      where.push(`${await require('./torland').countryOf(IP) || '?'} ${IP}`);
    } catch (e) { broken.push(e.message); }
  }
  ok(where.length >= 4 && where.every((c) => c.startsWith('NL ')), 'Auch weitere Verbindungen enden alle im gewählten Land', `${where.join(', ')}${broken.length ? ' · abgebrochen: ' + broken.join(' | ') : ''}`);
  k.loadInTab(page, 'https://check.torproject.org/');
  await settle(page.wc);
  await foto('35-niederlande');

  console.log('SELBSTTEST Info: Länder ohne Konto: ' + (k.config.get().vpn.torLaender || []).map((e) => e.cc + ' ' + e.n).join(', '));
  // Indonesien steht immer in der Liste. Gibt es dort keinen Server, bleibt die alte Verbindung.
  await open();
  const indo = await p("(() => { const r = document.querySelector('.land[data-id=\"tor:ID\"]'); return r ? r.textContent : ''; })()");
  ok(/Indonesien/.test(indo), 'Indonesien steht in der Liste', indo);
  await pickLand('tor:ID');
  await waitFor(() => st().active === 'tor:ID', 2000, 5);
  await sleep(300);
  await done(60000);
  if ((k.config.get().vpn.torLaender || []).some((e) => e.cc === 'ID')) {
    ok(st().phase !== 'verbunden' || st().active === 'tor:ID', 'Indonesien verbunden oder ehrlich gemeldet', JSON.stringify({ p: st().phase, c: st().code, e: st().error }));
  } else {
    await waitFor(() => st().phase === 'verbunden', 30000, 100);
    await sleep(300);
    ok(st().active === 'tor:NL' && st().code === 'NL', 'Kein Server in Indonesien: zurück in die Niederlande', JSON.stringify({ a: st().active, c: st().code }));
    ok(/Indonesien/.test(await p("document.querySelector('#msg').textContent")), 'Auswahl erklärt, warum', await p("document.querySelector('#msg').textContent"));
    await foto('35b-indonesien');
  }

  // Schnell hintereinander klicken: das letzte Land gewinnt.
  await open();
  await pickLand('tor:DE');
  await sleep(60);
  await pickLand('tor:SE');
  await sleep(60);
  await pickLand('tor:NL');
  await sleep(100);
  await done();
  await sleep(1500);
  ok(st().phase === 'verbunden' && st().code === 'NL' && st().active === 'tor:NL', 'Schnelles Umschalten: letztes Land gewinnt', JSON.stringify({ a: st().active, c: st().code, p: st().phase, e: st().error }));

  // Absturz: Not-Aus, dann von selbst wieder da.
  k.vpn.simulateCrash();
  await waitFor(() => st().phase === 'fehler', 5000, 20);
  ok(st().phase === 'fehler' && /127\.0\.0\.1:9\b/.test(await route()), 'Not-Aus nach Absturz: nichts geht raus', await route());
  await open();
  await foto('36-notaus');
  await waitFor(() => st().phase === 'verbunden', 90000, 200);
  ok(st().phase === 'verbunden' && st().code === 'NL', 'Verbindet sich nach dem Absturz von selbst neu', st().error);

  // Ein Klick aus, ein Klick an (Tor bleibt kurz bereit).
  if (k.vpnPanel()) k.vpnPanel().emit('blur');
  await sleep(300);
  await js(ui, "document.querySelector('#vpnbtn').click()");
  await waitFor(() => !st().enabled, 3000, 20);
  ok(!st().enabled && !/127\.0\.0\.1:9\b|SOCKS5/.test(await route()), 'Ein Klick: VPN aus, normale Verbindung', await route());
  t0 = Date.now();
  await js(ui, "document.querySelector('#vpnbtn').click()");
  await waitFor(() => st().enabled, 3000, 20);
  await done();
  ok(st().phase === 'verbunden' && st().code === 'NL', 'Ein Klick: VPN wieder an, gleiches Land', `${((Date.now() - t0) / 1000).toFixed(1)} s ${JSON.stringify({ p: st().phase, c: st().code, ip: st().ip, a: st().active, e: st().error })}`);

  // Eigene VPN-Dateien (schnelle Länder)
  const files = (process.env.KATTI_TEST_WG_DATEIEN || '').split(',').filter(Boolean);
  if (files.length) {
    k.offerVpnFile(files[0]);
    await sleep(500);
    ok(k.buildState().banner && /VPN-Datei erkannt: /.test(k.buildState().banner.text), 'Heruntergeladene VPN-Datei wird erkannt', k.buildState().banner && k.buildState().banner.text);
    await foto('37-datei-erkannt');
    for (const f of files) { k.offerVpnFile(f); k.bannerAction('vpndatei'); await sleep(700); }
    ok(st().profiles.length === files.length && st().profiles.every((x) => x.cc), 'Dateien hinzugefügt, Land erkannt', st().profiles.map((x) => `${x.name}: ${x.land}`).join(', '));
    ok(!/PrivateKey/.test(JSON.stringify(k.config.get().vpn)), 'Schlüssel liegt nur verschlüsselt in den Einstellungen');
    await open();
    await foto('38-schnelle-laender');
    for (const x of st().profiles) {
      await open();
      t0 = Date.now();
      await pickLand(x.id);
      await waitFor(() => st().active === x.id && st().phase !== 'verbunden', 2000, 5);
      await done(45000);
      ok(st().phase === 'verbunden' && st().activeCc === x.cc, `Schnelles Land ${x.land} verbunden`, `${((Date.now() - t0) / 1000).toFixed(1)} s ${st().error}`);
      k.loadInTab(page, 'http://10.77.0.1:8077/');
      await settle(page.wc);
      ok(new RegExp('WG-' + x.cc).test(await js(page.wc, 'document.body.innerText')), `Seite kommt durch den Server ${x.land}`, await js(page.wc, 'document.title'));
    }
    await open();
    await foto('39-wireguard-an');
    await pickLand('tor:DE');
    await waitFor(() => st().active === 'tor:DE', 2000, 10);
    await done();
    ok(st().phase === 'verbunden' && st().code === 'DE', 'Zurück auf ein Land ohne Konto', st().error);
    const set = k.openKattiPage('katti://einstellungen/#vpn');
    await settle(set.wc);
    await foto('40-einstellungen');
  }
  ok(consoleErrors.length === 0, 'Keine Fehlermeldungen in der Auswahl', consoleErrors.join(' | '));
  console.log('HILFSPROGRAMM ' + k.vpn.helperPid());
}

// Komfort: Schutz-Knöpfe, Download-Stopp, Tabs verschieben/anheften, Tab-Karte, Vorschläge, Rechtsklick, Fotos, Töne.
async function komfortTest(k) {
  const http = require('http');
  const os = require('os');
  const { clipboard, nativeImage } = require('electron');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'katti-downloads-'));
  app.setPath('downloads', dir);
  const server = http.createServer((q, r) => {
    const u = new URL(q.url, 'http://x');
    if (u.pathname === '/datei') {
      const n = Number(u.searchParams.get('n'));
      r.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': `attachment; filename="${u.searchParams.get('f')}"`, 'content-length': n });
      return r.end(Buffer.alloc(n, 65));
    }
    if (u.pathname === '/bild.svg') { r.writeHead(200, { 'content-type': 'image/svg+xml' }); return r.end('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><rect width="160" height="90" fill="#e8741c"/></svg>'); }
    const n = u.pathname.slice(1) || 'start';
    r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    return r.end(`<!doctype html><html lang="en"><title>Seite ${n} über Drachen</title><body style="margin:0;font:20px/1.6 Georgia,serif;background:hsl(${(n.charCodeAt(0) * 47) % 360} 45% 90%)"><div style="padding:50px 70px"><h1>Seite ${n}</h1><p id="t">Ein kleiner Text über Drachen in den Bergen.</p><p><a id="d" href="/datei?f=rechnung.pdf&n=300000">Datei laden</a> <a id="x" href="/datei?f=spiel.exe&n=5000">Programm laden</a></p><img id="i" src="/bild.svg"><p><input id="e" value="Text im Feld"></p><div style="height:2400px;background:linear-gradient(#ffaa0033,#0088ff66)"></div><p>Ganz unten</p></div>`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const ui = k.win().webContents;
  await settle(ui);
  const foto = async (name) => {
    await sleep(350);
    if (process.env.KATTI_TEST_FOTOS) {
      try { require('child_process').execFileSync('import', ['-window', 'root', path.join(process.env.KATTI_TEST_FOTOS, name + '.png')]); } catch (e) { console.log('Foto', e.message); }
    } else await shotAll(name, k);
  };
  const el = (sel) => js(ui, `(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), w: r.width, h: r.height }; })()`);
  const mouse = (type, x, y, more = {}) => ui.sendInputEvent({ type, x, y, button: 'left', clickCount: 1, ...more });
  const labels = (list) => (list || []).filter((i) => i && i.label).map((i) => i.label);
  const blocked = async () => { try { await session.defaultSession.fetch('https://www.googletagmanager.com/gtm.js', { cache: 'no-store' }); return false; } catch (e) { return /BLOCKED_BY_CLIENT/.test(e.message); } };

  const a = k.active();
  k.loadInTab(a, base + '/alpha');
  await settle(a.wc);
  watchConsole(ui, 'Leiste');

  // 1. Übersetzen-Knopf und Schutz-Knöpfe
  ok(await js(ui, "(() => { const b = document.querySelector('#translate'); return !b.hidden && b.textContent.trim() === 'Übersetzen' && b.getBoundingClientRect().width > 60; })()"), 'Übersetzen-Knopf steht mit Beschriftung in der Leiste');
  await waitFor(() => k.adblock.status().ready, 60000, 200);
  await foto('50-leiste-an');
  ok(await blocked(), 'Werbeblocker an: Tracker wird blockiert');
  await js(ui, "document.querySelector('#shield').click()");
  await waitFor(() => !k.adblock.status().enabled, 3000, 50);
  ok(!(await blocked()) && k.config.get().adblock === false, 'Ein Klick: Werbeblocker aus, ohne Neustart');
  await settle(a.wc);
  await js(ui, "document.querySelector('#dlstop').click()");
  await sleep(200);
  ok(k.dl.status().stop, 'Ein Klick: Download-Stopp an');
  await foto('51-adblock-aus-stopp-an');
  await js(ui, "document.querySelector('#shield').click()");
  await waitFor(() => k.adblock.status().enabled, 3000, 50);
  ok(await blocked(), 'Noch ein Klick: Werbeblocker wieder an');
  await settle(a.wc);

  // 2. Download-Stopp
  await js(a.wc, "document.querySelector('#d').click()");
  await waitFor(() => k.dl.held().length === 1, 5000, 50);
  await sleep(700);
  ok(k.dl.held().length === 1 && !fs.readdirSync(dir).includes('rechnung.pdf'), 'Download wird angehalten, keine fertige Datei', fs.readdirSync(dir).join(', '));
  ok(k.banner() && k.banner().kind === 'dlstopp' && /rechnung\.pdf/.test(k.banner().text), 'Katti fragt nach', k.banner() && k.banner().text);
  await foto('52-download-gestoppt');
  k.bannerAction('dlladen');
  await waitFor(() => k.dl.list()[0].state === 'completed', 8000, 50);
  ok(fs.existsSync(path.join(dir, 'rechnung.pdf')) && fs.statSync(path.join(dir, 'rechnung.pdf')).size === 300000, '„Laden“ holt die Datei vollständig');
  await js(a.wc, "document.querySelector('#x').click()");
  await waitFor(() => k.dl.held().length === 1, 5000, 50);
  await sleep(300);
  ok(/Achtung/.test(k.banner().text), 'Programme bekommen eine Warnung', k.banner().text);
  await foto('53-programm');
  k.bannerAction('dlweg');
  await sleep(600);
  ok(fs.readdirSync(dir).join() === 'rechnung.pdf', '„Verwerfen“ hinterlässt nichts', fs.readdirSync(dir).join(', '));
  const imgMenu = k.menu(a.wc, { x: 5, y: 5, mediaType: 'image', srcURL: base + '/bild.svg', editFlags: {} }, a);
  imgMenu.find((i) => i.label === 'Bild speichern').click();
  await waitFor(() => fs.existsSync(path.join(dir, 'bild.svg')), 5000, 50);
  ok(fs.existsSync(path.join(dir, 'bild.svg')), 'Selbst per Rechtsklick gespeichert: lädt trotz Stopp');
  const dt = k.openKattiPage('katti://downloads/');
  watchConsole(dt.wc, 'Downloads');
  await settle(dt.wc);
  ok(await js(dt.wc, "document.querySelectorAll('#list .row').length === 3 && document.querySelector('#stop').checked"), 'Downloads-Seite zeigt alle drei');
  await foto('54-downloads');
  k.toggleDownloadStop(false);

  // 3. Tabs: Karte, verschieben, anheften
  const tabsMade = ['beta', 'gamma', 'delta'].map((n) => k.createTab(`${base}/${n}`, { activate: false, user: true }));
  for (const t of tabsMade) await settle(t.wc);
  k.activateTab(tabsMade[1].id);
  await sleep(700);
  k.activateTab(a.id);
  await sleep(600);
  const gamma = tabsMade[1];
  let pos = await el(`.tab[data-id="${gamma.id}"]`);
  mouse('mouseMove', pos.x, pos.y);
  await waitFor(() => k.card(), 4000, 50);
  await sleep(300);
  const info = k.card() ? await js(k.card(), "({ t: document.querySelector('#title').textContent, h: document.querySelector('#host').textContent, f: document.querySelector('#facts').textContent, img: !document.querySelector('#thumb').hidden && document.querySelector('#thumb').naturalWidth })") : null;
  ok(info && /Seite gamma/.test(info.t) && info.img > 0, 'Tab-Karte mit Titel, Details und Vorschaubild', JSON.stringify(info));
  await foto('55-tab-karte');
  mouse('mouseMove', 400, 300);
  await js(ui, `document.querySelector('.tab[data-id="${gamma.id}"]').dispatchEvent(new MouseEvent('mouseleave'))`);
  await waitFor(() => !k.card(), 2000, 50);
  ok(!k.card(), 'Karte verschwindet wieder');

  const before = k.order();
  const first = await el(`.tab[data-id="${before[0]}"]`);
  const lastId = before[before.length - 1];
  pos = await el(`.tab[data-id="${lastId}"]`);
  mouse('mouseDown', pos.x, pos.y);
  for (let i = 1; i <= 12; i++) { mouse('mouseMove', Math.round(pos.x + (first.x - 30 - pos.x) * (i / 12)), pos.y, { modifiers: ['leftButtonDown'] }); await sleep(25); }
  await foto('56-verschieben');
  mouse('mouseUp', first.x - 30, pos.y);
  await sleep(300);
  ok(k.order()[0] === lastId, 'Tab mit der Maus ganz nach links gezogen', `${before} → ${k.order()}`);
  ok((await js(ui, "[...document.querySelectorAll('.tab')].map((t) => Number(t.dataset.id))")).join() === k.order().join(), 'Leiste und Reihenfolge stimmen überein');

  k.pinTab(gamma.id, true);
  await sleep(200);
  ok(k.order()[0] === gamma.id, 'Angehefteter Tab steht links');
  labels(k.tabMenu(a.id)).includes('Andere Tabs schließen') && k.tabMenu(a.id).find((i) => i.label === 'Andere Tabs schließen').click();
  await sleep(300);
  ok(k.order().join() === [gamma.id, a.id].join(), '„Andere Tabs schließen“ lässt angeheftete offen', k.order().join());
  k.saveAll();
  ok(k.config.get().session.tabs.some((t) => t.pinned && /gamma/.test(t.url)), 'Anheften bleibt beim nächsten Start');

  // Sehr viele Tabs: der letzte bleibt erreichbar.
  const many = [];
  for (let i = 0; i < 28; i++) many.push(k.createTab('katti://korb/', { activate: false }));
  k.activateTab(many[27].id);
  await sleep(500);
  const inView = (id) => js(ui, `(() => { const r = document.querySelector('.tab[data-id="${id}"]').getBoundingClientRect(); const b = document.querySelector('#tabs').getBoundingClientRect(); return r.left >= b.left - 1 && r.right <= b.right + 1; })()`);
  ok(await inView(many[27].id), '30 Tabs: der letzte ist zu sehen');
  await foto('59-viele-tabs');
  k.activateTab(k.order()[0]);
  await sleep(300);
  ok(await inView(k.order()[0]), '30 Tabs: zurück zum ersten');
  for (const m of many) k.closeTab(m.id);

  // 4. Vorschläge beim Tippen
  k.activateTab(a.id);
  ui.focus();
  await js(ui, "(() => { const i = document.querySelector('#address'); i.focus(); i.select(); })()");
  for (const c of 'drachen') { ui.sendInputEvent({ type: 'char', keyCode: c }); await sleep(30); }
  await waitFor(() => k.card(), 3000, 50);
  await sleep(200);
  const rows = k.card() ? await js(k.card(), "[...document.querySelectorAll('.zeile')].map((z) => z.className + '|' + z.textContent)") : [];
  ok(rows.length >= 3 && /suche/.test(rows[0]) && rows.some((r) => /zeile tab/.test(r)) && rows.some((r) => /zeile verlauf/.test(r)), 'Vorschläge: Suche, offener Tab und Verlauf', rows.join(' ‖ '));
  await foto('57-vorschlaege');
  const goal = k.buildSuggestions('drachen').findIndex((x) => x.art === 'verlauf');
  for (let i = 0; i < goal; i++) { ui.sendInputEvent({ type: 'keyDown', keyCode: 'Down' }); await sleep(40); }
  const want = k.buildSuggestions('drachen')[goal].url;
  ui.sendInputEvent({ type: 'keyDown', keyCode: 'Return' });
  ui.sendInputEvent({ type: 'char', keyCode: '\r' });
  await settle(k.active().wc);
  ok(k.active().wc.getURL() === want && !k.card(), 'Pfeiltaste und Enter öffnen den Vorschlag', `${k.active().wc.getURL()} / ${want}`);
  const priv = k.createTab('katti://neuer-tab/', { kind: 'privat', user: true });
  await settle(priv.wc);
  await js(ui, "(() => { const i = document.querySelector('#address'); i.focus(); i.value = 'drachen'; i.dispatchEvent(new InputEvent('input', { inputType: 'insertText' })); })()");
  await sleep(500);
  ok(!k.card(), 'Private Tabs: keine Vorschläge aus dem Verlauf');
  k.closeTab(priv.id);

  // 5. Rechtsklick
  const t = k.active();
  k.loadInTab(t, base + '/alpha');
  await settle(t.wc);
  await js(t.wc, "getSelection().selectAllChildren(document.querySelector('#t'))");
  const text = await js(t.wc, 'getSelection().toString()');
  await clipboard.writeText('leer');
  const sel = k.menu(t.wc, { x: 5, y: 5, mediaType: 'none', selectionText: text, editFlags: { canCopy: true } }, t);
  sel.find((i) => i.label === 'Kopieren').click();
  await sleep(300);
  ok((await clipboard.readText()).trim() === text.trim(), 'Rechtsklick → Kopieren', (await clipboard.readText()));
  ok(['Kopieren', 'Vorlesen', 'Mit Google Translate übersetzen'].every((l) => labels(sel).includes(l)), 'Menü für markierten Text', labels(sel).join(' · '));
  sel.find((i) => i.label === 'Vorlesen').click();
  await waitFor(() => k.banner() && /Vorlese-Stimme/.test(k.banner().text), 4000, 100);
  // Mit Stimme liest Katti gerade vor, ohne Stimme erklärt sie, wie man eine bekommt.
  ok(k.speaking() > 0 || (k.banner() && /Vorlese-Stimme/.test(k.banner().text)), 'Vorlesen startet oder erklärt, was fehlt', k.speaking() ? 'liest' : k.banner() && k.banner().text);
  const pageMenu = labels(k.menu(t.wc, { x: 5, y: 5, mediaType: 'none', editFlags: {} }, t));
  ok(['Zurück', 'Neu laden', 'Alles auswählen', 'Adresse der Seite kopieren', 'Bildschirmfoto', 'Seite speichern', 'Drucken …', 'Quelltext anzeigen', 'Untersuchen'].every((l) => pageMenu.includes(l)), 'Menü für die Seite', pageMenu.join(' · '));
  const linkMenu = labels(k.menu(t.wc, { x: 5, y: 5, mediaType: 'none', linkURL: base + '/zwei', linkText: 'Zwei', editFlags: {} }, t));
  ok(['Link in neuem Tab öffnen', 'Link in privatem Tab öffnen', 'Link-Adresse kopieren', 'Link-Text kopieren', 'Link-Ziel speichern'].every((l) => linkMenu.includes(l)), 'Menü für Links', linkMenu.join(' · '));
  await js(t.wc, "document.querySelector('#e').focus(), document.querySelector('#e').select()");
  const f = { canUndo: true, canRedo: true, canCut: true, canCopy: true, canPaste: true, canDelete: true };
  const field = k.menu(t.wc, { x: 5, y: 5, mediaType: 'none', isEditable: true, selectionText: 'Text im Feld', editFlags: f }, t);
  field.find((i) => i.label === 'Ausschneiden').click();
  await sleep(250);
  ok((await clipboard.readText()) === 'Text im Feld' && (await js(t.wc, "document.querySelector('#e').value")) === '', 'Rechtsklick im Feld → Ausschneiden');
  field.find((i) => i.label === 'Einfügen').click();
  await sleep(250);
  ok((await js(t.wc, "document.querySelector('#e').value")) === 'Text im Feld', 'Rechtsklick im Feld → Einfügen');

  // 6. Bildschirmfotos und Quelltext
  await k.screenshot(t, 'kopieren');
  await sleep(300);
  const clipItem = (await clipboard.read()).find((x) => x.types.includes('image/png'));
  const clipImg = clipItem ? nativeImage.createFromBuffer(Buffer.from(await (await clipItem.getType('image/png')).arrayBuffer())) : nativeImage.createEmpty();
  ok(!clipImg.isEmpty(), 'Bildschirmfoto liegt in der Zwischenablage', JSON.stringify(clipImg.getSize()));
  await k.screenshot(t, 'ganz');
  const png = fs.readdirSync(dir).find((x) => x.endsWith('.png'));
  const size = png ? nativeImage.createFromPath(path.join(dir, png)).getSize() : { height: 0 };
  ok(size.height > 2500, 'Ganze Seite als Bild gespeichert', `${png} ${JSON.stringify(size)}`);
  k.showSource(t);
  await settle(k.active().wc);
  ok(k.active().wc.getURL().startsWith('view-source:'), 'Quelltext öffnet sich', k.active().wc.getURL());
  k.closeTab(k.active().id);

  // 7. Töne
  await js(ui, "delete window.kattiLastTon, document.querySelector('#mascot').click()");
  await waitFor(() => js(ui, '!!window.kattiLastTon'), 4000, 100);
  const played = await js(ui, 'window.kattiLastTon');
  ok(played && played.length > 0.5, 'Klick auf Katti: leiser Ton', JSON.stringify(played));
  k.config.set({ toene: { an: false, laut: 60 } });
  await sleep(4200);
  await js(ui, "delete window.kattiLastTon, document.querySelector('#mascot').click()");
  await sleep(500);
  ok(!(await js(ui, '!!window.kattiLastTon')), 'Töne aus: Katti bleibt still');
  const set = k.openKattiPage('katti://einstellungen/#toene');
  watchConsole(set.wc, 'Einstellungen');
  await settle(set.wc);
  await foto('58-einstellungen');
  ok(consoleErrors.length === 0, 'Keine Fehlermeldungen', consoleErrors.join(' | '));
  server.close();
}

// Sicherheit & Komfort: Nur-HTTPS, Gefahrenseiten, Lesezeichen mit Import, Bild im Bild.
async function schutzTest(k) {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const ui = k.win().webContents;
  const tab = k.createTab('http://example.com/', { activate: true });
  await settle(tab.wc);
  await sleep(500);
  ok(/^https:\/\/example\.com/.test(tab.wc.getURL()), 'Nur-HTTPS: http-Adresse wird auf https umgestellt', tab.wc.getURL());

  // Seite, die nur http kann: https dorthin scheitert (der Testserver spricht kein TLS).
  const http = require('http');
  const plainServer = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end('<title>Nur http</title><h1>NUR-HTTP-OK</h1>'); });
  await new Promise((r) => plainServer.listen(18085, '127.0.0.1', r));
  k.loadInTab(tab, 'http://nur-http.katti-selbsttest.de/');
  await waitFor(() => /katti:\/\/fehler/.test(tab.wc.getURL()) && !tab.wc.isLoading(), 30000, 300);
  await sleep(800);
  const u1 = tab.wc.getURL();
  ok(/code=kein-https/.test(u1), 'Nur-HTTPS: Seite ohne https → Katti fragt nach', u1.slice(0, 160));
  await shotAll('20-kein-https', k);
  const clicked = await js(tab.wc, "(() => { const b = [...document.querySelectorAll('button')].find((x) => /Trotzdem unsicher/.test(x.textContent)); if (b) b.click(); return !!b; })()").catch(() => false);
  await waitFor(() => /^http:\/\/nur-http\.katti-selbsttest\.de\//.test(tab.wc.getURL()) && !tab.wc.isLoading(), 20000, 300);
  const txt = await js(tab.wc, 'document.body ? document.body.innerText : ""').catch(() => '');
  ok(clicked && /NUR-HTTP-OK/.test(txt), 'Nur-HTTPS: „Trotzdem unsicher öffnen“ klappt', tab.wc.getURL());
  plainServer.close();

  await waitFor(() => k.shield.status().ready, 60000, 500);
  const ds = k.shield.status();
  ok(ds.ready && ds.count > 1000, 'Schutz: Liste gefährlicher Seiten geladen', `${ds.count} Einträge ${ds.error || ''}`);
  const bad = k.shield.sample('betrug') || k.shield.sample();
  if (bad) {
    k.loadInTab(tab, `https://${bad}/`);
    await waitFor(() => /katti:\/\/fehler/.test(tab.wc.getURL()), 15000, 300);
    await sleep(600);
    ok(/code=gefahr/.test(tab.wc.getURL()), 'Schutz: gefährliche Seite wird gestoppt und gewarnt', `${bad} → ${tab.wc.getURL().slice(0, 100)}`);
    await shotAll('21-gefahr', k);
  } else {
    ok(false, 'Schutz: Beispiel aus der Gefahrenliste', 'keins');
  }

  // Lesezeichen: Stern in der Adressleiste
  k.loadInTab(tab, 'https://example.com/');
  await settle(tab.wc);
  await sleep(500);
  await js(ui, "document.querySelector('#star').click(), true");
  await sleep(500);
  ok(!!k.bookmarks.findByUrl(tab.wc.getURL()), 'Lesezeichen: Stern merkt die Seite', tab.wc.getURL());

  // Umzug: falsches Chrome-Profil mit Lesezeichen und Verlauf anlegen
  const prof = path.join(os.homedir(), '.config', 'google-chrome', 'Default');
  fs.mkdirSync(prof, { recursive: true });
  fs.writeFileSync(path.join(prof, 'Bookmarks'), JSON.stringify({ roots: {
    bookmark_bar: { children: [{ type: 'url', name: 'Wikipedia', url: 'https://de.wikipedia.org/' }, { type: 'folder', name: 'Arbeit', children: [{ type: 'url', name: 'Gießen', url: 'https://www.giessen.de/' }] }] },
    other: { children: [{ type: 'url', name: 'Heise', url: 'https://www.heise.de/' }] }
  } }));
  let sqliteOk = false;
  try {
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(path.join(prof, 'History'));
    db.exec('CREATE TABLE IF NOT EXISTS urls (id INTEGER PRIMARY KEY, url TEXT, title TEXT, visit_count INTEGER, last_visit_time INTEGER, hidden INTEGER DEFAULT 0)');
    const t = (Date.now() + 11644473600000) * 1000;
    db.prepare('INSERT INTO urls (url, title, visit_count, last_visit_time, hidden) VALUES (?, ?, 1, ?, 0)').run('https://www.uni-giessen.de/', 'JLU Gießen', t);
    db.close();
    sqliteOk = true;
  } catch (e) { console.log('SELBSTTEST Info: node:sqlite nicht verfügbar', e.message); }
  const bm = k.openKattiPage('katti://lesezeichen/');
  await settle(bm.wc);
  await sleep(1200);
  const btn = await js(bm.wc, "(() => { const b = [...document.querySelectorAll('#sources button')].find((x) => /Chrome/.test(x.textContent)); if (b) b.click(); return b ? b.textContent : ''; })()");
  await waitFor(async () => /✓|Das hat nicht|Keine/.test(await js(bm.wc, "document.querySelector('#importmsg').textContent")), 15000, 300);
  const msg = await js(bm.wc, "document.querySelector('#importmsg').textContent");
  ok(/✓ 3 Lesezeichen/.test(msg), 'Umzug: Lesezeichen aus Chrome übernommen', `${btn} → ${msg}`);
  if (sqliteOk) ok(/1 Einträge im Verlauf/.test(msg), 'Umzug: Verlauf aus Chrome übernommen', msg);
  const all = k.bookmarks.list();
  ok(all.some((i) => i.type === 'ordner' && i.title === 'Arbeit') && all.some((i) => i.url === 'https://www.giessen.de/'), 'Umzug: Ordner bleiben erhalten');
  await shotAll('22-lesezeichen', k);

  // Bild im Bild
  const pipHtml = 'data:text/html,' + encodeURIComponent('<video id=v muted autoplay playsinline width=320 height=180></video><script>const c=document.createElement("canvas");c.width=64;c.height=64;const g=c.getContext("2d");setInterval(()=>{g.fillStyle="hsl("+(Date.now()/10%360)+",80%,50%)";g.fillRect(0,0,64,64)},40);v.srcObject=c.captureStream(25);v.play();</script>');
  const pip = k.createTab(pipHtml, { activate: true });
  await settle(pip.wc);
  await sleep(1500);
  k.runAction('pip');
  await sleep(1500);
  const inPip = await js(pip.wc, '!!document.pictureInPictureElement');
  ok(inPip, 'Bild im Bild: Video schwebt im eigenen Fenster');
  k.closeTab(pip.id);
  await waitFor(() => k.adblock.status().ready, 60000, 500);
  ok(k.adblock.status().mode === 'ghostery', 'Werbeblocker mit Cookie-Banner-Listen geladen', JSON.stringify(k.adblock.status()));
}

// Schaut sich das echte YouTube an und schreibt auf, welche Regeln greifen. Lässt den Test nie scheitern,
// denn YouTube zeigt Test-Rechnern oft nur eine Einwilligungs- oder Anmeldeseite.
async function youtubeEcht(k) {
  const count = (wc) => js(wc, `(() => { const n = (s) => { const l = [...document.querySelectorAll(s)]; return l.filter((e) => e.offsetParent !== null).length + '/' + l.length; };
    return { titel: document.title, adresse: location.href.slice(0, 90), related: n('#related'), empfohlen: n('#related yt-lockup-view-model, #related ytd-compact-video-renderer'), shortsMenue: n('a[title="Shorts"]'), shortsRegal: n('ytd-reel-shelf-renderer, ytd-rich-shelf-renderer[is-shorts], grid-shelf-view-model, ytm-shorts-lockup-view-model'), shortsLinks: n('a[href^="/shorts/"]'), autoplay: (document.querySelector('.ytp-autonav-toggle-button') || { getAttribute: () => 'fehlt' }).getAttribute('aria-checked'), kommentare: n('ytd-comments'), suche: n('ytd-video-renderer') }; })()`);
  for (const [name, url] of [['video', 'https://www.youtube.com/watch?v=aqz-KE-bpKQ'], ['suche', 'https://www.youtube.com/results?search_query=drachen'], ['start', 'https://www.youtube.com/']]) {
    try {
      k.setRuhe({ an: false });
      const t = k.createTab(url, { activate: true });
      await settle(t.wc);
      await sleep(7000);
      console.log(`YOUTUBE ${name} AUS ${JSON.stringify(await count(t.wc))}`);
      await shot(`70-yt-${name}-aus`, t.wc);
      k.setRuhe({ an: true });
      await sleep(1500);
      console.log(`YOUTUBE ${name} AN  ${JSON.stringify(await count(t.wc))}`);
      await shot(`71-yt-${name}-an`, t.wc);
    } catch (e) { console.log(`YOUTUBE ${name} ${e.message}`); }
  }
  k.setRuhe({ an: false });
}

async function run(k) {
  const timeout = setTimeout(() => {
    console.log('SELBSTTEST ✗ Zeitüberschreitung');
    app.exit(2);
  }, 9 * 60 * 1000);
  try {
    if (process.argv.includes('--yt-attrappe')) await ytAttrappe(k);
    else if (process.argv.includes('--neues')) await neueFunktionen(k);
    else if (process.argv.includes('--popups')) await popupTest(k);
    else if (process.argv.includes('--vpn')) await vpnTest(k);
    else if (process.argv.includes('--laender')) await laenderTest(k);
    else if (process.argv.includes('--komfort')) await komfortTest(k);
    else if (process.argv.includes('--youtube-echt')) await youtubeEcht(k);
    else if (process.argv.includes('--schutz')) await schutzTest(k);
    else if (process.argv.includes('--phase2')) await phase2(k);
    else await phase1(k);
  } catch (err) {
    ok(false, 'Selbsttest ohne Absturz', err && err.stack);
  }
  clearTimeout(timeout);
  console.log(`SELBSTTEST FERTIG: ${passed} bestanden, ${failed} fehlgeschlagen`);
  // Wie ein normales Beenden (zeigt, ob Katti beim Schließen sauber herunterfährt).
  app.once('quit', () => console.log('SELBSTTEST BEENDET'));
  setTimeout(() => app.quit(), 500);
}

module.exports = { run };
