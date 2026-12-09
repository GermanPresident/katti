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
