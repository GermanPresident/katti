#!/bin/bash
cd "$(dirname "$0")" || exit 1
if ! command -v npm >/dev/null 2>&1; then
  echo ""
  echo "  Node.js fehlt noch. Bitte zuerst installieren: https://nodejs.org (Version „LTS“)"
  open "https://nodejs.org"
  read -r -p "  Enter zum Schließen …"
  exit 1
fi
if [ ! -d node_modules ]; then
  echo "  Lade die Bausteine für Katti herunter (nur beim ersten Mal, 1–3 Minuten) …"
  npm install || { echo "  Da ist etwas schiefgegangen. Bitte die Meldungen oben an Claude schicken."; read -r; exit 1; }
fi
if [ ! -d "vendor/tor/mac-$(uname -m | sed 's/x86_64/x64/')" ]; then
  echo "  Lade Tor für Tor-Tabs (nur beim ersten Mal) …"
  node .github/scripts/tor-holen.js mac "$(uname -m | sed 's/x86_64/x64/')"
fi
echo "  Katti startet …"
npm start
