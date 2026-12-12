#!/usr/bin/env node
// Baut „wireproxy“ (WireGuard ohne Admin-Rechte, ISC-Lizenz) aus dem Quelltext –
// fest auf eine geprüfte Version gepinnt. Aufruf: node wireproxy-bauen.js <win|mac|linux> <x64|arm64> [...]
'use strict';
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const REPO = 'https://github.com/whyvl/wireproxy';
const TAG = 'v1.1.3';
const COMMIT = '31a9a34498267d7fb8aeff05aba79d929b15eb39';

const [plat, ...arches] = process.argv.slice(2);
const GOOS = { win: 'windows', mac: 'darwin', linux: 'linux' }[plat];
if (!GOOS || !arches.length) {
  console.error('Aufruf: node wireproxy-bauen.js <win|mac|linux> <x64|arm64> [...]');
  process.exit(1);
}

const src = fs.mkdtempSync(path.join(os.tmpdir(), 'wireproxy-'));
execFileSync('git', ['clone', '--quiet', '--depth', '1', '--branch', TAG, REPO, src], { stdio: 'inherit' });
const head = execFileSync('git', ['-C', src, 'rev-parse', 'HEAD']).toString().trim();
if (head !== COMMIT) {
  console.error(`wireproxy: unerwarteter Stand ${head} (erwartet ${COMMIT}) – Abbruch.`);
  process.exit(1);
}

for (const arch of arches) {
  const GOARCH = { x64: 'amd64', arm64: 'arm64' }[arch];
  const outDir = path.join(__dirname, '..', '..', 'vendor', 'wireproxy', `${plat}-${arch}`);
  fs.mkdirSync(outDir, { recursive: true });
  const exe = path.join(outDir, plat === 'win' ? 'wireproxy.exe' : 'wireproxy');
  execFileSync('go', ['build', '-trimpath', '-ldflags', '-s -w', '-o', exe, './cmd/wireproxy'], {
    cwd: src,
    stdio: 'inherit',
    env: { ...process.env, CGO_ENABLED: '0', GOOS, GOARCH }
  });
  fs.copyFileSync(path.join(src, 'LICENSE'), path.join(outDir, 'LICENSE-wireproxy.txt'));
  console.log(`wireproxy ${TAG} für ${plat}-${arch}: ${exe} (${Math.round(fs.statSync(exe).size / 1024)} KB)`);
}
