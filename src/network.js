'use strict';
// Verbindung: VPN/Proxy, sicheres DNS (DNS über HTTPS), private Tabs und Tor-Tabs.
const fs = require('fs');
const path = require('path');
const net = require('net');
const { spawn } = require('child_process');
const { app, session, safeStorage } = require('electron');
const config = require('./config');

const DNS_PROVIDERS = {
  aus: { name: 'Aus (DNS vom Router)', servers: [] },
  cloudflare: { name: 'Cloudflare (1.1.1.1)', servers: ['https://cloudflare-dns.com/dns-query'] },
  quad9: { name: 'Quad9 (blockt Schadsoftware)', servers: ['https://dns.quad9.net/dns-query'] },
  mullvad: { name: 'Mullvad (blockt Werbung & Tracker)', servers: ['https://adblock.dns.mullvad.net/dns-query'] },
  google: { name: 'Google (8.8.8.8)', servers: ['https://dns.google/dns-query'] }
};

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
function proxyConfig() {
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
  const key = config.get().dns || 'aus';
  const provider = DNS_PROVIDERS[key] || DNS_PROVIDERS.aus;
  try {
    if (provider.servers.length) {
      app.configureHostResolver({ secureDnsMode: 'secure', secureDnsServers: provider.servers });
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
    return { ip: d.ip, land: d.country_name || '', stadt: d.city || '', anbieter: d.org || '' };
  } catch {
    const d = await get('https://api.ipify.org?format=json');
    return { ip: d.ip, land: '', stadt: '', anbieter: '' };
  }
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
    dnsProviders: Object.entries(DNS_PROVIDERS).map(([id, v]) => ({ id, name: v.name })),
    tor: { ...tor, available: torAvailable() }
  };
}

module.exports = {
  init, status, applyProxy, applyDns, proxyActive, privateSession, torSession,
  startTor, stopTor, torAvailable, ipInfo, encrypt, torState: () => ({ ...tor })
};
