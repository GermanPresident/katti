'use strict';
// Lädt das offizielle „Tor Expert Bundle“ von torproject.org und legt es nach vendor/tor/<system>-<arch>.
// Aufruf: node .github/scripts/tor-holen.js win x64 | mac x64 arm64 | linux x64
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const BASE = 'https://dist.torproject.org/torbrowser/';
const PLATFORM = { win: 'windows', mac: 'macos', linux: 'linux' };
const ARCH = { x64: 'x86_64', arm64: 'aarch64' };

const cmp = (a, b) => {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
};

async function text(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.text();
}

async function main() {
  const [plat, ...arches] = process.argv.slice(2);
  if (!PLATFORM[plat] || !arches.length) throw new Error('Aufruf: tor-holen.js <win|mac|linux> <x64|arm64>…');
  const index = await text(BASE);
  const versions = [...index.matchAll(/href="(\d+\.\d+(?:\.\d+)?)\/"/g)].map((m) => m[1]).sort(cmp).reverse();
  for (const arch of arches) {
    const name = (v) => `tor-expert-bundle-${PLATFORM[plat]}-${ARCH[arch]}-${v}.tar.gz`;
    let found = null;
    for (const v of versions.slice(0, 6)) {
      const listing = await text(BASE + v + '/').catch(() => '');
      if (listing.includes(name(v))) { found = v; break; }
    }
    if (!found) throw new Error(`Kein Tor-Paket für ${plat}-${arch} gefunden.`);
    const file = name(found);
    console.log(`Tor ${found}: ${file}`);
    const res = await fetch(BASE + found + '/' + file);
    if (!res.ok) throw new Error(`Download fehlgeschlagen: HTTP ${res.status}`);
    const data = Buffer.from(await res.arrayBuffer());
    const sums = await text(BASE + found + '/sha256sums-signed-build.txt').catch(() => '');
    const line = sums.split('\n').find((l) => l.trim().endsWith(file));
    if (line) {
      const want = line.trim().split(/\s+/)[0];
      const got = crypto.createHash('sha256').update(data).digest('hex');
      if (want !== got) throw new Error(`Prüfsumme stimmt nicht (${got} statt ${want})`);
      console.log('Prüfsumme stimmt.');
    } else {
      console.warn('Keine Prüfsumme gefunden – lade trotzdem.');
    }
    const dir = path.join(__dirname, '..', '..', 'vendor', 'tor', `${plat}-${arch}`);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const tmp = path.join(dir, file);
    fs.writeFileSync(tmp, data);
    execFileSync('tar', ['-xzf', file], { cwd: dir, stdio: 'inherit' });
    fs.unlinkSync(tmp);
    console.log('Entpackt nach', dir, '→', fs.readdirSync(dir).join(', '));
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
