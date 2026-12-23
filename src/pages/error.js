'use strict';
(() => {
  const $ = (sel) => document.querySelector(sel);
  const params = new URLSearchParams(location.search);
  const url = params.get('url') || '';
  const code = params.get('code') || '';
  const desc = params.get('desc') || '';
  const n = Number(code);

  let title = 'Hier ist nichts zu holen';
  let text = 'Die Seite konnte nicht geladen werden.';

  const vpnState = params.get('vpn');
  const httpUrl = params.get('http') || '';
  const art = params.get('art') || '';
  if (code === 'gefahr') {
    title = '⚠️ Achtung: gefährliche Seite';
    text = art === 'betrug'
      ? 'Diese Seite ist als Betrugs- oder Phishing-Seite bekannt. Sie will Passwörter, Bank- oder Kartendaten abgreifen. Katti hat sie zu deinem Schutz nicht geöffnet.'
      : 'Diese Seite ist dafür bekannt, Schadsoftware zu verbreiten. Katti hat sie zu deinem Schutz nicht geöffnet.';
  } else if (code === 'kein-https') {
    title = 'Keine sichere Verbindung';
    text = 'Katti öffnet Seiten nur verschlüsselt (https). Diese Seite bietet das nicht an. Öffnest du sie trotzdem, können andere im Netzwerk mitlesen, was du dort siehst und eingibst.';
  } else if (vpnState === 'verbindet') {
    title = 'Das VPN verbindet noch';
    text = 'Solange der VPN-Tunnel nicht steht, lässt Katti nichts ins Internet (Not-Aus). Die Seite lädt gleich von selbst.';
  } else if (vpnState === 'fehler') {
    title = 'VPN nicht verbunden – Not-Aus aktiv';
    text = 'Katti lässt ohne VPN nichts ins Internet, damit deine echte Adresse nicht sichtbar wird. Wähl oben neben dem VPN-Knopf ein anderes Land oder schalte das VPN aus.';
  } else if (code === 'crash') {
    title = 'Dieser Tab ist abgestürzt';
    text = 'Das passiert manchmal bei sehr schweren Seiten. Einfach nochmal laden.';
  } else if (n === -20) {
    title = 'Vom Werbeblocker gestoppt';
    text = 'Diese Adresse steht auf einer Liste für Werbung, Tracking oder Schadsoftware.';
  } else if (n === -105 || n === -137) {
    title = 'Adresse nicht gefunden';
    text = 'Gibt es die Seite wirklich? Vielleicht ein Tippfehler.';
  } else if (n === -106) {
    title = 'Keine Internetverbindung';
    text = 'Prüf dein WLAN oder Netzwerkkabel.';
  } else if (n === -118 || n === -7) {
    title = 'Die Seite antwortet nicht';
    text = 'Der Server braucht zu lange. Später nochmal versuchen.';
  } else if (n === -102 || n === -101 || n === -100 || n === -109) {
    title = 'Verbindung fehlgeschlagen';
    text = 'Der Server hat die Verbindung abgelehnt oder abgebrochen.';
  } else if (n <= -200 && n > -300) {
    title = 'Unsichere Verbindung';
    text = 'Das Sicherheitszertifikat dieser Seite ist ungültig. Katti hat sie zu deinem Schutz nicht geöffnet.';
  }

  document.title = title;
  $('#title').textContent = title;
  $('#desc').textContent = text;
  if (url) { $('#url').hidden = false; $('#url').textContent = url; }
  $('#code').textContent = [desc, code && code !== 'crash' ? `(${code})` : ''].filter(Boolean).join(' ');

  const canRetry = /^(https?|file):\/\//i.test(url) && code !== 'gefahr' && code !== 'kein-https';
  $('#retry').hidden = !canRetry || (n <= -200 && n > -300);
  const extra = (label, fn, cls) => {
    const b = document.createElement('button');
    b.className = 'btn ' + (cls || '');
    b.textContent = label;
    b.addEventListener('click', fn);
    $('.row').appendChild(b);
    return b;
  };
  if (code === 'kein-https' && /^http:/i.test(httpUrl) && window.katti && window.katti.allowHttp) {
    extra('Trotzdem unsicher öffnen', () => window.katti.allowHttp(httpUrl, false));
    extra('Bei dieser Seite immer erlauben', () => window.katti.allowHttp(httpUrl, true));
  }
  if (code === 'gefahr' && window.katti && window.katti.allowDanger) {
    $('#home').className = 'btn primary';
    $('#home').textContent = 'Zurück in Sicherheit';
    const risk = extra('Ich kenne das Risiko – trotzdem öffnen', () => window.katti.allowDanger(url), 'small');
    risk.style.opacity = '0.6';
  }
  $('#retry').addEventListener('click', () => { if (canRetry) location.href = url; });
  $('#home').addEventListener('click', () => { location.href = 'katti://neuer-tab/'; });
})();
