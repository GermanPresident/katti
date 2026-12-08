'use strict';
// Einstiegspunkt für das Bündel der Leiste: Katti-Leiste + Knöpfe der Chrome-Erweiterungen.
// Wird mit „npm run bundle“ zu src/gen/preload-ui.bundle.js zusammengepackt.
require('./preload-ui');

try {
  const { injectBrowserAction } = require('electron-chrome-extensions/browser-action');
  injectBrowserAction();
} catch (err) {
  console.error('[Katti] Erweiterungs-Knöpfe nicht verfügbar:', err);
}
