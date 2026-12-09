'use strict';
// Vorlader des unsichtbaren Übersetzer-Fensters: reicht Aufträge von Katti an die Übersetzung weiter.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('kattiUebersetzer', {
  bereit: () => ipcRenderer.send('uebersetzer:bereit'),
  verzeichnis: () => ipcRenderer.invoke('uebersetzer:verzeichnis'),
  datei: (url, hash) => ipcRenderer.invoke('uebersetzer:datei', url, hash),
  beiAuftrag: (fn) => ipcRenderer.on('uebersetzer:auftrag', (_e, job) => fn(job)),
  antwort: (msg) => ipcRenderer.send('uebersetzer:antwort', msg)
});
