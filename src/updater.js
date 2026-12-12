'use strict';
// Automatische Updates: Katti schaut alle paar Stunden bei GitHub nach einer neuen Version.
// Windows: lädt im Hintergrund, installiert aber erst, wenn du auf „Update installieren“ klickst –
// dann sichtbar mit Installer-Fenster (nicht mehr still beim Beenden).
// Mac: Ohne Apple-Entwicklerzertifikat geht das nicht automatisch – Katti zeigt dann
// einen Hinweis mit Download-Link.
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const isMac = process.platform === 'darwin';
const CHECK_EVERY = 6 * 60 * 60 * 1000;

const state = { state: 'aus', version: null, percent: 0, error: null, releaseUrl: null };
let updater = null;
let notify = () => {};

function feedInfo() {
  try {
    const yml = fs.readFileSync(path.join(process.resourcesPath, 'app-update.yml'), 'utf8');
    const owner = /^\s*owner:\s*['"]?([\w.-]+)/m.exec(yml);
    const repo = /^\s*repo:\s*['"]?([\w.-]+)/m.exec(yml);
    return owner && repo ? { owner: owner[1], repo: repo[1] } : null;
  } catch {
    return null;
  }
}

function set(patch) {
  Object.assign(state, patch);
  try { notify(status()); } catch { /* egal */ }
}

function init(onChange) {
  notify = onChange || notify;
  if (!app.isPackaged) { state.state = 'entwicklung'; return; }
  const feed = feedInfo();
  if (!feed) { state.state = 'ohne-quelle'; return; }
  state.releaseUrl = `https://github.com/${feed.owner}/${feed.repo}/releases/latest`;
  try {
    updater = require('electron-updater').autoUpdater;
  } catch (err) {
    state.state = 'fehler';
    state.error = String((err && err.message) || err);
    return;
  }
  updater.autoDownload = !isMac;
  // Nie still beim Beenden installieren: Ein Virenscanner kann den Installer sonst unbemerkt
  // mittendrin stoppen, und Katti wäre weg. Installiert wird nur auf Klick und sichtbar.
  updater.autoInstallOnAppQuit = false;
  updater.logger = null;
  updater.on('checking-for-update', () => set({ state: 'sucht', error: null }));
  updater.on('update-not-available', () => set({ state: 'aktuell', percent: 0 }));
  updater.on('update-available', (info) => set({ state: isMac ? 'verfuegbar' : 'laedt', version: (info && info.version) || null }));
  updater.on('download-progress', (p) => set({ state: 'laedt', percent: Math.round((p && p.percent) || 0) }));
  updater.on('update-downloaded', (info) => set({ state: 'bereit', version: (info && info.version) || state.version, percent: 100 }));
  updater.on('error', (err) => set({ state: 'fehler', error: String((err && err.message) || err).slice(0, 200) }));
  state.state = 'aktuell';
  setTimeout(check, 15 * 1000);
  setInterval(check, CHECK_EVERY);
}

function check() {
  if (!updater || state.state === 'laedt' || state.state === 'bereit') return;
  updater.checkForUpdates().catch((err) => set({ state: 'fehler', error: String((err && err.message) || err).slice(0, 200) }));
}

// Liefert, was zu tun ist: { install: true } oder { open: url } oder null.
function apply() {
  if (state.state === 'bereit' && updater) return { install: true };
  if (state.state === 'verfuegbar' && state.releaseUrl) return { open: state.releaseUrl };
  return null;
}

function installNow() {
  if (updater) updater.quitAndInstall(false, true);
}

function status() {
  return { ...state, current: app.getVersion() };
}

module.exports = { init, check, apply, installNow, status };
