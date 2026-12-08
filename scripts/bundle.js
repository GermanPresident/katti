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
