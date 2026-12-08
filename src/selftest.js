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
      const body = await js(tt.wc, 'document.body ? document.body.innerText : ""').catch(() => '');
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
  // Jeder Anbieter in der Liste muss als DoH-Server antworten.
  for (const [id, p] of Object.entries(k.network.DNS_PROVIDERS)) {
    if (!p.servers.length) continue;
    const r = await k.network.testDoh(p.servers[0]);
    ok(r.ok, `DoH-Anbieter ${id} antwortet`, r.ok ? `${r.ms} ms` : r.error);
  }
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
  const server = https.createServer({ cert: fs.readFileSync(process.env.KATTI_TEST_CERT), key: fs.readFileSync(process.env.KATTI_TEST_KEY) }, (req, res) => {
    const url = new URL(req.url, 'https://www.youtube.com');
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
  server.close();
}

async function run(k) {
  const timeout = setTimeout(() => {
    console.log('SELBSTTEST ✗ Zeitüberschreitung');
    app.exit(2);
  }, 9 * 60 * 1000);
  try {
    if (process.argv.includes('--yt-attrappe')) await ytAttrappe(k);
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
