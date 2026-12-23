'use strict';
// Verbindung: VPN/Proxy, sicheres DNS (DNS über HTTPS), private Tabs und Tor-Tabs.
const fs = require('fs');
const path = require('path');
const net = require('net');
const { spawn } = require('child_process');
const { app, session, safeStorage } = require('electron');
const config = require('./config');

// DNS über HTTPS (DoH): Adressen werden verschlüsselt per HTTPS abgefragt statt im Klartext beim Router.
const DNS_PROVIDERS = {
  aus: { name: 'Aus (DNS vom Router)', servers: [] },
  cloudflare: { name: 'Cloudflare – schnell', servers: ['https://cloudflare-dns.com/dns-query'] },
  quad9: { name: 'Quad9 – blockt Schadseiten (Schweiz)', servers: ['https://dns.quad9.net/dns-query'] },
  mullvad: { name: 'Mullvad – blockt Werbung & Tracker (Schweden)', servers: ['https://adblock.dns.mullvad.net/dns-query'] },
  adguard: { name: 'AdGuard – blockt Werbung & Tracker', servers: ['https://dns.adguard-dns.com/dns-query'] },
  dnsforge: { name: 'dnsforge – blockt Werbung (Deutschland)', servers: ['https://dnsforge.de/dns-query'] },
  google: { name: 'Google', servers: ['https://dns.google/dns-query'] },
  eigener: { name: 'Eigener DoH-Server …', servers: [] }
};

// Prüft eine DoH-Adresse: https, keine Zugangsdaten, optional mit {?dns}-Vorlage (RFC 8484).
function cleanDohUrl(value) {
  const text = String(value || '').trim();
  if (!text || text.length > 300) return null;
  const base = text.replace(/\{\?dns\}$/, '');
  let url;
  try { url = new URL(base); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.hash || /[{}\s]/.test(base)) return null;
  return text;
}

function dnsServers() {
  const c = config.get();
  if (c.dns === 'eigener') {
    const custom = cleanDohUrl(c.dnsCustom);
    return custom ? [custom] : [];
  }
  return (DNS_PROVIDERS[c.dns] || DNS_PROVIDERS.aus).servers;
}

// Fragt „example.com“ direkt beim DoH-Server an (DNS-Nachricht per GET, RFC 8484).
async function testDoh(server) {
  const target = cleanDohUrl(server || dnsServers()[0]);
  if (!target) return { ok: false, error: 'Keine gültige https-Adresse' };
  const id = Math.floor(Math.random() * 65535);
  const labels = 'example.com'.split('.').map((l) => Buffer.concat([Buffer.from([l.length]), Buffer.from(l)]));
  const query = Buffer.concat([
    Buffer.from([id >> 8, id & 255, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0]),
    ...labels, Buffer.from([0, 0, 1, 0, 1])
  ]);
  const b64 = query.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const base = target.replace(/\{\?dns\}$/, '');
  const url = base + (base.includes('?') ? '&' : '?') + 'dns=' + b64;
  const started = Date.now();
  try {
    const res = await session.defaultSession.fetch(url, {
      headers: { accept: 'application/dns-message' },
      cache: 'no-store',
      signal: AbortSignal.timeout(8000)
    });
    const body = Buffer.from(await res.arrayBuffer());
    const ms = Date.now() - started;
    if (!res.ok) return { ok: false, error: `Server antwortet mit Fehler ${res.status}` };
    if (!/dns-message/i.test(res.headers.get('content-type') || '') || body.length < 12) return { ok: false, error: 'Das ist kein DoH-Server (falsche Antwort)' };
    const rcode = body[3] & 15;
    const answers = body.readUInt16BE(6);
    if (rcode !== 0 || !answers) return { ok: false, error: `DNS-Fehler (Code ${rcode})` };
    return { ok: true, ms, server: target };
  } catch (err) {
    return { ok: false, error: err && err.name === 'TimeoutError' ? 'Keine Antwort (Zeitüberschreitung)' : 'Nicht erreichbar' };
  }
}

const BLACKHOLE = { proxyRules: 'socks5://127.0.0.1:9', proxyBypassRules: '<-loopback>' };

const tor = { state: 'aus', progress: 0, port: null, error: null };
let torProc = null;
let privSes = null;
let torSes = null;
let setupSession = () => {};
let onChange = () => {};

// ── Passwort sicher ablegen ──────────────────────────────────
function encrypt(text) {
  if (!text) return '';
  try {
    if (safeStorage.isEncryptionAvailable()) return 'enc:' + safeStorage.encryptString(String(text)).toString('base64');
  } catch { /* fällt zurück */ }
  return 'b64:' + Buffer.from(String(text), 'utf8').toString('base64');
}

function decrypt(stored) {
  if (!stored) return '';
  try {
    if (stored.startsWith('enc:')) return safeStorage.decryptString(Buffer.from(stored.slice(4), 'base64'));
    if (stored.startsWith('b64:')) return Buffer.from(stored.slice(4), 'base64').toString('utf8');
  } catch { /* unlesbar */ }
  return '';
}

// ── VPN / Proxy ──────────────────────────────────────────────
// Das Katti-VPN (vpn.js) hat Vorrang vor einem von Hand eingetragenen Proxy.
let proxyOverride = () => null;
function setProxyOverride(fn) { proxyOverride = typeof fn === 'function' ? fn : () => null; }

function proxyConfig() {
  const forced = proxyOverride();
  if (forced) return forced;
  const p = config.get().proxy || {};
  if (p.mode !== 'proxy' || !p.host || !p.port) return null;
  const scheme = { socks5: 'socks5', http: 'http', https: 'https' }[p.type] || 'http';
  return { proxyRules: `${scheme}://${p.host}:${p.port}`, proxyBypassRules: '<local>' };
}

function proxyActive() {
  return !!proxyConfig();
}

async function applyProxy() {
  const rules = proxyConfig();
  const target = rules || { mode: 'system' };
  await session.defaultSession.setProxy(target);
  if (privSes) await privSes.setProxy(target);
  for (const ses of [session.defaultSession, privSes].filter(Boolean)) {
    try { await ses.closeAllConnections(); } catch { /* alte Electron-Versionen */ }
  }
}

let loginTries = 0;
function handleLogin(event, _wc, _details, authInfo, callback) {
  if (!authInfo || !authInfo.isProxy) return;
  const p = config.get().proxy || {};
  if (!p.user || loginTries > 2) return;
  event.preventDefault();
  loginTries += 1;
  setTimeout(() => { loginTries = 0; }, 30000);
  callback(p.user, decrypt(p.pass));
}

// ── Sicheres DNS ─────────────────────────────────────────────
function applyDns() {
  const servers = dnsServers();
  // Streng: nur verschlüsselt. Sonst darf Chromium auf das Router-DNS ausweichen, wenn der Server hängt.
  const strict = config.get().dnsStrict !== false;
  try {
    if (servers.length) {
      app.configureHostResolver({ secureDnsMode: strict ? 'secure' : 'automatic', secureDnsServers: servers });
    } else {
      app.configureHostResolver({ secureDnsMode: 'automatic', secureDnsServers: [] });
    }
  } catch (err) {
    console.error('[Katti] DNS-Einstellung fehlgeschlagen:', err);
  }
}

// ── Private Tabs ─────────────────────────────────────────────
function privateSession() {
  if (!privSes) {
    privSes = session.fromPartition('katti-privat');
    setupSession(privSes, 'privat');
    const rules = proxyConfig();
    privSes.setProxy(rules || { mode: 'system' }).catch(() => {});
  }
  return privSes;
}

// ── Tor ──────────────────────────────────────────────────────
function platformKey() {
  return { win32: 'win', darwin: 'mac', linux: 'linux' }[process.platform] || process.platform;
}

function torBinary() {
  const exe = process.platform === 'win32' ? 'tor.exe' : 'tor';
  const bases = [
    process.resourcesPath ? path.join(process.resourcesPath, 'tor') : null,
    path.join(__dirname, '..', 'vendor', 'tor', `${platformKey()}-${process.arch}`)
  ].filter(Boolean);
  for (const base of bases) {
    const bin = path.join(base, 'tor', exe);
    if (fs.existsSync(bin)) return { bin, base };
  }
  return null;
}

function torAvailable() {
  return !!torBinary();
}

function torSession() {
  if (!torSes) {
    torSes = session.fromPartition('katti-tor');
    setupSession(torSes, 'tor');
    // Bis Tor verbunden ist, geht aus Tor-Tabs nichts ins Internet.
    torSes.setProxy(tor.state === 'bereit' && tor.port
      ? { proxyRules: `socks5://127.0.0.1:${tor.port}`, proxyBypassRules: '<-loopback>' }
      : BLACKHOLE).catch(() => {});
  }
  return torSes;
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

function setTor(patch) {
  Object.assign(tor, patch);
  try { onChange(); } catch { /* egal */ }
}

async function startTor() {
  if (tor.state === 'bereit' || tor.state === 'startet') return tor;
  const found = torBinary();
  if (!found) { setTor({ state: 'fehlt', error: 'Tor ist in dieser Katti-Version nicht enthalten.' }); return tor; }
  setTor({ state: 'startet', progress: 0, error: null });
  try {
    const port = await freePort();
    const dataDir = path.join(app.getPath('userData'), 'tor-daten');
    fs.mkdirSync(dataDir, { recursive: true });
    const args = ['--SocksPort', `127.0.0.1:${port}`, '--DataDirectory', dataDir, '--ClientOnly', '1',
      '--AvoidDiskWrites', '1', '--Log', 'notice stdout'];
    const geo = path.join(found.base, 'data', 'geoip');
    const geo6 = path.join(found.base, 'data', 'geoip6');
    if (fs.existsSync(geo)) args.push('--GeoIPFile', geo);
    if (fs.existsSync(geo6)) args.push('--GeoIPv6File', geo6);
    const env = { ...process.env };
    const dir = path.dirname(found.bin);
    if (process.platform === 'linux') env.LD_LIBRARY_PATH = dir + (env.LD_LIBRARY_PATH ? ':' + env.LD_LIBRARY_PATH : '');
    if (process.platform === 'darwin') env.DYLD_LIBRARY_PATH = dir;
    try { fs.chmodSync(found.bin, 0o755); } catch { /* nur lesbar */ }
    torProc = spawn(found.bin, args, { cwd: dir, env, windowsHide: true });
    tor.port = port;
    let buffer = '';
    torProc.stdout.on('data', (chunk) => {
      buffer = (buffer + chunk.toString()).slice(-4000);
      const all = [...buffer.matchAll(/Bootstrapped (\d+)%/g)];
      if (!all.length) return;
      const pct = Number(all[all.length - 1][1]);
      if (pct === 100 && tor.state !== 'bereit') {
        torSession().setProxy({ proxyRules: `socks5://127.0.0.1:${port}`, proxyBypassRules: '<-loopback>' })
          .then(() => setTor({ state: 'bereit', progress: 100 }))
          .catch((err) => setTor({ state: 'fehler', error: String(err.message || err) }));
      } else if (pct !== tor.progress) {
        setTor({ progress: pct });
      }
    });
    torProc.stderr.on('data', (chunk) => { tor.lastError = chunk.toString().slice(-500); });
    torProc.on('error', (err) => setTor({ state: 'fehler', error: String(err.message || err) }));
    torProc.on('exit', (code) => {
      torProc = null;
      if (torSes) torSes.setProxy(BLACKHOLE).catch(() => {});
      if (tor.state !== 'aus') setTor({ state: 'fehler', error: `Tor wurde beendet (Code ${code}).` });
    });
  } catch (err) {
    setTor({ state: 'fehler', error: String(err.message || err) });
  }
  return tor;
}

function stopTor() {
  if (torProc) {
    tor.state = 'aus';
    try { torProc.kill(); } catch { /* schon weg */ }
    torProc = null;
  }
  if (torSes) torSes.setProxy(BLACKHOLE).catch(() => {});
  setTor({ state: 'aus', progress: 0 });
}

// ── IP prüfen (zeigt, ob VPN/Tor wirkt) ──────────────────────
async function ipInfo(kind) {
  const ses = kind === 'tor' ? torSession() : kind === 'privat' ? privateSession() : session.defaultSession;
  const get = async (url) => {
    const res = await ses.fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  };
  try {
    const d = await get('https://ipapi.co/json/');
    return { ip: d.ip, land: d.country_name || '', code: d.country || '', stadt: d.city || '', anbieter: d.org || '' };
  } catch {
    const d = await get('https://api.ipify.org?format=json');
    return { ip: d.ip, land: '', stadt: '', anbieter: '' };
  }
}

// Adresse beim Weg durch Tor. check.torproject.org sperrt Tor-Ausgänge nie aus.
async function torIp() {
  let last = null;
  for (const [url, key] of [['https://check.torproject.org/api/ip', 'IP'], ['https://api.ipify.org?format=json', 'ip']]) {
    try {
      const res = await session.defaultSession.fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(20000) });
      const ip = res.ok && (await res.json())[key];
      if (ip) return String(ip);
    } catch (err) { last = err; }
  }
  throw last || new Error('Keine Antwort');
}

// Länderliste zu IP-Adressen, liegt Tor bei.
function geoFile() {
  const found = torBinary();
  return found ? path.join(found.base, 'data', 'geoip') : '';
}

function init(hooks) {
  setupSession = hooks.setupSession || setupSession;
  onChange = hooks.onChange || onChange;
  app.on('login', handleLogin);
  applyDns();
  return applyProxy().catch((err) => console.error('[Katti] Proxy-Einstellung fehlgeschlagen:', err));
}

function status() {
  const p = config.get().proxy || {};
  return {
    proxy: { mode: p.mode || 'direkt', type: p.type || 'socks5', host: p.host || '', port: p.port || '', user: p.user || '', hasPass: !!p.pass },
    proxyActive: proxyActive(),
    dns: config.get().dns || 'aus',
    dnsCustom: config.get().dnsCustom || '',
    dnsStrict: config.get().dnsStrict !== false,
    dnsActive: dnsServers()[0] || '',
    dnsProviders: Object.entries(DNS_PROVIDERS).map(([id, v]) => ({ id, name: v.name, server: v.servers[0] || '' })),
    tor: { ...tor, available: torAvailable() }
  };
}

module.exports = {
  init, status, applyProxy, applyDns, testDoh, cleanDohUrl, DNS_PROVIDERS, proxyActive, privateSession, torSession,
  startTor, stopTor, torAvailable, torBinary, torIp, geoFile, ipInfo, encrypt, decrypt, setProxyOverride, torState: () => ({ ...tor })
};
