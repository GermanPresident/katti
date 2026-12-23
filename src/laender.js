'use strict';
// Länder für das Katti-VPN: Namen auf Deutsch und Erkennen, in welchem Land ein VPN-Server steht.
const fs = require('fs');
const path = require('path');

const de = new Intl.DisplayNames(['de'], { type: 'region', fallback: 'none' });
const en = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
const NOT_A_COUNTRY = new Set(['EU', 'EZ', 'UN', 'XA', 'XB', 'XK', 'ZZ', 'QO', 'AC', 'CP', 'DG', 'EA', 'IC', 'TA', 'CQ']);

const CODES = [];
for (let a = 65; a <= 90; a++) {
  for (let b = 65; b <= 90; b++) {
    const cc = String.fromCharCode(a, b);
    // Alte Kürzel wie „DD“ zeigen auf ein heutiges Land und fliegen raus.
    if (!NOT_A_COUNTRY.has(cc) && de.of(cc) && Intl.getCanonicalLocales('und-' + cc)[0] === 'und-' + cc) CODES.push(cc);
  }
}
const VALID = new Set(CODES);

function clean(code) {
  const cc = String(code || '').trim().toUpperCase();
  if (cc === 'UK') return 'GB';
  return VALID.has(cc) ? cc : '';
}

function name(code) {
  const cc = clean(code);
  if (!cc) return '';
  return { US: 'USA', GB: 'Großbritannien', HK: 'Hongkong' }[cc] || de.of(cc);
}

// Zusätzliche Suchwörter, damit man auch „Holland“, „England“ oder „Germany“ tippen kann.
const EXTRA = { NL: 'holland', GB: 'england uk vereinigtes königreich', US: 'amerika vereinigte staaten', KR: 'südkorea korea', CZ: 'tschechische republik', AE: 'dubai', ID: 'bali jakarta' };
function searchText(code) {
  const cc = clean(code);
  return cc ? [cc, name(cc), en.of(cc), EXTRA[cc] || ''].join(' ').toLowerCase() : '';
}

const NAMES = [];
for (const cc of CODES) {
  for (const n of [de.of(cc), en.of(cc)]) {
    const key = norm(n);
    if (key.length >= 4) NAMES.push([key, cc]);
  }
}
NAMES.push(['usa', 'US'], ['holland', 'NL'], ['england', 'GB'], ['czech', 'CZ']);
NAMES.sort((a, b) => b[0].length - a[0].length); // „südkorea“ vor „korea“
function norm(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').replace(/[^a-z]+/g, ' ').trim();
}

// Liest das Land aus Server-Kürzeln: „NL-FREE#12“ (Proton), „se-mma-wg-001“ (Mullvad), „de-fra.prod…“ (Surfshark), „jp429.nordvpn.com“.
function fromLabel(text) {
  const t = String(text || '');
  let m = /(?:^|[^A-Za-z])([A-Z]{2})-([A-Z]{2})#\d/.exec(t); // Umweg-Server: das zweite Land ist der Ausgang
  if (m && clean(m[2])) return clean(m[2]);
  m = /(?:^|[^A-Za-z])([A-Z]{2})(?:-[A-Z]+)*#\d/.exec(t);
  if (m && clean(m[1])) return clean(m[1]);
  m = /^\s*([a-z]{2})(?:-[a-z]{3}(?:[-.\d]|$)|\d{1,5}\b|-free)/i.exec(t);
  if (m && clean(m[1])) return clean(m[1]);
  const plain = ` ${norm(t)} `;
  for (const [word, cc] of NAMES) if (plain.includes(` ${word} `)) return cc;
  for (const part of t.split(/[^A-Za-z]+/)) if (/^[A-Z]{2}$/.test(part) && clean(part)) return clean(part);
  return '';
}

function ipToNumber(ip) {
  const p = String(ip).split('.').map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return ((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3];
}

// Schlägt eine Server-Adresse in der mitgelieferten Länderliste nach (bleibt auf dem Rechner).
function fromIp(ip, geoFile) {
  const n = ipToNumber(ip);
  if (n === null || !geoFile || !fs.existsSync(geoFile)) return '';
  try {
    for (const line of fs.readFileSync(geoFile, 'latin1').split('\n')) {
      if (!line || line[0] === '#') continue;
      const [from, to, cc] = line.split(',');
      if (n >= Number(from) && n <= Number(to)) return clean(cc);
    }
  } catch { /* egal */ }
  return '';
}

// text: ganze WireGuard-Datei (mit Kommentaren), fileName: Dateiname, host: Serveradresse ohne Port
function detect({ text = '', fileName = '', host = '', geoFile = '' }) {
  const comments = String(text).split('\n').map((l) => (/[#;]\s*(.*)$/.exec(l) || [])[1]).filter(Boolean);
  for (const c of comments) if (/#\d/.test(c) || /^[a-z]{2}-[a-z]{3}/i.test(c)) { const cc = fromLabel(c); if (cc) return cc; }
  return fromLabel(path.basename(String(fileName)).replace(/\.conf$/i, '')) ||
    (/[a-z]/i.test(host) ? fromLabel(host.split('.')[0]) : '') ||
    fromIp(host, geoFile);
}

module.exports = { name, clean, searchText, detect, fromLabel, fromIp, CODES };
