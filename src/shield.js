'use strict';
// Schutz beim Surfen:
//  • Warnung vor Schad- und Betrugsseiten (Listen „URLhaus“ und „Phishing Filter“ des
//    malware-filter-Projekts – dieselben, die uBlock Origin nutzt).
//  • Nur-HTTPS: unverschlüsselte Adressen werden automatisch auf https umgestellt.
const { app, net } = require('electron');
const fs = require('fs');
const path = require('path');

const LISTS = [
  ['malware', [
    'https://malware-filter.gitlab.io/malware-filter/urlhaus-filter-online.txt',
    'https://curbengh.github.io/malware-filter/urlhaus-filter-online.txt',
    'https://malware-filter.pages.dev/urlhaus-filter-online.txt'
  ]],
  ['betrug', [
    'https://malware-filter.gitlab.io/malware-filter/phishing-filter.txt',
    'https://curbengh.github.io/malware-filter/phishing-filter.txt',
    'https://malware-filter.pages.dev/phishing-filter.txt'
  ]]
];
const MAX_AGE = 24 * 60 * 60 * 1000; // diese Listen ändern sich täglich

let danger = new Map(); // Host → 'malware' | 'betrug'
let state = { ready: false, count: 0, updated: 0, error: '' };
const file = () => path.join(app.getPath('userData'), 'gefahren-liste.json');

function parse(text, kind, into) {
  for (const raw of String(text).split('\n')) {
    const line = raw.trim();
    if (!line || line[0] === '!' || line[0] === '#' || line[0] === '[') continue;
    let m = /^\|\|([a-z0-9.-]+)\^(?:\$[\w,=~|.-]*)?$/i.exec(line); // nur ganze Hosts, keine Pfad-Regeln
    if (!m) m = /^(?:0\.0\.0\.0\s+)?([a-z0-9-]+(?:\.[a-z0-9-]+)+)$/i.exec(line);
    if (!m) continue;
    const host = m[1].toLowerCase();
    if (!into.has(host)) into.set(host, kind);
  }
}

function lookup(hostname) {
  if (!state.ready || !hostname) return null;
  const parts = String(hostname).toLowerCase().split('.');
  for (let i = 0; i < parts.length - 1; i++) {
    const kind = danger.get(parts.slice(i).join('.'));
    if (kind) return kind;
  }
  return danger.get(String(hostname).toLowerCase()) || null; // IP-Adressen
}

async function fetchText(urls) {
  let lastErr = null;
  for (const url of urls) {
    try {
      const res = await net.fetch(url, { cache: 'no-store' });
      if (res.ok) return await res.text();
      lastErr = new Error('HTTP ' + res.status);
    } catch (err) { lastErr = err; }
  }
  throw lastErr || new Error('nicht erreichbar');
}

async function refresh() {
  const next = new Map();
  let ok = 0;
  for (const [kind, urls] of LISTS) {
    try { parse(await fetchText(urls), kind, next); ok += 1; } catch (err) { state.error = String((err && err.message) || err); }
  }
  if (!ok || next.size < 50) throw new Error(state.error || 'Listen leer');
  danger = next;
  state = { ready: true, count: next.size, updated: Date.now(), error: '' };
  try { fs.writeFileSync(file(), JSON.stringify({ updated: state.updated, hosts: [...next] })); } catch { /* egal */ }
  return state;
}

async function init() {
  try {
    const cached = JSON.parse(fs.readFileSync(file(), 'utf8'));
    if (cached && Array.isArray(cached.hosts)) {
      danger = new Map(cached.hosts);
      state = { ready: true, count: danger.size, updated: cached.updated || 0, error: '' };
    }
  } catch { /* noch keine Liste */ }
  if (!state.ready || Date.now() - state.updated > MAX_AGE) {
    try { await refresh(); } catch (err) { console.error('[Katti] Gefahren-Liste:', err && err.message); }
  }
  setInterval(() => { refresh().catch(() => {}); }, MAX_AGE).unref?.();
  return state;
}

// Adressen im eigenen Netz (Router, NAS, Entwicklung) bleiben bei http.
function isLocal(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!h || !h.includes('.') || h === 'localhost' || h.endsWith('.localhost')) return true;
  if (/\.(local|lan|home|internal|intranet|fritz\.box|box|test|example|invalid)$/.test(h)) return true;
  if (/^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(h) || /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(h)) return true;
  if (h === '::1' || /^f[cd]/.test(h) || /^fe80:/.test(h)) return true;
  return false;
}

function status() { return { ...state }; }

// Für den Selbsttest: eine Domain von der Liste (keine IP-Adresse).
function sample(kind) {
  for (const [host, k] of danger) if ((!kind || k === kind) && /[a-z]/i.test(host) && host.split('.').length >= 2) return host;
  return null;
}

module.exports = { init, refresh, lookup, isLocal, status, parse, sample };
