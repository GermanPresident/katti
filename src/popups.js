'use strict';
// Pop-up-Schutz: Werbe-Fenster und Werbe-Tabs (Pop-ups, Pop-unders) blockieren.
// Katti nimmt dafür die $popup-Regeln aus denselben Listen wie uBlock Origin
// (uBlock-Filter, uBlock-Badware, EasyList). Dazu kommt der „strenge Schutz“
// pro Seite: dort öffnen sich nur noch Links, die man selbst anklickt.
const { app, net } = require('electron');
const fs = require('fs');
const path = require('path');

const LISTS = [
  ['https://ublockorigin.github.io/uAssets/filters/filters.txt',
    'https://raw.githubusercontent.com/ghostery/adblocker/master/packages/adblocker/assets/ublock-origin/filters.txt'],
  ['https://ublockorigin.github.io/uAssets/filters/badware.txt',
    'https://raw.githubusercontent.com/ghostery/adblocker/master/packages/adblocker/assets/ublock-origin/badware.txt'],
  ['https://easylist.to/easylist/easylist.txt',
    'https://raw.githubusercontent.com/ghostery/adblocker/master/packages/adblocker/assets/easylist/easylist.txt']
];
const MAX_AGE = 4 * 24 * 60 * 60 * 1000;

let rules = new Map(); // Host → [{ inc: [], exc: [] }]
let allow = new Map(); // Ausnahmen (@@…$popup)
let state = { ready: false, count: 0, updated: 0, error: '' };

const file = () => path.join(app.getPath('userData'), 'popup-regeln.json');

// ── Seiten-Vergleich ──────────────────────────────────────────
const TWO_PART = new Set(['co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'com.au', 'net.au', 'org.au', 'co.nz', 'co.jp',
  'ne.jp', 'or.jp', 'com.br', 'com.tr', 'co.za', 'com.mx', 'com.ar', 'co.in', 'co.kr', 'com.cn', 'com.tw', 'com.hk',
  'com.sg', 'co.il', 'com.ua', 'com.pl', 'co.at', 'or.at', 'com.es', 'com.pt', 'co.id', 'com.my', 'com.ph', 'com.vn']);

function hostOf(url) {
  try { return new URL(url).hostname.toLowerCase().replace(/\.$/, ''); } catch { return ''; }
}

// Grob die „registrierbare“ Domain (beispiel.de, beispiel.co.uk). IP-Adressen bleiben, wie sie sind.
function siteOf(urlOrHost) {
  const host = /^[a-z]+:/i.test(urlOrHost) ? hostOf(urlOrHost) : String(urlOrHost || '').toLowerCase();
  if (!host || /^[\d.]+$/.test(host) || host.includes(':')) return host;
  const parts = host.split('.');
  if (parts.length <= 2) return host;
  const lastTwo = parts.slice(-2).join('.');
  return TWO_PART.has(lastTwo) ? parts.slice(-3).join('.') : lastTwo;
}

function sameSite(a, b) {
  const sa = siteOf(a);
  return !!sa && sa === siteOf(b);
}

// ── Regeln lesen ──────────────────────────────────────────────
function parse(text, into, exceptions) {
  for (const raw of String(text).split('\n')) {
    const line = raw.trim();
    if (!line || line[0] === '!' || line[0] === '[' || line.includes('##') || line.includes('#@#') || line.includes('#?#')) continue;
    const dollar = line.lastIndexOf('$');
    if (dollar < 0) continue;
    const opts = line.slice(dollar + 1).split(',').map((o) => o.trim());
    if (!opts.includes('popup')) continue;
    let pattern = line.slice(0, dollar);
    const isException = pattern.startsWith('@@');
    if (isException) pattern = pattern.slice(2);
    // Nur ganze Domains – Regeln mit Pfad (z. B. ||google.com/aclk) würden sonst zu viel treffen.
    const m = /^\|\|([a-z0-9.-]+)(?:\^|\/|\^\*|\^\|)?$/i.exec(pattern);
    if (!m) continue;
    const host = m[1].toLowerCase().replace(/^\.+|\.+$/g, '');
    if (!host.includes('.')) continue;
    let inc = [];
    let exc = [];
    let skip = false;
    for (const o of opts) {
      if (o.startsWith('domain=') || o.startsWith('from=')) {
        for (const d of o.slice(o.indexOf('=') + 1).split('|')) {
          if (!d) continue;
          if (d.startsWith('/')) { skip = true; break; } // Regex-Domains lässt Katti aus
          if (d[0] === '~') exc.push(d.slice(1).toLowerCase());
          else inc.push(d.toLowerCase());
        }
      }
      if (o === '~popup' || o === 'popunder') skip = true;
    }
    if (skip) continue;
    const target = isException ? exceptions : into;
    if (!target.has(host)) target.set(host, []);
    target.get(host).push({ inc, exc });
  }
}

// „beispiel.*“ steht für jede Endung.
function domainMatches(pattern, host) {
  if (!host) return false;
  if (pattern.endsWith('.*')) {
    const base = pattern.slice(0, -2);
    const site = siteOf(host);
    const label = site.split('.')[0];
    const baseLabel = base.split('.').pop();
    return host === base || host.endsWith('.' + base) || label === baseLabel || host.startsWith(base + '.');
  }
  return host === pattern || host.endsWith('.' + pattern);
}

function applies(entry, openerHost) {
  if (entry.exc.some((d) => domainMatches(d, openerHost))) return false;
  if (!entry.inc.length) return true;
  return entry.inc.some((d) => domainMatches(d, openerHost));
}

function lookup(map, host, openerHost) {
  const parts = host.split('.');
  for (let i = 0; i < parts.length - 1; i++) {
    const candidate = parts.slice(i).join('.');
    const list = map.get(candidate);
    if (list && list.some((e) => applies(e, openerHost))) return candidate;
  }
  return null;
}

// Soll ein neues Fenster zu `url`, das `openerUrl` öffnen will, blockiert werden?
function match(url, openerUrl) {
  if (!state.ready) return null;
  const host = hostOf(url);
  if (!host) return null;
  const opener = hostOf(openerUrl);
  if (lookup(allow, host, opener)) return null;
  return lookup(rules, host, opener);
}

// ── Laden & Zwischenspeichern ─────────────────────────────────
async function fetchText(urls) {
  let lastErr = null;
  for (const url of urls) {
    try {
      const res = await net.fetch(url, { cache: 'no-store' });
      if (res.ok) return await res.text();
      lastErr = new Error('HTTP ' + res.status);
    } catch (err) { lastErr = err; }
  }
  throw lastErr || new Error('Liste nicht erreichbar');
}

function useData(data) {
  rules = new Map(data.rules || []);
  allow = new Map(data.allow || []);
  state = { ready: true, count: rules.size, updated: data.updated || 0, error: '' };
}

async function refresh() {
  const nextRules = new Map();
  const nextAllow = new Map();
  let loaded = 0;
  for (const urls of LISTS) {
    try {
      parse(await fetchText(urls), nextRules, nextAllow);
      loaded += 1;
    } catch (err) {
      state.error = String((err && err.message) || err);
    }
  }
  if (!loaded) throw new Error(state.error || 'Keine Liste geladen');
  const data = { updated: Date.now(), rules: [...nextRules], allow: [...nextAllow] };
  useData(data);
  try { fs.writeFileSync(file(), JSON.stringify(data)); } catch { /* egal */ }
  return state;
}

async function init() {
  let cached = null;
  try { cached = JSON.parse(fs.readFileSync(file(), 'utf8')); } catch { cached = null; }
  if (cached && Array.isArray(cached.rules)) useData(cached);
  if (!cached || Date.now() - (cached.updated || 0) > MAX_AGE) {
    try { await refresh(); } catch (err) { console.error('[Katti] Pop-up-Regeln:', err && err.message); }
  }
  // Läuft Katti tagelang, trotzdem regelmäßig auffrischen.
  setInterval(() => { refresh().catch(() => {}); }, MAX_AGE).unref?.();
  return state;
}

function status() {
  return { ...state };
}

// Für den Selbsttest: ein Host, der ohne Bedingungen blockiert wird.
function sampleHost() {
  for (const [host, list] of rules) {
    if (list.some((e) => !e.inc.length && !e.exc.length) && !lookup(allow, host, '')) return host;
  }
  return null;
}

module.exports = { init, refresh, match, status, siteOf, sameSite, hostOf, sampleHost, parse };
