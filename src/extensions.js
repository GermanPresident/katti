'use strict';
// Chrome-Erweiterungen: Installation aus dem Chrome Web Store (electron-chrome-web-store)
// und die fehlenden Chrome-Schnittstellen wie Knöpfe, Popups und Tabs (electron-chrome-extensions).
const { session } = require('electron');

const RECOMMENDED = [
  { id: 'mnjggcdmjocbbbhaepdhchncahnbgone', name: 'SponsorBlock', text: 'Überspringt Sponsor-Abschnitte, die YouTuber selbst in ihre Videos sprechen.' },
  { id: 'gebbhagfogifgggkldgodflihgfeippi', name: 'Return YouTube Dislike', text: 'Zeigt bei YouTube wieder, wie viele Daumen nach unten ein Video hat.' },
  { id: 'eimadpbcbfnmbkopoojfekhnkhdbieeh', name: 'Dark Reader', text: 'Macht jede Webseite dunkel – angenehm abends.' },
  { id: 'nngceckbapebfimnlniiiahkandclblb', name: 'Bitwarden', text: 'Passwort-Manager: speichert Passwörter verschlüsselt und füllt sie aus.' },
  { id: 'cofdbpoegempjloogbagkncekinflcnj', name: 'DeepL', text: 'Übersetzt markierten Text und ganze Seiten.' },
  { id: 'kbfnbcaeplbcioakkpcpgfkobkghlhen', name: 'Grammarly', text: 'Schreibhilfe für Rechtschreibung und Stil (vor allem Englisch).' }
];

const state = { ready: false, apis: false, store: false, error: null };
let extensions = null;
let webStore = null;
let ses = null;

const msg = (err) => String((err && err.message) || err).slice(0, 300);

async function init({ createTab, selectTab, removeTab, getWindow }) {
  ses = session.defaultSession;
  // Nur für die Fehlersuche im Selbsttest: Teile gezielt abschalten.
  const variante = process.argv.includes('--katti-selbsttest') ? String(process.env.KATTI_VARIANTE || '') : '';
  if (variante === 'ohne-ext-api') { state.ready = true; return state; }
  if (variante === 'nur-listener') {
    ses.serviceWorkers.on('running-status-changed', ({ runningStatus, versionId }) => {
      if (runningStatus === 'starting') console.log('SELBSTTEST Info: Worker', versionId, !!ses.serviceWorkers.getWorkerFromVersionID(versionId));
    });
    state.ready = true; return state;
  }
  if (variante === 'sw-filter' || variante === 'sw-nie') {
    const sw = ses.serviceWorkers;
    const orig = sw.getWorkerFromVersionID.bind(sw);
    sw.getWorkerFromVersionID = (id) => {
      if (variante === 'sw-nie') return undefined;
      let scope = '';
      try { scope = String((sw.getAllRunning()[id] || {}).scope || ''); } catch (e) { /* unbekannt */ }
      console.log('SELBSTTEST Info: Worker', id, scope || '(Bereich unbekannt)');
      return scope && !scope.startsWith('chrome-extension://') ? undefined : orig(id);
    };
    console.log('SELBSTTEST Info: Patch aktiv', ses.serviceWorkers.getWorkerFromVersionID === sw.getWorkerFromVersionID);
  }
  try {
    const { ElectronChromeExtensions } = require('electron-chrome-extensions');
    extensions = new ElectronChromeExtensions({
      license: 'GPL-3.0',
      session: ses,
      createTab: async (details) => {
        const wc = createTab({ url: details && details.url, active: !details || details.active !== false });
        return [wc, getWindow()];
      },
      selectTab: (wc) => selectTab(wc),
      removeTab: (wc) => removeTab(wc),
      createWindow: async (details) => {
        // Katti hat ein Fenster – neue Fenster von Erweiterungen werden Tabs.
        const urls = [].concat((details && details.url) || []);
        for (const url of urls) createTab({ url, active: true });
        return getWindow();
      },
      removeWindow: () => {}
    });
    if (typeof ElectronChromeExtensions.handleCRXProtocol === 'function') ElectronChromeExtensions.handleCRXProtocol(ses);
    if (variante === 'ohne-sw-preload') ses.unregisterPreloadScript('crx-mv3-preload');
    if (variante === 'ohne-frame-preload') ses.unregisterPreloadScript('crx-mv2-preload');
    state.apis = true;
  } catch (err) {
    state.error = 'Erweiterungs-Schnittstellen: ' + msg(err);
    console.error('[Katti]', state.error);
  }
  if (variante === 'ohne-store') { state.ready = true; return state; }
  try {
    webStore = require('electron-chrome-web-store');
    await webStore.installChromeWebStore({ session: ses });
    state.store = true;
  } catch (err) {
    state.error = (state.error ? state.error + ' · ' : '') + 'Chrome Web Store: ' + msg(err);
    console.error('[Katti]', state.error);
  }
  state.ready = true;
  return state;
}

function api() {
  return ses ? (ses.extensions || ses) : null;
}

function list() {
  const a = api();
  if (!a || typeof a.getAllExtensions !== 'function') return [];
  return a.getAllExtensions()
    .filter((e) => e && e.manifest && !String(e.manifest.name || '').startsWith('__'))
    .map((e) => ({
      id: e.id,
      name: localized(e),
      version: e.version || (e.manifest && e.manifest.version) || '',
      description: String((e.manifest && e.manifest.description) || '').slice(0, 200),
      icon: `crx://extension-icon/${e.id}/32/2`
    }));
}

function localized(ext) {
  const name = String((ext.manifest && ext.manifest.name) || ext.name || ext.id);
  // „__MSG_appName__“: Electron liefert ext.name bereits übersetzt.
  return name.startsWith('__MSG_') ? String(ext.name || ext.id) : name;
}

async function install(id) {
  if (!webStore) throw new Error('Der Chrome Web Store ist nicht verfügbar.');
  if (!/^[a-p]{32}$/.test(String(id))) throw new Error('Ungültige Erweiterungs-ID.');
  await webStore.installExtension(id, { session: ses });
  return list();
}

async function remove(id) {
  if (!/^[a-p]{32}$/.test(String(id))) throw new Error('Ungültige Erweiterungs-ID.');
  if (webStore && typeof webStore.uninstallExtension === 'function') {
    await webStore.uninstallExtension(id, { session: ses });
  } else {
    const a = api();
    if (a) a.removeExtension(id);
  }
  return list();
}

function addTab(wc, win) {
  if (!extensions || !wc || wc.session !== ses) return;
  try { extensions.addTab(wc, win); } catch (err) { console.error('[Katti] addTab:', err); }
}

function selectTab(wc) {
  if (!extensions || !wc || wc.session !== ses) return;
  try { extensions.selectTab(wc); } catch (err) { console.error('[Katti] selectTab:', err); }
}

function contextMenuItems(wc, params) {
  if (!extensions || !wc || wc.session !== ses) return [];
  try { return extensions.getContextMenuItems(wc, params) || []; } catch { return []; }
}

function status() {
  return { ...state, count: list().length };
}

module.exports = { RECOMMENDED, init, list, install, remove, addTab, selectTab, contextMenuItems, status };
