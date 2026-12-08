'use strict';
(() => {
  const katti = window.katti;
  const $ = (s) => document.querySelector(s);
  const ziel = new URLSearchParams(location.search).get('ziel') || '';
  let done = false;

  function show(st) {
    if (done || !st) return;
    $('#bar').style.width = (st.progress || 0) + '%';
    $('#pct').textContent = (st.progress || 0) + ' %';
    $('#retry').hidden = !(st.state === 'fehler' || st.state === 'aus');
    if (st.state === 'bereit') {
      done = true;
      $('#title').textContent = 'Verbunden über Tor 🧅';
      location.replace(ziel && /^https?:\/\//i.test(ziel) ? ziel : 'katti://neuer-tab/');
    } else if (st.state === 'fehlt') {
      $('#title').textContent = 'Tor ist nicht dabei';
      $('#text').textContent = 'Diese Katti-Version enthält Tor nicht. Die über GitHub gebaute Version bringt Tor mit.';
    } else if (st.state === 'fehler') {
      $('#title').textContent = 'Tor hat nicht geklappt';
      $('#text').textContent = st.error || 'Unbekannter Fehler.';
    }
  }

  async function poll() {
    if (done) return;
    try { show(await katti.torState()); } catch { /* weiter versuchen */ }
    setTimeout(poll, 500);
  }

  $('#retry').addEventListener('click', async () => { $('#retry').hidden = true; show(await katti.torStart()); });
  if (katti) { katti.torStart().then(show); poll(); }
})();
