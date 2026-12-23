'use strict';
// Brücke zwischen der Länder-Auswahl (Karte unter dem VPN-Knopf) und dem Hauptprozess.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('kattiVpn', {
  load: () => ipcRenderer.invoke('vpn:laden'),
  connect: (id) => ipcRenderer.invoke('vpn:verbinden', String(id)),
  acceptTor: () => ipcRenderer.invoke('vpn:tor-ok'),
  power: (on) => ipcRenderer.invoke('vpn:schalter', !!on),
  addFiles: () => ipcRenderer.invoke('vpn:dateien'),
  reloadPage: () => ipcRenderer.invoke('vpn:neu-laden'),
  settings: () => ipcRenderer.invoke('vpn:einstellungen'),
  close: () => ipcRenderer.invoke('vpn:zu'),
  onState: (fn) => ipcRenderer.on('vpn:zustand', (_e, data) => fn(data))
});
