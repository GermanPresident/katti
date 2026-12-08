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
  await shotAll('08-einstellungen', k);

  // 8. YouTube-Blocker im echten YouTube
  const yt = k.createTab('https://www.youtube.com/watch?v=jNQXAC9IVRw', { activate: true });
  await settle(yt.wc, 30000);
  await sleep(3000);
  const ytInfo = await js(yt.wc, "(() => { const d = Object.getOwnPropertyDescriptor(window, 'ytInitialPlayerResponse'); return { blocker: !!window.__kattiYT, mode: String(window.__kattiYT), hook: !!(d && d.get), hasData: !!window.ytInitialPlayerResponse, ads: window.ytInitialPlayerResponse ? ['adPlacements','playerAds','adSlots'].filter(k => { const v = window.ytInitialPlayerResponse[k]; return Array.isArray(v) ? v.length > 0 : !!v; }) : null, title: document.title }; })()").catch((e) => ({ error: e.message }));
  ok(ytInfo && ytInfo.blocker, 'YouTube-Blocker läuft auf youtube.com', JSON.stringify(ytInfo));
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
  k.config.set({ dns: 'aus' });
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

// Fehlersuche: Neustart-Zustand mit gezielt veränderten Bedingungen beenden.
async function variante(k, name) {
  console.log('SELBSTTEST Variante', name);
  await sleep(4000);
  const { session } = require('electron');
  const sw = () => { try { return JSON.stringify(Object.values(session.defaultSession.serviceWorkers.getAllRunning()).map((w) => w.scope)); } catch (e) { return 'Fehler ' + e.message; } };
  const act = k.active();
  console.log('SELBSTTEST Info: aktiver Tab', act && act.wc && !act.wc.isDestroyed() ? act.wc.getURL() : '-', '· laufende Service Worker', sw());
  if (name === 'sw-weg') {
    await session.defaultSession.clearStorageData({ storages: ['serviceworkers'] });
    await sleep(2000);
    console.log('SELBSTTEST Info: danach', sw());
  }
  if (name === 'warten') await sleep(60000);
  if (name === 'laden') {
    for (const t of k.normalTabs()) { k.activateTab(t.id); await sleep(400); }
    await sleep(4000);
  }
  if (name === 'tabs-zu') {
    for (const t of k.normalTabs()) {
      try { k.win.contentView.removeChildView(t.view); } catch (e) { console.log('removeChildView', e.message); }
      try { t.wc.close(); } catch (e) { console.log('close', e.message); }
    }
    await sleep(3000);
  }
  if (name === 'erweiterung-weg') {
    for (const e of k.extensions.list()) await k.extensions.remove(e.id);
    await sleep(3000);
  }
}

async function run(k) {
  const timeout = setTimeout(() => {
    console.log('SELBSTTEST ✗ Zeitüberschreitung');
    app.exit(2);
  }, 9 * 60 * 1000);
  try {
    if (process.env.KATTI_VARIANTE) await variante(k, process.env.KATTI_VARIANTE);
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
