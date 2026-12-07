'use strict';
// Sucht die neueste castLabs-Electron-Version mit Widevine („+wvcus“) und trägt sie in package.json ein.
// Gleiche Hauptversion: immer die neueste Fassung. Ist die eigene Hauptversion zwei Stufen zurück,
// geht es eine Stufe unter die neueste (die ist erprobt und bekommt noch Sicherheits-Updates).
const fs = require('fs');

const TAG_RE = /^v(\d+)\.(\d+)\.(\d+)\+wvcus$/;
const cmp = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

function output(key, value) {
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `${key}=${value}\n`);
  console.log(`${key}=${value}`);
}

function pickTarget(current, versions) {
  const sorted = versions.slice().sort(cmp);
  if (!sorted.length) return null;
  const newestMajor = sorted[sorted.length - 1][0];
  const targetMajor = newestMajor - current[0] >= 2 ? newestMajor - 1 : current[0];
  const inMajor = sorted.filter((v) => v[0] === targetMajor);
  const best = inMajor[inMajor.length - 1];
  return best && cmp(best, current) > 0 ? best : null;
}

function bumpAppVersion(version, majorChanged) {
  const [a, b, c] = version.split('.').map(Number);
  return majorChanged ? `${a}.${b + 1}.0` : `${a}.${b}.${c + 1}`;
}

async function main() {
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  const spec = String(pkg.devDependencies.electron || '');
  const m = /#v(\d+)\.(\d+)\.(\d+)\+wvcus$/.exec(spec);
  if (!m) { console.log('Unerwartete Electron-Angabe:', spec); output('update', 'false'); return; }
  const current = m.slice(1, 4).map(Number);

  const headers = { accept: 'application/vnd.github+json', 'user-agent': 'katti-sicherheitsupdates' };
  if (process.env.GH_TOKEN) headers.authorization = `Bearer ${process.env.GH_TOKEN}`;
  const res = await fetch('https://api.github.com/repos/castlabs/electron-releases/releases?per_page=100', { headers });
  if (!res.ok) throw new Error(`GitHub antwortet mit ${res.status}`);
  const releases = await res.json();
  const versions = releases
    .filter((r) => !r.draft && !r.prerelease)
    .map((r) => TAG_RE.exec(r.tag_name))
    .filter(Boolean)
    .map((x) => x.slice(1, 4).map(Number));

  const target = pickTarget(current, versions);
  if (!target) { console.log(`Katti nutzt schon die neueste passende Version (${current.join('.')}).`); output('update', 'false'); return; }

  const electron = target.join('.');
  pkg.devDependencies.electron = `github:castlabs/electron-releases#v${electron}+wvcus`;
  pkg.version = bumpAppVersion(pkg.version, target[0] !== current[0]);
  fs.writeFileSync('package.json', JSON.stringify(pkg, null, 2) + '\n');
  console.log(`castLabs-Electron ${current.join('.')} → ${electron}, Katti → ${pkg.version}`);
  output('update', 'true');
  output('electron', electron);
  output('version', pkg.version);
}

if (require.main === module) {
  main().catch((err) => { console.error(err); process.exit(1); });
}
module.exports = { pickTarget, bumpAppVersion };
