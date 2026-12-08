#!/bin/bash
cd "$(dirname "$0")" || exit 1
if ! command -v npm >/dev/null 2>&1; then
  echo ""
  echo "  Node.js fehlt noch. Bitte zuerst installieren: https://nodejs.org (Version „LTS“)"
  open "https://nodejs.org"
  read -r -p "  Enter zum Schließen …"
  exit 1
fi
fail() { echo ""; echo "  Da ist etwas schiefgegangen. Bitte die Meldungen oben an Claude schicken."; read -r; exit 1; }
echo "  Schritt 1/2: Bausteine laden (1–3 Minuten) …"
npm install || fail
echo "  Tor für Tor-Tabs laden …"
node .github/scripts/tor-holen.js mac x64 arm64 || echo "  Hinweis: Tor konnte nicht geladen werden – Katti geht trotzdem, nur ohne Tor-Tabs."
echo "  Schritt 2/2: Katti-App bauen (2–5 Minuten) …"
npm run bauen-mac || fail
echo ""
echo "  Fertig! Im Ordner „dist“ liegt jetzt eine .dmg-Datei."
echo "  Öffnen und Katti in den Programme-Ordner ziehen."
open dist
read -r -p "  Enter zum Schließen …"
