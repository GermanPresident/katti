'use strict';
// Katti-VPN: ein echter WireGuard-Tunnel nur für Katti.
// Dafür läuft „wireproxy“ (WireGuard komplett ohne Admin-Rechte) als kleines Hilfsprogramm
// und stellt den Tunnel als SOCKS5-Proxy auf 127.0.0.1 bereit. Katti schickt dann
// alles durch diesen Proxy. Fällt der Tunnel aus, geht nichts mehr raus (Not-Aus) –
// es gibt keinen stillen Rückfall auf die normale Verbindung.
// Die WireGuard-Datei kommt vom VPN-Anbieter, z. B. kostenlos von Proton VPN.
const { app, session } = require('electron');
const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const net = require('net');
const http = require('http');
const config = require('./config');

const KEY = /^[A-Za-z0-9+/]{42,43}=$/;
const BLACKHOLE = { proxyRules: 'socks5://127.0.0.1:9', proxyBypassRules: '<-loopback>' };

let hooks = { encrypt: (s) => s, decrypt: (s) => s, onChange: () => {}, applyProxy: async () => {}, ipInfo: async () => ({}) };
let proc = null;
let state = { phase: 'aus', port: null, infoPort: null, error: '', ip: '', land: '', code: '', since: 0, profile: '' };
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
  return { enabled: !!v.enabled, active: v.active || '', profiles: Array.isArray(v.profiles) ? v.profiles : [] };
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
  if (list.length >= 20) throw new Error('Es sind schon 20 VPN-Verbindungen gespeichert. Lösch zuerst eine.');
  const profile = {
    id: crypto.randomBytes(6).toString('hex'),
    name: guessName(parsed.endpoint, fileName),
    endpoint: parsed.endpoint.replace(/:\d+$/, ''),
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
  save({ profiles, active, enabled: c.enabled && !!active });
  if (c.active === id) restart();
}

function selectProfile(id) {
  if (!cfg().profiles.some((p) => p.id === id)) return;
  save({ active: id });
  if (cfg().enabled) restart();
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
  const profile = c.profiles.find((p) => p.id === c.active) || c.profiles[0];
  if (!profile) { setState({ phase: 'fehler', error: 'Noch keine VPN-Verbindung eingerichtet.' }); await hooks.applyProxy(); return state; }
  const bin = binary();
  if (!bin) { setState({ phase: 'fehler', error: 'Der VPN-Baustein fehlt in dieser Katti-Version.' }); await hooks.applyProxy(); return state; }
  const text = hooks.decrypt(profile.enc);
  if (!text) { setState({ phase: 'fehler', error: 'Die gespeicherte VPN-Datei ist nicht lesbar. Bitte neu hinzufügen.' }); await hooks.applyProxy(); return state; }
  stop(true);
  stopping = false;
  setState({ phase: 'verbindet', error: '', ip: '', land: '', code: '', profile: profile.name, since: 0 });
  await hooks.applyProxy(); // Not-Aus sofort aktiv

  const port = await freePort();
  const infoPort = await freePort();
  const dir = path.join(app.getPath('userData'), 'vpn');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `tunnel-${crypto.randomBytes(4).toString('hex')}.conf`);
  // Die Datei mit dem Schlüssel liegt nur kurz auf der Platte und wird gleich nach dem Start gelöscht.
  fs.writeFileSync(file, `${text}\n[Socks5]\nBindAddress = 127.0.0.1:${port}\n`, { mode: 0o600 });
  const child = spawn(bin, ['-c', file, '-i', `127.0.0.1:${infoPort}`], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  proc = child;
  state.port = port;
  state.infoPort = infoPort;
  const remember = (d) => {
    for (const line of String(d).split('\n')) {
      const t = line.trim();
      if (!t || /Health metric request|Routine: |UAPI: |Interface up requested|Resolving address for/.test(t)) continue;
      log.push(t.replace(/[A-Za-z0-9+/]{43}=/g, '…').slice(0, 300));
      if (log.length > 60) log.shift();
    }
  };
  child.stdout.on('data', remember);
  child.stderr.on('data', remember);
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
      setTimeout(() => { if (cfg().enabled && !proc) start().catch(() => {}); }, 2000 * restarts);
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
  hooks.ipInfo().then((info) => {
    if (proc === child && info && info.ip) setState({ ip: info.ip, land: info.land || '', code: info.code || '' });
  }).catch(() => {});
  const shook = await waitFor(async () => { const age = await handshakeAge(); return age !== null && age < 300; }, 15000);
  if (proc !== child) return state;
  if (!shook) {
    setState({ phase: 'fehler', error: 'Der VPN-Server antwortet nicht. Ist die Datei noch gültig, und lässt dein Netzwerk WireGuard (UDP) zu?' });
    await hooks.applyProxy();
    return state;
  }
  restarts = 0;
  setState({ phase: 'verbunden', since: Date.now() });
  await hooks.applyProxy();
  if (!state.ip) {
    hooks.ipInfo().then((info) => { if (proc === child && info && info.ip) setState({ ip: info.ip, land: info.land || '', code: info.code || '' }); }).catch(() => {});
  }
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
  if (!quiet) setState({ phase: 'aus', port: null, infoPort: null, error: '', ip: '', land: '' });
}

async function restart() {
  if (!cfg().enabled) return;
  restarts = 0;
  await start();
}

async function setEnabled(on) {
  const c = cfg();
  if (on && !c.profiles.length) throw new Error('Füge zuerst eine WireGuard-Datei hinzu.');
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
    active: c.active,
    profiles: c.profiles.map((p) => ({ id: p.id, name: p.name, endpoint: p.endpoint })),
    log: log.slice(-8)
  };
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
  if (proc) { try { proc.kill('SIGKILL'); } catch { /* egal */ } }
}

module.exports = { simulateCrash, init, start, stop, restart, setEnabled, addProfile, removeProfile, selectProfile, status, rules, parse, binary, handshakeAge };
