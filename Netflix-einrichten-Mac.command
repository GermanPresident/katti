#!/bin/bash
cd "$(dirname "$0")" || exit 1
if ! command -v python3 >/dev/null 2>&1; then
  echo "  Python fehlt noch. Bitte installieren: https://www.python.org/downloads/"
  open "https://www.python.org/downloads/"
  read -r -p "  Enter zum Schließen …"
  exit 1
fi
fail() { echo ""; echo "  Da ist etwas schiefgegangen. Bitte die Meldungen oben an Claude schicken."; read -r; exit 1; }
echo "  Schritt 1/2: castLabs-Werkzeug installieren …"
python3 -m pip install --user --upgrade castlabs-evs || fail
echo ""
echo "  Schritt 2/2: castLabs-Konto (kostenlos)"
read -r -p "  Hast du schon ein castLabs-Konto? (j/n) " antwort
if [ "$antwort" = "j" ]; then
  python3 -m castlabs_evs.account reauth || fail
else
  python3 -m castlabs_evs.account signup || fail
fi
echo ""
echo "  Fertig! Ab jetzt bekommt Katti beim Bauen die Netflix-Signatur."
echo "  Für GitHub: Kontoname und Passwort als Secrets EVS_ACCOUNT_NAME und EVS_PASSWD eintragen."
read -r -p "  Enter zum Schließen …"
