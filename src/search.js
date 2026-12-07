'use strict';
// Katti-Suche: Suchmaschinen, Kürzel (!b, !yt …) und Erkennung von Suchseiten.
// Reines JavaScript ohne Electron, damit es sich leicht testen lässt.

const ENGINES = [
  {
    id: 'google', name: 'Google pur', bangs: ['g', 'google'], chip: true,
    url: 'https://www.google.com/search?udm=14&q=%s',
    info: 'Google-Treffer im „Web“-Modus: nur Links, ohne KI-Übersicht, Shopping- und Video-Kästen.'
  },
  {
    id: 'brave', name: 'Brave', bangs: ['b', 'brave'], chip: true,
    url: 'https://search.brave.com/search?q=%s',
    info: 'Eigener, unabhängiger Suchindex: weder Google noch Bing, keine Profile.'
  },
  {
    id: 'startpage', name: 'Startpage', bangs: ['s', 'sp', 'startpage'], chip: true,
    url: 'https://www.startpage.com/sp/search?query=%s',
    info: 'Google-Ergebnisse, aber anonym: ohne Tracking und ohne persönliche Filterblase.'
  },
  {
    id: 'mojeek', name: 'Mojeek', bangs: ['m', 'mojeek'], chip: true,
    url: 'https://www.mojeek.com/search?q=%s',
    info: 'Eigener Crawler und eigenes Ranking: liefert oft ganz andere Treffer als Google.'
  },
  {
    id: 'duckduckgo', name: 'DuckDuckGo', bangs: ['d', 'ddg', 'duckduckgo'], chip: true,
    url: 'https://duckduckgo.com/?q=%s',
    info: 'Privat und ohne Tracking, Ergebnisse überwiegend aus dem Bing-Index.'
  },
  {
    id: 'ecosia', name: 'Ecosia', bangs: ['e', 'ecosia'], chip: true,
    url: 'https://www.ecosia.org/search?q=%s',
    info: 'Nutzt Einnahmen für Baumpflanzungen.'
  },
  {
    id: 'youtube', name: 'YouTube', bangs: ['yt', 'youtube'], chip: true, webSearch: false,
    url: 'https://www.youtube.com/results?search_query=%s',
    info: 'Sucht direkt bei YouTube.'
  },
  {
    id: 'wikipedia', name: 'Wikipedia', bangs: ['w', 'wiki', 'wikipedia'], chip: true, webSearch: false,
    url: 'https://de.wikipedia.org/w/index.php?search=%s',
    info: 'Sucht in der deutschen Wikipedia.'
  },
  {
    id: 'googleclassic', name: 'Google normal', bangs: ['gg'], chip: false,
    url: 'https://www.google.com/search?q=%s',
    info: 'Ganz normales Google mit allen Kästen.'
  },
  {
    id: 'maps', name: 'Google Maps', bangs: ['maps', 'karte'], chip: false, webSearch: false,
    url: 'https://www.google.com/maps/search/%s',
    info: 'Orte und Routen.'
  }
];

const BY_ID = new Map(ENGINES.map((e) => [e.id, e]));
const BY_BANG = new Map();
for (const e of ENGINES) for (const b of e.bangs) BY_BANG.set(b, e);

// Endungen, die wie eine Domain aussehen, aber fast immer Dateinamen sind.
const FILE_LIKE_TLDS = new Set([
  'js', 'ts', 'html', 'htm', 'txt', 'pdf', 'exe', 'json', 'css', 'png', 'jpg', 'jpeg', 'gif',
  'mp3', 'mp4', 'wav', 'docx', 'doc', 'xlsx', 'xls', 'pptx', 'csv', 'bat', 'dll', 'msi', 'ini', 'log'
]);

function getEngine(id) {
  return BY_ID.get(id) || BY_ID.get('google');
}

function searchUrl(engineId, query) {
  const engine = getEngine(engineId);
  const q = String(query || '').trim();
  if (!q) return new URL(engine.url.replace('%s', '')).origin + '/';
  return engine.url.replace('%s', encodeURIComponent(q));
}

// „!b katzen“ oder „katzen !b“ → { engine, query }
function parseBang(text) {
  const parts = text.split(/\s+/).filter(Boolean);
  if (!parts.length) return null;
  const first = parts[0];
  const last = parts[parts.length - 1];
  if (first.startsWith('!') && BY_BANG.has(first.slice(1).toLowerCase())) {
    return { engine: BY_BANG.get(first.slice(1).toLowerCase()), query: parts.slice(1).join(' ') };
  }
  if (parts.length > 1 && last.startsWith('!') && BY_BANG.has(last.slice(1).toLowerCase())) {
    return { engine: BY_BANG.get(last.slice(1).toLowerCase()), query: parts.slice(0, -1).join(' ') };
  }
  return null;
}

const SCHEME_RE = /^(https?|file):\/\//i;
const LOCALHOST_RE = /^localhost(:\d{1,5})?([/?#].*)?$/i;
const IPV4_RE = /^\d{1,3}(\.\d{1,3}){3}(:\d{1,5})?([/?#].*)?$/;
const DOMAIN_RE = /^([a-z0-9À-ɏ-]+\.)+([a-zÀ-ɏ]{2,63})(:\d{1,5})?([/?#].*)?$/i;

// Wandelt die Eingabe aus der Adressleiste in eine Adresse um.
function resolveInput(raw, defaultEngineId) {
  const text = String(raw || '').trim();
  if (!text) return null;

  const bang = parseBang(text);
  if (bang) return searchUrl(bang.engine.id, bang.query);

  if (/^katti:\/\//i.test(text)) return text.toLowerCase().startsWith('katti://') ? text : null;
  if (SCHEME_RE.test(text)) return text;
  if (/^about:blank$/i.test(text)) return 'about:blank';
  if (/\s/.test(text)) return searchUrl(defaultEngineId, text);
  if (LOCALHOST_RE.test(text) || IPV4_RE.test(text)) return 'http://' + text;

  const m = DOMAIN_RE.exec(text);
  if (m && !FILE_LIKE_TLDS.has(m[2].toLowerCase())) return 'https://' + text;

  return searchUrl(defaultEngineId, text);
}

// Erkennt, ob eine Adresse eine Suchergebnisseite ist, und liefert den Suchbegriff.
function matchSearchUrl(href) {
  let u;
  try { u = new URL(href); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = u.hostname.replace(/^www\./, '');
  const p = u.searchParams;
  let id = null;
  let q = null;

  if (/^google\.[a-z.]{2,6}$/.test(host) && u.pathname === '/search') {
    id = 'google'; q = p.get('q');
  } else if (host === 'search.brave.com' && u.pathname.startsWith('/search')) {
    id = 'brave'; q = p.get('q');
  } else if (host === 'startpage.com' && /^\/(sp|do)\//.test(u.pathname)) {
    id = 'startpage'; q = p.get('query') || p.get('q');
  } else if (host === 'mojeek.com' && u.pathname === '/search') {
    id = 'mojeek'; q = p.get('q');
  } else if ((host === 'duckduckgo.com' || host === 'html.duckduckgo.com') && p.get('q')) {
    id = 'duckduckgo'; q = p.get('q');
  } else if (host === 'ecosia.org' && u.pathname === '/search') {
    id = 'ecosia'; q = p.get('q');
  } else if ((host === 'youtube.com' || host === 'm.youtube.com') && u.pathname === '/results') {
    id = 'youtube'; q = p.get('search_query');
  } else if (/(^|\.)wikipedia\.org$/.test(host) && p.get('search')) {
    id = 'wikipedia'; q = p.get('search');
  }

  if (!id || !q || !q.trim()) return null;
  return { engineId: id, query: q.trim() };
}

function publicEngines() {
  return ENGINES.map(({ id, name, bangs, chip, info, webSearch }) => ({
    id, name, bangs, chip, info, webSearch: webSearch !== false
  }));
}

module.exports = {
  ENGINES,
  CHIP_ENGINES: ENGINES.filter((e) => e.chip),
  getEngine,
  searchUrl,
  parseBang,
  resolveInput,
  matchSearchUrl,
  publicEngines,
  isEngine: (id) => BY_ID.has(id)
};
