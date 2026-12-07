'use strict';
// Läuft in jedem Tab. Nur Katti-eigene Seiten (Startseite, Einstellungen, Fehlerseite)
// bekommen Zugriff auf die Katti-Funktionen – normale Webseiten sehen davon nichts.
const { contextBridge, ipcRenderer } = require('electron');

const KATTI_PAGES = ['neuer-tab', 'einstellungen', 'fehler'];

if (location.protocol === 'katti:' && KATTI_PAGES.includes(location.hostname)) {
  contextBridge.exposeInMainWorld('katti', {
    getConfig: () => ipcRenderer.invoke('page:get-config'),
    setConfig: (patch) => ipcRenderer.invoke('page:set-config', patch),
    navigate: (text, engineId) => ipcRenderer.send('page:navigate', String(text || ''), engineId ? String(engineId) : ''),
    clearData: () => ipcRenderer.invoke('page:clear-data'),
    restart: () => ipcRenderer.send('page:restart'),
    checkUpdates: () => ipcRenderer.send('page:update-check'),
    applyUpdate: () => ipcRenderer.send('page:update-apply'),
    onConfig: (callback) => ipcRenderer.on('page:config', (_event, cfg) => callback(cfg))
  });
}
