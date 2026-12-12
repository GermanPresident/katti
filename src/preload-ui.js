'use strict';
// Brücke zwischen der Katti-Leiste (Tabs, Adressleiste) und dem Hauptprozess.
const { contextBridge, ipcRenderer } = require('electron');

const send = (channel, ...args) => ipcRenderer.send(channel, ...args);
const listen = (channel) => (callback) => {
  ipcRenderer.on(channel, (_event, data) => callback(data));
};

contextBridge.exposeInMainWorld('kattiUI', {
  ready: () => send('ui:ready'),
  setHeight: (h) => send('ui:height', Number(h) || 0),
  navigate: (text) => send('ui:navigate', String(text || '')),
  switchEngine: (engineId, query) => send('ui:switch-engine', String(engineId), String(query || '')),
  newTab: () => send('ui:new-tab'),
  closeTab: (id) => send('ui:close-tab', Number(id)),
  activate: (id) => send('ui:activate', Number(id)),
  tabMenu: (id) => send('ui:tab-menu', Number(id)),
  mute: (id) => send('ui:mute', Number(id)),
  soundMenu: () => send('ui:sound-menu'),
  translate: () => send('ui:translate'),
  translateMenu: () => send('ui:translate-menu'),
  popupMenu: (x, y) => send('ui:popup-menu', Math.round(x), Math.round(y)),
  vpnMenu: (x, y) => send('ui:vpn-menu', Math.round(x), Math.round(y)),
  back: () => send('ui:back'),
  forward: () => send('ui:forward'),
  reload: () => send('ui:reload'),
  stop: () => send('ui:stop'),
  toggleSidebar: () => send('ui:toggle-sidebar'),
  adblockMenu: (x, y) => send('ui:adblock-menu', Math.round(x), Math.round(y)),
  star: () => send('ui:star'),
  menu: (x, y) => send('ui:menu', Math.round(x), Math.round(y)),
  zoomReset: () => send('ui:zoom-reset'),
  find: (text, forward, isNew) => send('ui:find', String(text || ''), !!forward, !!isNew),
  findStop: () => send('ui:find-stop'),
  focusPage: () => send('ui:focus-page'),
  openDownload: (id) => send('ui:open-download', Number(id)),
  update: () => send('ui:update'),
  complete: (text) => ipcRenderer.invoke('ui:complete', String(text || '')),
  round: (action) => send('ui:round', String(action)),
  banner: (id) => send('ui:banner', String(id)),
  korb: () => send('ui:korb'),
  newPrivate: () => send('ui:new-private'),
  newTor: () => send('ui:new-tor'),
  newtabMenu: () => send('ui:newtab-menu'),
  onState: listen('ui:state'),
  onFocusAddress: listen('ui:focus-address'),
  onFindOpen: listen('ui:find-open'),
  onFindResult: listen('ui:find-result'),
  onDownload: listen('ui:download'),
  onTabSwitched: listen('ui:tab-switched')
});
