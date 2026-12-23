'use strict';
// Länder ohne VPN-Konto: ein eigener Tor-Dienst, bei dem man das Ausgangs-Land wählt.
// Er läuft getrennt von den Tor-Tabs und stellt Katti einen SOCKS5-Zugang auf 127.0.0.1 bereit.
// Das Land wechselt über den Steuer-Anschluss von Tor, ohne Neustart – darum geht es schnell.
const { app } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const net = require('net');
const path = require('path');
const laender = require('./laender');

const KEEP_WARM = 10 * 60 * 1000; // nach dem Ausschalten noch kurz bereithalten, dann geht Wiedereinschalten sofort

let proc = null;
let ready = null;      // läuft gerade der Start? (Promise)
let port = null;
let ctl = null;
let idleTimer = null;
let exits = [];        // [{ cc, n }] – Länder, die gerade wirklich Ausgänge haben
let onExit = () => {};
let onProgress = () => {};
let lastLines = [];
let gen = 0;           // jeder Stopp macht einen noch laufenden Start ungültig
let exitsAt = 0;

const found = () => require('./network').torBinary();
const available = () => !!found();

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => { const p = srv.address().port; srv.close(() => resolve(p)); });
  });
}

// ── Steuer-Anschluss von Tor ─────────────────────────────────
class Control {
  constructor(socket) {
    this.socket = socket;
    this.queue = [];
    this.buffer = '';
    this.lines = [];
    this.data = false;
    socket.setEncoding('latin1');
    socket.on('data', (d) => this.read(d));
    const fail = () => { for (const q of this.queue.splice(0)) q.reject(new Error('Tor antwortet nicht mehr.')); };
    socket.on('close', fail);
    socket.on('error', fail);
  }

  static open(ctlPort) {
    return new Promise((resolve, reject) => {
      const s = net.connect(ctlPort, '127.0.0.1');
      s.once('connect', () => resolve(new Control(s)));
      s.once('error', reject);
    });
  }

  read(d) {
    this.buffer += d;
    let i;
    while ((i = this.buffer.indexOf('\r\n')) >= 0) {
      const line = this.buffer.slice(0, i);
      this.buffer = this.buffer.slice(i + 2);
      if (this.data) {
        if (line === '.') this.data = false; else this.lines.push(line);
        continue;
      }
      const m = /^(\d{3})([ +-])(.*)$/.exec(line);
      if (!m) continue;
      this.lines.push(m[3]);
      if (m[2] === '+') this.data = true;
      if (m[2] !== ' ') continue;
      const q = this.queue.shift();
      const lines = this.lines;
      this.lines = [];
      if (!q) continue;
      if (m[1][0] === '2') q.resolve(lines); else q.reject(new Error(m[3]));
    }
  }

  send(cmd) {
    return new Promise((resolve, reject) => {
      if (this.socket.destroyed) return reject(new Error('Tor antwortet nicht mehr.'));
      this.queue.push({ resolve, reject });
      this.socket.write(cmd + '\r\n', 'latin1');
    });
  }

  close() { try { this.socket.destroy(); } catch { /* egal */ } }
}

// ── Start ────────────────────────────────────────────────────
function launch() {
  const bin = found();
  if (!bin) return Promise.reject(new Error('Der Tor-Baustein fehlt in dieser Katti-Version.'));
  const g = gen;
  const alive = () => { if (g !== gen) throw new Error('Abgebrochen.'); };
  return (async () => {
    const socks = await freePort();
    const control = await freePort();
    alive();
    const dir = path.join(app.getPath('userData'), 'tor-laender');
    fs.mkdirSync(dir, { recursive: true });
    // Beim allerersten Mal die Netzliste der Tor-Tabs mitbenutzen – spart einige Sekunden.
    const other = path.join(app.getPath('userData'), 'tor-daten');
    for (const f of ['cached-microdesc-consensus', 'cached-certs', 'cached-microdescs', 'cached-microdescs.new']) {
      try { if (!fs.existsSync(path.join(dir, f)) && fs.existsSync(path.join(other, f))) fs.copyFileSync(path.join(other, f), path.join(dir, f)); } catch { /* egal */ }
    }
    const cookie = path.join(dir, 'zugang.cookie');
    try { fs.unlinkSync(cookie); } catch { /* gibt es noch nicht */ }
    const args = ['--SocksPort', `127.0.0.1:${socks}`, '--ControlPort', `127.0.0.1:${control}`,
      '--CookieAuthentication', '1', '--CookieAuthFile', cookie,
      '--DataDirectory', dir, '--ClientOnly', '1', '--AvoidDiskWrites', '1', '--Log', 'notice stdout',
      '--MaxCircuitDirtiness', '21600', // Adresse möglichst stabil halten, sonst fliegt man aus Anmeldungen
      '--ConfluxEnabled', '0', // Doppelwege behalten sonst nach einem Wechsel den alten Ausgang
      '--__OwningControllerProcess', String(process.pid)]; // Tor beendet sich, wenn Katti weg ist
    const geo = path.join(bin.base, 'data', 'geoip');
    const geo6 = path.join(bin.base, 'data', 'geoip6');
    if (fs.existsSync(geo)) args.push('--GeoIPFile', geo);
    if (fs.existsSync(geo6)) args.push('--GeoIPv6File', geo6);
    if (process.env.KATTI_TEST_TORRC) args.unshift('-f', process.env.KATTI_TEST_TORRC); // nur Selbsttest
    const cwd = path.dirname(bin.bin);
    const env = { ...process.env };
    if (process.platform === 'linux') env.LD_LIBRARY_PATH = cwd + (env.LD_LIBRARY_PATH ? ':' + env.LD_LIBRARY_PATH : '');
    if (process.platform === 'darwin') env.DYLD_LIBRARY_PATH = cwd;
    try { fs.chmodSync(bin.bin, 0o755); } catch { /* nur lesbar */ }

    const child = spawn(bin.bin, args, { cwd, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    proc = child;
    lastLines = [];
    await new Promise((resolve, reject) => {
      let tail = '';
      const timer = setTimeout(() => reject(new Error('Das Tor-Netz ist gerade nicht erreichbar. Vielleicht sperrt dein Netzwerk Tor.')), 90000);
      const read = (d) => {
        tail += d.toString();
        const lines = tail.split('\n');
        tail = lines.pop();
        for (const line of lines) {
          if (/\[(warn|err)\]/.test(line)) lastLines = [...lastLines, line.replace(/^.*?\[(warn|err)\]\s*/, '').trim().slice(0, 200)].slice(-6);
          const m = /Bootstrapped (\d+)%/.exec(line);
          if (!m) continue;
          onProgress(Number(m[1]));
          if (m[1] === '100') { clearTimeout(timer); resolve(); }
        }
      };
      child.stdout.on('data', read);
      child.stderr.on('data', read);
      child.on('error', (err) => { clearTimeout(timer); reject(err); });
      child.on('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`Tor wurde beendet (Code ${code}).`));
        if (proc !== child) return;
        const wasUp = !!port;
        reset();
        if (wasUp) onExit(code);
      });
    });
    alive();
    const c = await Control.open(control);
    await c.send('AUTHENTICATE ' + fs.readFileSync(cookie).toString('hex'));
    if (g !== gen) { c.close(); alive(); }
    ctl = c;
    port = socks;
    await readExits().catch(() => {});
  })();
}

function reset() {
  gen += 1;
  proc = null; ready = null; port = null;
  if (ctl) ctl.close();
  ctl = null;
}

function start(progress) {
  clearTimeout(idleTimer);
  onProgress = progress || (() => {});
  if (!ready) {
    const g = gen;
    ready = launch().catch((err) => { if (g === gen) stop(); throw err; });
  }
  return ready;
}

// ── Welche Länder haben gerade Ausgänge? ─────────────────────
async function readExits() {
  const ips = [];
  let ip = '';
  for (const line of await ctl.send('GETINFO ns/all')) {
    if (line.startsWith('r ')) ip = line.split(' ').slice(-3)[0];
    else if (line.startsWith('s ') && / Exit\b/.test(line) && / Running\b/.test(line) && !/ BadExit\b/.test(line)) ips.push(ip);
  }
  const count = new Map();
  for (let i = 0; i < ips.length; i += 200) {
    const part = ips.slice(i, i + 200);
    for (const line of await ctl.send('GETINFO ' + part.map((a) => 'ip-to-country/' + a).join(' '))) {
      const m = /^ip-to-country\/[^=]+=([a-z]{2})$/i.exec(line);
      const cc = m && laender.clean(m[1]);
      if (cc) count.set(cc, (count.get(cc) || 0) + 1);
    }
  }
  exits = [...count].map(([cc, n]) => ({ cc, n })).sort((a, b) => b.n - a.n);
  exitsAt = Date.now();
  return exits;
}

// Ausgangs-Land festlegen. Tor nimmt für neue Seiten auch schon offene Wege, egal wo sie enden –
// deshalb schließt Katti alle bisherigen Wege, danach baut Tor nur noch Wege ins gewählte Land.
async function setCountry(cc) {
  if (!ctl) throw new Error('Tor läuft nicht.');
  if (Date.now() - exitsAt > 60 * 60 * 1000) await readExits().catch(() => {});
  if (exits.length && !exits.some((e) => e.cc === cc)) {
    throw Object.assign(new Error(`${laender.name(cc)}: Ohne Konto geht das gerade nicht, dort steht im Tor-Netz kein Server. Mit einer VPN-Datei für das Land klappt es.`), { code: 'KEIN_AUSGANG' });
  }
  await ctl.send(`SETCONF ExitNodes={${cc.toLowerCase()}} StrictNodes=1`);
  for (const line of await ctl.send('GETINFO circuit-status')) {
    const m = /^(?:circuit-status=)?(\d+) (?:LAUNCHED|BUILT|EXTENDED|GUARD_WAIT)\b/.exec(line);
    if (m) await ctl.send('CLOSECIRCUIT ' + m[1]).catch(() => { /* schon zu */ });
  }
}

// In welchem Land liegt die Adresse? Fragt nur Tors eigene Liste auf dem Rechner.
async function countryOf(ip) {
  if (!ctl || !/^[\d.]+$|^[\da-f:]+$/i.test(ip || '')) return '';
  try {
    const m = /=([a-z]{2})$/i.exec((await ctl.send('GETINFO ip-to-country/' + ip))[0]);
    return m ? laender.clean(m[1]) : '';
  } catch { return ''; }
}

function stop() {
  clearTimeout(idleTimer);
  const p = proc;
  reset();
  if (p) { try { p.kill(); } catch { /* schon weg */ } }
}

// Nicht mehr gebraucht: erst nach einer Weile wirklich beenden.
function release() {
  clearTimeout(idleTimer);
  if (!proc) return;
  if (!port) return stop();
  idleTimer = setTimeout(stop, KEEP_WARM);
  if (idleTimer.unref) idleTimer.unref();
}

module.exports = {
  available, start, stop, release, setCountry, countryOf,
  port: () => port, running: () => !!port, pid: () => (proc ? proc.pid : null), exits: () => exits, warnings: () => lastLines,
  whenLost: (fn) => { onExit = fn; }
};
