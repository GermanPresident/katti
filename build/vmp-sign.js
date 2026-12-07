'use strict';
// Holt die VMP-Signatur von castLabs (Dienst „EVS“, kostenlos mit Konto).
// Ohne diese Signatur verweigern Netflix & Co. die Wiedergabe – alles andere läuft trotzdem.
const { spawnSync } = require('child_process');

function findPython() {
  const candidates = process.env.KATTI_PYTHON
    ? [process.env.KATTI_PYTHON]
    : process.platform === 'win32' ? ['py', 'python', 'python3'] : ['python3', 'python'];
  for (const cmd of candidates) {
    const r = spawnSync(cmd, ['-c', 'import castlabs_evs'], { stdio: 'ignore' });
    if (r.status === 0) return cmd;
  }
  return null;
}

function skip(message) {
  if (process.env.EVS_REQUIRED) throw new Error(message);
  console.warn(message);
}

module.exports = function vmpSign(appOutDir) {
  const python = findPython();
  if (!python) {
    skip('[Katti] castLabs-EVS ist nicht eingerichtet – Katti wird ohne Netflix-Signatur gebaut.');
    return;
  }
  console.log('[Katti] Hole die VMP-Signatur von castLabs für', appOutDir);
  const result = spawnSync(python, ['-m', 'castlabs_evs.vmp', 'sign-pkg', appOutDir], {
    stdio: 'inherit',
    env: { ...process.env, EVS_NO_ASK: '1' }
  });
  if (result.status !== 0) {
    skip('[Katti] VMP-Signatur fehlgeschlagen (castLabs-Konto angemeldet?) – Netflix wird nicht laufen.');
  }
};
