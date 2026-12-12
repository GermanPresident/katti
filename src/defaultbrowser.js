'use strict';
// „Als Standardbrowser festlegen“.
// Windows: Katti trägt sich (nur für dein Benutzerkonto, ohne Admin-Rechte) als Browser ein,
// danach öffnet sich die passende Seite in den Windows-Einstellungen – dort ein Klick.
// macOS: das System fragt selbst nach.
const { app, shell } = require('electron');
const { execFile } = require('child_process');

const NAME = 'Katti';
const BASE = 'HKCU\\Software\\Clients\\StartMenuInternet\\Katti';

function reg(args) {
  return new Promise((resolve) => {
    execFile('reg', args, { windowsHide: true }, (err, stdout) => resolve({ ok: !err, out: String(stdout || '') }));
  });
}

async function registerWindows() {
  const exe = process.execPath;
  const open = `"${exe}" "%1"`;
  const icon = `${exe},0`;
  const steps = [
    ['add', 'HKCU\\Software\\Classes\\KattiHTML', '/ve', '/d', 'Katti HTML-Dokument', '/f'],
    ['add', 'HKCU\\Software\\Classes\\KattiHTML\\DefaultIcon', '/ve', '/d', icon, '/f'],
    ['add', 'HKCU\\Software\\Classes\\KattiHTML\\shell\\open\\command', '/ve', '/d', open, '/f'],
    ['add', 'HKCU\\Software\\Classes\\KattiURL', '/ve', '/d', 'Katti Webadresse', '/f'],
    ['add', 'HKCU\\Software\\Classes\\KattiURL', '/v', 'URL Protocol', '/d', '', '/f'],
    ['add', 'HKCU\\Software\\Classes\\KattiURL\\DefaultIcon', '/ve', '/d', icon, '/f'],
    ['add', 'HKCU\\Software\\Classes\\KattiURL\\shell\\open\\command', '/ve', '/d', open, '/f'],
    ['add', BASE, '/ve', '/d', NAME, '/f'],
    ['add', `${BASE}\\DefaultIcon`, '/ve', '/d', icon, '/f'],
    ['add', `${BASE}\\shell\\open\\command`, '/ve', '/d', `"${exe}"`, '/f'],
    ['add', `${BASE}\\Capabilities`, '/v', 'ApplicationName', '/d', NAME, '/f'],
    ['add', `${BASE}\\Capabilities`, '/v', 'ApplicationDescription', '/d', 'Katti – der Browser mit Katze, Werbeblocker und VPN', '/f'],
    ['add', `${BASE}\\Capabilities`, '/v', 'ApplicationIcon', '/d', icon, '/f'],
    ['add', `${BASE}\\Capabilities\\StartMenu`, '/v', 'StartMenuInternet', '/d', NAME, '/f'],
    ['add', `${BASE}\\Capabilities\\URLAssociations`, '/v', 'http', '/d', 'KattiURL', '/f'],
    ['add', `${BASE}\\Capabilities\\URLAssociations`, '/v', 'https', '/d', 'KattiURL', '/f'],
    ['add', `${BASE}\\Capabilities\\FileAssociations`, '/v', '.html', '/d', 'KattiHTML', '/f'],
    ['add', `${BASE}\\Capabilities\\FileAssociations`, '/v', '.htm', '/d', 'KattiHTML', '/f'],
    ['add', `${BASE}\\Capabilities\\FileAssociations`, '/v', '.xhtml', '/d', 'KattiHTML', '/f'],
    ['add', `${BASE}\\Capabilities\\FileAssociations`, '/v', '.pdf', '/d', 'KattiHTML', '/f'],
    ['add', 'HKCU\\Software\\RegisteredApplications', '/v', NAME, '/d', 'Software\\Clients\\StartMenuInternet\\Katti\\Capabilities', '/f']
  ];
  for (const s of steps) {
    const r = await reg(s);
    if (!r.ok) return false;
  }
  return true;
}

async function isDefault() {
  if (process.platform === 'win32') {
    const r = await reg(['query', 'HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\https\\UserChoice', '/v', 'ProgId']);
    return r.ok && /KattiURL/.test(r.out);
  }
  try { return app.isDefaultProtocolClient('https'); } catch { return false; }
}

async function makeDefault() {
  if (process.platform === 'win32') {
    if (!app.isPackaged) return { ok: false, error: 'Nur in der installierten Katti-Version möglich.' };
    const ok = await registerWindows();
    if (!ok) return { ok: false, error: 'Katti konnte sich nicht bei Windows eintragen.' };
    // Windows erlaubt es Programmen nicht, sich selbst zum Standard zu machen – die Einstellungen
    // öffnen sich direkt bei Katti, dort „Als Standard festlegen“ anklicken.
    await shell.openExternal('ms-settings:defaultapps?registeredAppUser=Katti').catch(() => shell.openExternal('ms-settings:defaultapps'));
    return { ok: true, settings: true };
  }
  let ok = false;
  try { ok = app.setAsDefaultProtocolClient('http') && app.setAsDefaultProtocolClient('https'); } catch { ok = false; }
  return { ok, settings: false };
}

// Bei jedem Start die Einträge auffrischen (z. B. nach einem Update mit neuem Pfad).
async function refresh() {
  if (process.platform !== 'win32' || !app.isPackaged) return;
  if (await isDefault()) await registerWindows();
}

module.exports = { makeDefault, isDefault, refresh };
