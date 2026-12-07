'use strict';
// Berechtigungen (Mikrofon, Kamera, Standort …): Katti fragt nach, statt alles zu erlauben.
const { dialog } = require('electron');
const config = require('./config');

const ALWAYS_ALLOW = new Set([
  'fullscreen', 'clipboard-sanitized-write', 'pointerLock', 'keyboardLock', 'persistent-storage',
  'storage-access', 'top-level-storage-access', 'window-management', 'background-sync'
]);

const ASK = new Set([
  'media', 'geolocation', 'notifications', 'midi', 'midiSysex', 'clipboard-read', 'display-capture',
  'idle-detection', 'openExternal', 'hid', 'serial', 'usb', 'fileSystem', 'speaker-selection'
]);

const LABELS = {
  geolocation: 'deinen Standort verwenden',
  notifications: 'dir Benachrichtigungen schicken',
  midi: 'MIDI-Geräte verwenden',
  midiSysex: 'MIDI-Geräte steuern',
  'clipboard-read': 'deine Zwischenablage lesen',
  'display-capture': 'deinen Bildschirm aufnehmen',
  'idle-detection': 'erkennen, ob du am Gerät bist',
  openExternal: 'ein anderes Programm öffnen',
  hid: 'auf Eingabegeräte zugreifen',
  serial: 'auf serielle Geräte zugreifen',
  usb: 'auf USB-Geräte zugreifen',
  fileSystem: 'auf Dateien zugreifen',
  'speaker-selection': 'Lautsprecher auswählen'
};

function originOf(url) {
  try {
    const u = new URL(url);
    return u.origin && u.origin !== 'null' ? u.origin : u.protocol;
  } catch {
    return '';
  }
}

function describe(permission, details) {
  if (permission === 'media') {
    const types = (details && details.mediaTypes) || [];
    if (types.includes('audio') && types.includes('video')) return 'Mikrofon und Kamera verwenden';
    if (types.includes('video')) return 'die Kamera verwenden';
    return 'das Mikrofon verwenden';
  }
  return LABELS[permission] || `„${permission}“ verwenden`;
}

function stored(origin, permission) {
  const perms = config.get().permissions || {};
  const entry = perms[origin];
  return entry && typeof entry[permission] === 'boolean' ? entry[permission] : undefined;
}

function store(origin, permission, allowed) {
  const perms = { ...(config.get().permissions || {}) };
  perms[origin] = { ...(perms[origin] || {}), [permission]: allowed };
  config.set({ permissions: perms });
}

function setup(ses, getWindow) {
  ses.setPermissionRequestHandler(async (wc, permission, callback, details) => {
    if (ALWAYS_ALLOW.has(permission)) return callback(true);
    if (!ASK.has(permission)) return callback(false);

    const origin = originOf((details && details.requestingUrl) || (wc && wc.getURL()) || '');
    if (!origin || origin.startsWith('katti')) return callback(false);

    const saved = stored(origin, permission);
    if (saved !== undefined) return callback(saved);

    const win = getWindow();
    let host = origin;
    try { host = new URL(origin).host || origin; } catch { /* bleibt */ }
    const external = permission === 'openExternal' && details && details.externalURL;
    try {
      const result = await dialog.showMessageBox(win, {
        type: 'question',
        buttons: ['Erlauben', 'Blockieren'],
        defaultId: 1,
        cancelId: 1,
        noLink: true,
        title: 'Katti fragt nach',
        message: `${host} möchte ${describe(permission, details)}.`,
        detail: external ? `Adresse: ${String(details.externalURL).slice(0, 200)}` : 'Du kannst das später in den Katti-Einstellungen ändern.',
        checkboxLabel: 'Für diese Seite merken',
        checkboxChecked: permission !== 'openExternal'
      });
      const allowed = result.response === 0;
      if (result.checkboxChecked) store(origin, permission, allowed);
      callback(allowed);
    } catch {
      callback(false);
    }
  });

  ses.setPermissionCheckHandler((wc, permission, requestingOrigin) => {
    if (ALWAYS_ALLOW.has(permission)) return true;
    if (ASK.has(permission)) return stored(originOf(requestingOrigin), permission) === true;
    return false;
  });
}

module.exports = { setup, originOf };
