'use strict';
// Packt den Vorlader der Leiste samt Erweiterungs-Knöpfen in eine Datei
// (nötig, weil abgeschirmte Vorlader keine npm-Pakete laden dürfen).
const path = require('path');
const fs = require('fs');

const root = path.join(__dirname, '..');
const out = path.join(root, 'src', 'gen', 'preload-ui.bundle.js');

let esbuild;
try {
  esbuild = require('esbuild');
} catch {
  console.warn('[Katti] esbuild fehlt – Katti läuft ohne Erweiterungs-Knöpfe in der Leiste.');
  process.exit(0);
}

fs.mkdirSync(path.dirname(out), { recursive: true });

// Übersetzer: Bergamot (Firefox-Übersetzung) samt Rechenkern und Spracherkennung.
const trOut = path.join(root, 'src', 'gen', 'uebersetzer');
let bergamotDir = null;
try { bergamotDir = path.dirname(require.resolve('@browsermt/bergamot-translator/package.json')); } catch { /* fehlt */ }
if (bergamotDir) {
  fs.mkdirSync(path.join(trOut, 'worker'), { recursive: true });
  for (const f of ['translator-worker.js', 'bergamot-translator-worker.js', 'bergamot-translator-worker.wasm']) {
    fs.copyFileSync(path.join(bergamotDir, 'worker', f), path.join(trOut, 'worker', f));
  }
  fs.copyFileSync(path.join(root, 'src', 'translator', 'index.html'), path.join(trOut, 'index.html'));
  esbuild.build({
    entryPoints: [path.join(root, 'src', 'translator', 'host.js')],
    bundle: true,
    platform: 'browser',
    format: 'esm',
    target: 'chrome120',
    external: ['node:worker_threads'],
    outfile: path.join(trOut, 'host.bundle.js'),
    logLevel: 'info'
  }).catch((err) => {
    console.error('[Katti] Übersetzer bündeln fehlgeschlagen:', err);
    process.exit(1);
  });
} else {
  console.warn('[Katti] @browsermt/bergamot-translator fehlt – Katti läuft ohne Übersetzung.');
}

// Flaggen für die VPN-Länder (Windows zeigt Flaggen-Emojis nicht an).
let flagDir = null;
try { flagDir = path.join(path.dirname(require.resolve('flag-icons/package.json')), 'flags', '4x3'); } catch { /* fehlt */ }
if (flagDir) {
  const flagOut = path.join(root, 'src', 'gen', 'flaggen');
  fs.mkdirSync(flagOut, { recursive: true });
  for (const cc of require('../src/laender').CODES) {
    const from = path.join(flagDir, cc.toLowerCase() + '.svg');
    if (fs.existsSync(from)) fs.copyFileSync(from, path.join(flagOut, cc.toLowerCase() + '.svg'));
  }
  fs.copyFileSync(path.join(flagDir, '..', '..', 'LICENSE'), path.join(flagOut, 'LICENSE-flag-icons.txt'));
} else {
  console.warn('[Katti] flag-icons fehlt – die VPN-Länder erscheinen ohne Flaggen.');
}

esbuild.build({
  entryPoints: [path.join(root, 'src', 'preload-ui-ext.js')],
  bundle: true,
  platform: 'browser',
  format: 'cjs',
  target: 'chrome120',
  external: ['electron'],
  outfile: out,
  logLevel: 'info'
}).catch((err) => {
  console.error('[Katti] Bündeln fehlgeschlagen:', err);
  process.exit(1);
});
