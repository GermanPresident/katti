'use strict';
// Katti-VPN: ein echter WireGuard-Tunnel nur für Katti.
// Dafür läuft „wireproxy“ (WireGuard komplett ohne Admin-Rechte) als kleines Hilfsprogramm
// und stellt den Tunnel als SOCKS5-Proxy auf 127.0.0.1 bereit. Katti schickt dann
// alles durch diesen Proxy. Fällt der Tunnel aus, geht nichts mehr raus (Not-Aus) –
// es gibt keinen stillen Rückfall auf die normale Verbindung.
// Zwei Wege, ein Land zu wählen:
//   • WireGuard-Datei vom VPN-Anbieter, z. B. kostenlos von Proton VPN – schnell.
//   • Ohne Konto über das Tor-Netz (torland.js) – geht sofort, ist aber langsamer.
const { app, session } = require('electron');
const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const net = require('net');
const http = require('http');
const config = require('./config');
const laender = require('./laender');
const torland = require('./torland');

const KEY = /^[A-Za-z0-9+/]{42,43}=$/;
const BLACKHOLE = { proxyRules: 'socks5://127.0.0.1:9', proxyBypassRules: '<-loopback>' };

let hooks = { encrypt: (s) => s, decrypt: (s) => s, onChange: () => {}, applyProxy: async () => {}, ipInfo: async () => ({}), torIp: async () => '', geoFile: () => '' };
let proc = null;
let state = { phase: 'aus', port: null, infoPort: null, error: '', ip: '', land: '', code: '', since: 0, profile: '', progress: 0, kind: '', cc: '', reason: '' };
let run = 0; // zählt jeden Verbindungsversuch: ein neuer macht alle älteren ungültig
let restarts = 0;
let stopping = false;
let healthTimer = null;
const log = [];

function setState(patch) {
  Object.assign(state, patch);
  try { hooks.onChange(); } catch { /* egal */ }
}

function cfg() {
  const v = config.get().vpn || {};
  return {
    enabled: !!v.enabled,
    active: v.active || '', // Kennung einer WireGuard-Verbindung oder „tor:NL“
    profiles: Array.isArray(v.profiles) ? v.profiles : [],
    recent: Array.isArray(v.recent) ? v.recent : [],
    torOk: !!v.torOk, // Hinweis zum Tor-Weg gelesen
    torLaender: Array.isArray(v.torLaender) ? v.torLaender : []
  };
}

// „tor:NL“ → „NL“, sonst leer
const torCountry = (id) => { const m = /^tor:([A-Z]{2})$/.exec(id || ''); return m ? laender.clean(m[1]) : ''; };

function usable(id) {
  const c = cfg();
  return torCountry(id) ? torland.available() : c.profiles.some((p) => p.id === id);
}

function save(patch) {
  config.set({ vpn: { ...cfg(), ...patch } });
}

// ── WireGuard-Datei prüfen ────────────────────────────────────
function parse(text) {
  const src = String(text || '').replace(/\r/g, '');
  if (src.length > 20000) throw new Error('Die Datei ist zu groß für eine WireGuard-Datei.');
  const sections = [];
  let cur = null;
  for (const raw of src.split('\n')) {
    const line = raw.replace(/[#;].*$/, '').trim();
    if (!line) continue;
    const head = /^\[(\w+)\]$/.exec(line);
    if (head) { cur = { name: head[1].toLowerCase(), keys: [] }; sections.push(cur); continue; }
    const kv = /^([A-Za-z]+)\s*=\s*(.*)$/.exec(line);
    if (!kv || !cur) continue;
    cur.keys.push([kv[1], kv[2].trim()]);
  }
  const iface = sections.find((s) => s.name === 'interface');
  const peers = sections.filter((s) => s.name === 'peer');
  const get = (s, k) => { const e = s && s.keys.find(([key]) => key.toLowerCase() === k); return e ? e[1] : ''; };
  if (!iface || !peers.length) throw new Error('Das ist keine WireGuard-Datei ([Interface] und [Peer] fehlen).');
  const privateKey = get(iface, 'privatekey');
  if (!KEY.test(privateKey)) throw new Error('In der Datei fehlt der private Schlüssel (PrivateKey).');
  if (!get(iface, 'address')) throw new Error('In der Datei fehlt die Adresse (Address).');
  const peer = peers[0];
  if (!KEY.test(get(peer, 'publickey'))) throw new Error('Beim Server fehlt der öffentliche Schlüssel (PublicKey).');
  const endpoint = get(peer, 'endpoint');
  if (!/^[\w.\-[\]:]+:\d{1,5}$/.test(endpoint)) throw new Error('Beim Server fehlt die Adresse (Endpoint).');
  // Nur Felder übernehmen, die wireproxy kennt – Skripte wie PostUp fliegen raus.
  const allowIface = ['privatekey', 'address', 'dns', 'mtu', 'listenport'];
  const allowPeer = ['publickey', 'presharedkey', 'endpoint', 'allowedips', 'persistentkeepalive'];
  const out = ['[Interface]'];
  for (const [k, v] of iface.keys) if (allowIface.includes(k.toLowerCase())) out.push(`${k} = ${v}`);
  for (const p of peers) {
    out.push('', '[Peer]');
    for (const [k, v] of p.keys) if (allowPeer.includes(k.toLowerCase())) out.push(`${k} = ${v}`);
    if (!get(p, 'persistentkeepalive')) out.push('PersistentKeepalive = 25');
  }
  return { text: out.join('\n') + '\n', endpoint, dns: get(iface, 'dns') };
}

function guessName(endpoint, fileName) {
  const base = String(fileName || '').replace(/\.conf$/i, '').replace(/[^\w .\-#()äöüÄÖÜß]/g, '').trim();
  if (base) return base.slice(0, 40);
  return endpoint.replace(/:\d+$/, '').slice(0, 40);
}

function addProfile(text, fileName) {
  const parsed = parse(text);
  const list = cfg().profiles;
  if (list.length >= 60) throw new Error('Es sind schon 60 VPN-Verbindungen gespeichert. Lösch zuerst eine.');
  const host = parsed.endpoint.replace(/:\d+$/, '');
  const twin = list.find((p) => { const old = hooks.decrypt(p.enc); return old && old === parsed.text; });
  if (twin) return twin; // dieselbe Datei noch mal: nicht doppelt anlegen
  const profile = {
    id: crypto.randomBytes(6).toString('hex'),
    name: guessName(parsed.endpoint, fileName),
    endpoint: host,
    cc: laender.detect({ text, fileName, host, geoFile: hooks.geoFile() }),
    enc: hooks.encrypt(parsed.text),
    added: Date.now()
  };
  save({ profiles: [...list, profile], active: cfg().active || profile.id });
  return profile;
}

function removeProfile(id) {
  const c = cfg();
  const profiles = c.profiles.filter((p) => p.id !== id);
  const active = c.active === id ? (profiles[0] ? profiles[0].id : '') : c.active;
  save({ profiles, active, recent: c.recent.filter((r) => r !== id), enabled: c.enabled && !!active });
  if (c.active === id) {
    if (cfg().enabled) restart(); else { stop(); hooks.applyProxy().catch(() => {}); }
  }
}

function selectProfile(id) {
  if (!usable(id)) return;
  const same = cfg().active === id;
  save({ active: id });
  if (cfg().enabled && !(same && state.phase === 'verbunden')) restart();
}

// Ein Klick auf ein Land: auswählen und gleich verbinden.
async function connect(id) {
  if (!usable(id)) throw new Error('Diese Verbindung gibt es nicht mehr.');
  if (torCountry(id) && !cfg().torOk) throw new Error('hinweis');
  const c = cfg();
  if (c.enabled && c.active === id && state.phase === 'verbunden') return status();
  save({ active: id, enabled: true });
  restarts = 0;
  await start();
  // In diesem Land gibt es ohne Konto gerade keinen Server: zurück zu dem, was vorher war.
  if (cfg().active === id && state.phase === 'fehler' && state.reason === 'KEIN_AUSGANG') {
    const message = state.error;
    if (torland.exits().length) save({ torLaender: torland.exits() });
    if (c.enabled && c.active !== id && usable(c.active)) {
      save({ active: c.active });
      await start();
    } else {
      save({ active: c.active === id ? '' : c.active, enabled: false });
      stop();
      await hooks.applyProxy();
    }
    throw new Error(message);
  }
  return status();
}

function acceptTor() { save({ torOk: true }); }

function remember(id) {
  save({ recent: [id, ...cfg().recent.filter((r) => r !== id)].slice(0, 5) });
}

// ── Hilfsprogramm finden & starten ────────────────────────────
function platformKey() {
  return { win32: 'win', darwin: 'mac', linux: 'linux' }[process.platform] || process.platform;
}

function binary() {
  const exe = process.platform === 'win32' ? 'wireproxy.exe' : 'wireproxy';
  const candidates = [
    process.resourcesPath ? path.join(process.resourcesPath, 'wireproxy', exe) : null,
    path.join(__dirname, '..', 'vendor', 'wireproxy', `${platformKey()}-${process.arch}`, exe)
  ].filter(Boolean);
  return candidates.find((p) => fs.existsSync(p)) || null;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

function metrics() {
  return new Promise((resolve) => {
    if (!state.infoPort) return resolve(null);
    const req = http.get({ host: '127.0.0.1', port: state.infoPort, path: '/metrics', timeout: 2000 }, (res) => {
      let body = '';
      res.on('data', (d) => { body += d; });
      res.on('end', () => resolve(body));
    });
    req.on('error', () => resolve(null));
    req.on('timeout', () => { req.destroy(); resolve(null); });
  });
}

async function handshakeAge() {
  const body = await metrics();
  if (!body) return null;
  const m = /last_handshake_time_sec=(\d+)/.exec(body);
  if (!m || m[1] === '0') return Infinity;
  return Date.now() / 1000 - Number(m[1]);
}

function rules() {
  const c = cfg();
  if (!c.enabled) return null;
  // Not-Aus: solange der Tunnel nicht steht, geht gar nichts raus.
  if (state.phase === 'verbunden' || state.phase === 'verbindet-test') {
    return { proxyRules: `socks5://127.0.0.1:${state.port}`, proxyBypassRules: '<local>' };
  }
  return BLACKHOLE;
}

async function start() {
  const c = cfg();
  if (!c.enabled) return state;
  const mine = ++run;
  const cc = torCountry(c.active);
  if (cc) return startTor(cc, mine);
  torland.release();
  stop(true);
  const profile = c.profiles.find((p) => p.id === c.active) || c.profiles[0];
  if (!profile) { setState({ phase: 'fehler', error: 'Noch keine VPN-Verbindung eingerichtet.' }); await hooks.applyProxy(); return state; }
  const bin = binary();
  if (!bin) { setState({ phase: 'fehler', error: 'Der VPN-Baustein fehlt in dieser Katti-Version.' }); await hooks.applyProxy(); return state; }
  const text = hooks.decrypt(profile.enc);
  if (!text) { setState({ phase: 'fehler', error: 'Die gespeicherte VPN-Datei ist nicht lesbar. Bitte neu hinzufügen.' }); await hooks.applyProxy(); return state; }
  stopping = false;
  setState({ phase: 'verbindet', error: '', ip: '', land: '', code: '', profile: profile.name, since: 0, progress: 0, kind: 'wg', cc: profile.cc || '' });
  await hooks.applyProxy(); // Not-Aus sofort aktiv

  const port = await freePort();
  const infoPort = await freePort();
  if (mine !== run) return state; // inzwischen wurde ein anderes Land gewählt
  const dir = path.join(app.getPath('userData'), 'vpn');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `tunnel-${crypto.randomBytes(4).toString('hex')}.conf`);
  // Die Datei mit dem Schlüssel liegt nur kurz auf der Platte und wird gleich nach dem Start gelöscht.
  fs.writeFileSync(file, `${text}\n[Socks5]\nBindAddress = 127.0.0.1:${port}\n`, { mode: 0o600 });
  const child = spawn(bin, ['-c', file, '-i', `127.0.0.1:${infoPort}`], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  proc = child;
  state.port = port;
  state.infoPort = infoPort;
  const note = (d) => {
    for (const line of String(d).split('\n')) {
      const t = line.trim();
      if (!t || /Health metric request|Routine: |UAPI: |Interface up requested|Resolving address for/.test(t)) continue;
      log.push(t.replace(/[A-Za-z0-9+/]{43}=/g, '…').slice(0, 300));
      if (log.length > 60) log.shift();
    }
  };
  child.stdout.on('data', note);
  child.stderr.on('data', note);
  child.on('exit', (code) => {
    try { fs.unlinkSync(file); } catch { /* schon weg */ }
    if (proc !== child) return;
    proc = null;
    clearInterval(healthTimer);
    if (stopping || !cfg().enabled) return;
    // Unerwartet beendet: Not-Aus bleibt, Katti versucht es neu.
    const last = log.slice(-3).join(' · ');
    setState({ phase: 'fehler', error: `VPN-Baustein beendet (Code ${code}). ${last}`.trim() });
    hooks.applyProxy().catch(() => {});
    if (restarts < 3) {
      restarts += 1;
      const was = run;
      setTimeout(() => { if (cfg().enabled && !proc && was === run) start().catch(() => {}); }, 2000 * restarts);
    }
  });
  setTimeout(() => { try { fs.unlinkSync(file); } catch { /* egal */ } }, 4000);

  // Warten, bis der Proxy lauscht.
  const up = await waitFor(async () => (await metrics()) !== null, 8000);
  if (!up || proc !== child) {
    if (proc === child) setState({ phase: 'fehler', error: 'Der VPN-Baustein startet nicht. ' + log.slice(-2).join(' · ') });
    return state;
  }
  // Tunnel testen: Verkehr anstoßen und auf den WireGuard-Handschlag warten.
  setState({ phase: 'verbindet-test' });
  await hooks.applyProxy();
  const showIp = () => hooks.ipInfo().then((info) => {
    if (proc !== child || !info || !info.ip) return;
    const code = laender.clean(info.code);
    setState({ ip: info.ip, land: laender.name(code) || info.land || '', code, cc: code || state.cc });
    // Webseiten sehen dieses Land – das gilt mehr als der Dateiname.
    if (code && profile.cc !== code) save({ profiles: cfg().profiles.map((p) => (p.id === profile.id ? { ...p, cc: code } : p)) });
  }).catch(() => {});
  showIp();
  const shook = await waitFor(async () => { const age = await handshakeAge(); return age !== null && age < 300; }, 15000);
  if (proc !== child) return state;
  if (!shook) {
    setState({ phase: 'fehler', error: 'Der VPN-Server antwortet nicht. Ist die Datei noch gültig, und lässt dein Netzwerk WireGuard (UDP) zu?' });
    await hooks.applyProxy();
    return state;
  }
  restarts = 0;
  setState({ phase: 'verbunden', since: Date.now() });
  remember(profile.id);
  if (!state.ip) showIp();
  clearInterval(healthTimer);
  healthTimer = setInterval(async () => {
    if (proc !== child) return clearInterval(healthTimer);
    if ((await metrics()) === null && proc === child) {
      setState({ phase: 'fehler', error: 'Verbindung zum VPN-Baustein verloren.' });
      hooks.applyProxy().catch(() => {});
    }
  }, 10000);
  return state;
}

// ── Land ohne Konto: Weg durch das Tor-Netz ───────────────────
async function startTor(cc, mine) {
  stop(true);
  stopping = false;
  setState({ phase: 'verbindet', error: '', reason: '', ip: '', land: '', code: '', profile: laender.name(cc), since: 0, progress: 0, kind: 'tor', cc });
  await hooks.applyProxy(); // Not-Aus sofort aktiv
  const current = () => mine === run && cfg().enabled;
  const fail = async (err) => {
    if (!current()) return state;
    for (const w of torland.warnings()) log.push('Tor: ' + w);
    log.splice(0, Math.max(0, log.length - 60));
    setState({ phase: 'fehler', error: String((err && err.message) || err), reason: (err && err.code) || '' });
    await hooks.applyProxy();
    return state;
  };
  try {
    await torland.start((progress) => { if (current()) setState({ progress }); });
    if (!current()) return state;
    if (torland.exits().length) save({ torLaender: torland.exits() });
    await torland.setCountry(cc);
  } catch (err) {
    return fail(err);
  }
  if (!current()) return state;
  setState({ phase: 'verbindet-test', port: torland.port(), progress: 100 });
  await hooks.applyProxy();
  // Erst „verbunden“ melden, wenn wirklich eine Antwort durch das gewählte Land kam.
  let ip = '';
  for (let i = 0; i < 3 && !ip && current(); i++) {
    try { ip = await hooks.torIp(); } catch { await new Promise((r) => setTimeout(r, 800)); }
  }
  if (!current()) return state;
  if (!ip) return fail(new Error(`${laender.name(cc)}: Hier kommt gerade nichts durch. Versuch es noch mal oder nimm ein anderes Land.`));
  let code = await torland.countryOf(ip);
  // Falsches Land erwischt? Neue Wege bauen lassen und noch mal nachsehen.
  for (let i = 0; i < 2 && code && code !== cc && current(); i++) {
    try {
      await torland.setCountry(cc);
      ip = await hooks.torIp();
      code = await torland.countryOf(ip);
    } catch (err) { return fail(err); }
  }
  if (!current()) return state;
  remember('tor:' + cc);
  setState({ phase: 'verbunden', since: Date.now(), ip, code: code || cc, land: laender.name(code || cc) });
  restarts = 0;
  return state;
}

torland.whenLost(() => {
  if (!cfg().enabled || state.kind !== 'tor') return;
  // Unerwartet beendet: Not-Aus bleibt, Katti versucht es neu.
  setState({ phase: 'fehler', error: 'Die Verbindung über Tor ist abgerissen.' });
  hooks.applyProxy().catch(() => {});
  if (restarts < 3) {
    restarts += 1;
    const was = run;
    setTimeout(() => { if (cfg().enabled && was === run) start().catch(() => {}); }, 2000 * restarts);
  }
});

async function waitFor(fn, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { if (await fn()) return true; } catch { /* weiter */ }
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

function stop(quiet) {
  stopping = true;
  clearInterval(healthTimer);
  if (proc) {
    try { proc.kill(); } catch { /* egal */ }
    proc = null;
  }
  if (!quiet) {
    run += 1;
    torland.release();
    setState({ phase: 'aus', port: null, infoPort: null, error: '', ip: '', land: '', code: '', progress: 0, kind: '', cc: '' });
  }
}

// Katti wird beendet: keine Hilfsprogramme zurücklassen (sonst sperren sie auch das nächste Update).
function shutdown() {
  run += 1;
  stop(true);
  torland.stop();
}

async function restart() {
  if (!cfg().enabled) return;
  restarts = 0;
  await start();
}

async function setEnabled(on) {
  const c = cfg();
  if (on && !usable(c.active)) {
    if (!c.profiles.length) throw new Error('Wähl zuerst ein Land aus.');
    save({ active: c.profiles[0].id });
  }
  if (on && torCountry(cfg().active) && !c.torOk) throw new Error('hinweis');
  save({ enabled: !!on });
  if (on) { restarts = 0; await start(); } else { stop(); await hooks.applyProxy(); }
  return status();
}

function status() {
  const c = cfg();
  return {
    available: !!binary(),
    enabled: c.enabled,
    phase: c.enabled ? state.phase : 'aus',
    error: state.error,
    ip: state.ip,
    land: state.land,
    code: state.code,
    profile: state.profile,
    since: state.since,
    progress: state.progress,
    kind: c.enabled ? state.kind : '',
    active: c.active,
    usable: usable(c.active),
    // Steht die Verbindung, zählt das Land, das Webseiten wirklich sehen.
    activeCc: (c.enabled && state.phase === 'verbunden' && state.code) || torCountry(c.active) || (c.enabled && state.cc) || (c.profiles.find((p) => p.id === c.active) || {}).cc || '',
    profiles: c.profiles.map((p) => ({ id: p.id, name: p.name, endpoint: p.endpoint, cc: p.cc || '', land: laender.name(p.cc) })),
    log: log.slice(-8)
  };
}

// Bis zur ersten Verbindung eine übliche Auswahl, danach die Länder, die wirklich gerade Ausgänge haben.
const TOR_START = ['DE', 'NL', 'US', 'SE', 'CH', 'AT', 'FR', 'PL', 'RO', 'FI', 'NO', 'GB', 'CA', 'LU'];

// Diese Länder stehen immer in der Liste, auch wenn es dort ohne Konto gerade keinen Server gibt.
const IMMER = ['ID'];

// Alles, was die Länder-Auswahl braucht (nur für sie, damit der normale Zustand klein bleibt).
function choices() {
  const c = cfg();
  const live = c.torLaender.filter((e) => e && laender.clean(e.cc) && e.n >= 1).map((e) => laender.clean(e.cc));
  const byName = (a, b) => a.land.localeCompare(b.land, 'de');
  const tor = torland.available()
    ? [...new Set([...(live.length ? live : TOR_START), ...IMMER])]
      .map((cc) => ({ id: 'tor:' + cc, cc, land: laender.name(cc), search: laender.searchText(cc), leer: live.length > 0 && !live.includes(cc) })).sort(byName)
    : [];
  const fast = c.profiles.map((p) => ({
    id: p.id, cc: p.cc || '', land: laender.name(p.cc) || p.name, server: p.name,
    search: (laender.searchText(p.cc) + ' ' + p.name).toLowerCase()
  })).sort(byName);
  const all = [...fast, ...tor];
  return { fast, tor, recent: c.recent.map((id) => all.find((e) => e.id === id)).filter(Boolean), torOk: c.torOk };
}

function init(h) {
  hooks = { ...hooks, ...h };
  // Beim Start sofort den Not-Aus setzen, damit keine einzige Anfrage am VPN vorbei geht.
  if (cfg().enabled) {
    state.phase = 'verbindet';
    return start().catch((err) => setState({ phase: 'fehler', error: String(err && err.message) }));
  }
  return Promise.resolve(state);
}

// Nur für den Selbsttest: Absturz des Bausteins nachstellen (Not-Aus prüfen).
function simulateCrash() {
  const pid = state.kind === 'tor' ? torland.pid() : proc && proc.pid;
  if (pid) { try { process.kill(pid, 'SIGKILL'); } catch { /* egal */ } }
}

module.exports = { simulateCrash, shutdown, connect, acceptTor, choices, helperPid: () => (state.kind === 'tor' ? torland.pid() : proc && proc.pid), init, start, stop, restart, setEnabled, addProfile, removeProfile, selectProfile, status, rules, parse, binary, handshakeAge };
