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
  if (vpnState === 'verbindet') {
    title = 'Das VPN verbindet noch';
    text = 'Solange der VPN-Tunnel nicht steht, lässt Katti nichts ins Internet (Not-Aus). Die Seite lädt gleich von selbst.';
  } else if (vpnState === 'fehler') {
    title = 'VPN nicht verbunden – Not-Aus aktiv';
    text = 'Katti lässt ohne VPN nichts ins Internet, damit deine echte Adresse nicht sichtbar wird. Wähl oben beim VPN-Knopf einen anderen Server oder schalte das VPN aus.';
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

  const canRetry = /^(https?|file):\/\//i.test(url);
  $('#retry').hidden = !canRetry || (n <= -200 && n > -300);
  $('#retry').addEventListener('click', () => { if (canRetry) location.href = url; });
  $('#home').addEventListener('click', () => { location.href = 'katti://neuer-tab/'; });
})();
