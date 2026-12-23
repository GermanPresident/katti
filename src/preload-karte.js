'use strict';
// Brücke für die schwebende Karte (Tab-Details, Vorschläge beim Tippen).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('kattiKarte', {
  pick: (i) => ipcRenderer.send('karte:waehle', Number(i)),
  onTab: (fn) => ipcRenderer.on('karte:tab', (_e, d) => fn(d)),
  onSuggest: (fn) => ipcRenderer.on('karte:vorschlaege', (_e, d) => fn(d)),
  onMark: (fn) => ipcRenderer.on('karte:markiert', (_e, i) => fn(i))
});
