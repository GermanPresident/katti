# 🐱 Katti – dein eigener Browser

Katti ist ein eigener Desktop-Browser für Windows und Mac. Unter der Haube steckt Chromium wie in Edge, Opera und Chrome, genauer: die Fassung von castLabs mit eingebautem Kopierschutz-Modul (für Netflix & Co.). Alles drumherum ist neu: Design, Startseite, Suche, Werbeblocker und KI-Seitenleiste.

## Was Katti kann

- **Suchen direkt in der Adressleiste**, ohne Umweg über die Google-Seite.
- **Katti-Suche:** Standard ist **Google pur**, also Google-Treffer ohne KI-Übersicht, Shopping- und Video-Kästen. Auf jeder Ergebnisseite wiederholst du dieselbe Suche mit einem Klick bei **Brave** oder **Mojeek** (beide mit eigenem, von Google unabhängigem Index).
- **Kürzel:** `!b` Brave · `!s` Startpage · `!m` Mojeek · `!d` DuckDuckGo · `!yt` YouTube · `!w` Wikipedia · `!maps` Karte · `!gg` normales Google.
- **Werbeblocker** mit Zähler am Katzen-Schild. Ein Klick auf das Schild schaltet ihn sofort aus oder ein, der Pfeil daneben zeigt mehr, zum Beispiel „Auf dieser Seite Werbung erlauben“. Er nutzt dieselben Filterlisten wie uBlock Origin (uBlock-Filter, Badware, Privacy, Quick-Fixes) plus EasyList und EasyPrivacy, über den Ghostery-Adblocker.
- **Pop-up-Schutz:**
  - Werbe-Fenster und Werbe-Tabs blockiert Katti nach den Pop-up-Regeln aus uBlock Origin und EasyList.
  - Fenster, die ohne Klick aufgehen wollen, blockiert Katti immer.
  - Auf Seiten, die besonders nerven, gibt es den **strengen Schutz**. Dann öffnen sich nur noch Links, die du selbst anklickst, und die Seite kann dich nicht heimlich woandershin umleiten. Katti schlägt ihn von selbst vor, wenn eine Seite es mehrfach versucht. Ein- und ausschalten kannst du ihn über das Schild oder über den Hinweis „Pop-up blockiert“.
  - Im strengen Schutz können Formulare, die auf eine andere Seite schicken (z. B. Anmeldungen), hängen bleiben. Dann schalte ihn für diese Seite wieder aus.
  - uBlock Origin selbst läuft in Katti nicht. Die klassische Version gibt es im Chrome Web Store nicht mehr, und uBlock Origin Lite braucht eine Chrome-Schnittstelle (declarativeNetRequest), die Electron nicht hat.
- **YouTube-Spezialblocker:** entfernt die Werbung schon aus den Daten, bevor der Player sie sieht. Rutscht doch ein Spot durch, wird er stumm vorgespult und übersprungen. Werbekästen und der Hinweis „Werbeblocker nicht erlaubt“ werden ausgeblendet. An- und ausschalten über das Schild-Symbol. Startet ein angeklicktes Video nicht, drückt Katti nach ein paar Sekunden selbst auf Abspielen und lädt notfalls einmal neu.
- **Claude-Seitenleiste** rechts neben jeder Seite: Knopf „Claude“ oder `Strg+Umschalt+K`.
- **Seiten übersetzen** mit einem Klick auf **Übersetzen** neben der Adressleiste (`Strg+Umschalt+U`). Die Übersetzung läuft auf deinem Rechner, mit derselben Technik wie in Firefox. Der Seitentext geht an niemanden. Pro Sprache lädt Katti einmalig ein Sprachpaket (ca. 20–40 MB) aus Mozillas öffentlichem Modell-Verzeichnis. Links und Knöpfe der Seite funktionieren danach weiter, nachgeladener Text wird mitübersetzt. Ein zweiter Klick zeigt wieder das Original. Mit Rechtsklick wählst du die Ausgangssprache von Hand oder öffnest die Seite in Google Translate.
- **Man sieht, welcher Tab Ton macht:** Spielt ein Tab etwas ab, hüpfen in ihm kleine orange Balken und oben am Tab leuchtet eine Linie. Ein Klick darauf schaltet ihn stumm. Spielt ein Tab im Hintergrund, zeigt die Leiste oben rechts, welcher es ist. Ein Klick führt hin, ein Klick auf den Lautsprecher macht ihn stumm. Im Tab-Menü gibt es zusätzlich „Alle anderen Tabs stummschalten“.
- **Verlauf** mit Suche, Tagesgruppen und „Zuletzt geschlossen“ (`Strg+H`, Mac `⌘Y`). Die Adressleiste ergänzt beim Tippen Seiten, die du oft besuchst.
- **Ablenkungs-Stopp:** Die schlafende Katze in der Leiste macht YouTube ruhig, nach dem Vorbild der Erweiterung Unhook: keine Vorschläge, keine Shorts, leere Startseite, kein Autoplay, auf Wunsch auch keine Kommentare. Rechtsklick auf das Symbol wählt aus, was verschwindet.
- **Download-Stopp:** Ist die Pfote in der Leiste an, hält Katti jede Datei an, die eine Seite laden will, und fragt erst. Bei Programmen warnt sie extra. Bis du zustimmst, liegt die Datei unter harmlosem Namen beiseite, nicht im Downloads-Ordner. Alle Downloads mit Pause, Abbrechen und „Im Ordner zeigen“ stehen unter `katti://downloads` (`Strg+J`).
- **Tab-Details:** Maus kurz auf einen Tab halten, dann zeigt Katti Titel, Adresse, Speicherverbrauch und ein Vorschaubild. Tabs lassen sich mit der Maus verschieben und per Rechtsklick **anheften**.
- **Vorschläge beim Tippen:** offene Tabs, Lesezeichen und besuchte Seiten, mit Pfeiltasten und Enter wählbar. Alles kommt vom eigenen Rechner. In privaten Tabs gibt es keine.
- **Rechtsklick überall:** Kopieren, Ausschneiden, Einfügen (auch ohne Formatierung), Markiertes suchen, übersetzen oder vorlesen, Link- und Bild-Funktionen, Bildschirmfoto (Ausschnitt oder ganze Seite), Seite als PDF speichern, Quelltext.
- **Kattis Stimme:** leises Miauen und Schnurren bei wenigen Klicks. Läuft Musik oder ein Video, bleibt sie still. Lautstärke und Aus-Schalter: Rechtsklick auf die Katze oder Einstellungen → „Kattis Stimme“.
- **Tabs bleiben im Gedächtnis:** Beim nächsten Start sind alle Tabs wieder da. Sie laden erst, wenn du sie anklickst. Tabs, die lange niemand angesehen hat, schlafen (💤) und sparen Speicher.
- **Katti gegen Tab-Chaos:** Das Katzen-Maskottchen oben zählt deine Tabs und wird bei zu vielen immer zerzauster. Dann schlägt Katti eine **Aufräumrunde** vor (`Strg+Umschalt+A`): Tab für Tab entscheidest du „Erledigt“, „In den Korb“ oder „Behalten“. Jeder erledigte Tab bringt ein 🐟-Leckerli, mit genug Leckerlis steigst du vom Kätzchen bis zur Legendären Katzenkönigin auf. Tabs für später kommen in den **Katzenkorb** statt offen zu bleiben. Das Tab-Limit und wann alte Tabs von selbst in den Korb wandern, stellst du in den Einstellungen ein.
- **Erweiterungen aus dem Chrome Web Store**, mit Knöpfen oben rechts in der Leiste. Empfehlungen wie SponsorBlock, Dark Reader oder Bitwarden findest du unter `katti://erweiterungen`.
- **Private Tabs** (`Strg+Umschalt+N`): kein Verlauf, eigene Cookies, nach dem Schließen ist alles weg.
- **Tor-Tabs** (`Alt+Umschalt+N`, Mac `⌥⌘N`): surfen über das Tor-Netzwerk. Tor ist eingebaut, du musst nichts installieren.
- **Katti-VPN mit Länder-Auswahl:** Der VPN-Knopf oben hat zwei Hälften. Links schaltest du mit einem Klick ein und aus, rechts auf der Flagge wählst du das Land (`Alt+V`, dann tippen und Enter). Es gibt zwei Arten von Ländern:
  - **Schnell:** mit WireGuard-Dateien deines VPN-Anbieters (z. B. Proton VPN, auch kostenlos, oder Mullvad), am besten eine pro Land. Lädst du so eine Datei in Katti herunter, bietet Katti an, sie gleich zu übernehmen. Das Land erkennt Katti selbst. Die Schlüssel liegen verschlüsselt auf deinem Rechner.
  - **Ohne Konto:** geht sofort, läuft aber über das Tor-Netz und ist langsamer. Google, YouTube, Banken und Shops fragen dabei öfter nach. Für Seiten, auf denen du angemeldet bist, nimm lieber ein schnelles Land.
  - **Not-Aus:** Fällt die Verbindung aus, geht **gar nichts** mehr raus, bis sie wieder steht. Katti verbindet sich von selbst neu. WebRTC (Video-Anrufe) verrät bei eingeschaltetem VPN deine echte IP nicht.
- **Proxy:** Alternativ trägst du in den Einstellungen einen SOCKS5- oder HTTP-Proxy ein. „Meine IP prüfen“ zeigt, ob es wirkt.
- **Nur HTTPS:** Katti öffnet Seiten immer verschlüsselt. Kann eine Seite kein https, fragt Katti nach, bevor sie unverschlüsselt lädt (einmal oder für diese Seite immer).
- **Warnung vor gefährlichen Seiten:** Seiten mit Schadsoftware oder Betrug (Listen „URLhaus“ und „Phishing Filter“ des malware-filter-Projekts, täglich aktualisiert) stoppt Katti mit einer roten Warnseite.
- **Cookie-Banner weg:** Die meisten „Cookies akzeptieren?“-Fenster blendet Katti aus (Listen EasyList Cookie und uBlock Annoyances). Abschaltbar in den Einstellungen unter Werbeblocker.
- **Lesezeichen** mit Ordnern und Suche (`Strg+D` setzt den Stern, `Strg+Umschalt+O` öffnet sie). **Umzug in einem Klick:** Lesezeichen und auf Wunsch den Verlauf aus Opera, Opera GX, Edge, Chrome, Brave oder Vivaldi übernehmen.
- **Bild im Bild** (`Alt+P`): das laufende Video schwebt in einem kleinen Fenster über allem.
- **Als Standardbrowser festlegen:** Einstellungen → „Katti als Hauptbrowser“. Dann öffnen sich Links aus anderen Programmen, HTML- und PDF-Dateien in Katti.
- **DNS über HTTPS (DoH):** Webadressen werden verschlüsselt abgefragt statt im Klartext beim Router. Zur Wahl stehen Cloudflare, Quad9, Mullvad, AdGuard, dnsforge und Google, oder du trägst einen **eigenen DoH-Server** ein (z. B. NextDNS oder ein eigenes Pi-hole). Katti prüft den Server, bevor er benutzt wird. Mit „Nur verschlüsselt“ geht nie etwas unverschlüsselt raus, ohne weicht Katti im Notfall auf das Router-DNS aus.
- **Startseite** mit Begrüßung, Suche und Schnellzugriffen.
- **Netflix & Co.** mit castLabs-Signatur (siehe unten).
- **Updates**, wenn Katti über GitHub gebaut wird (siehe unten). Katti fragt vorher und zeigt die Installation.
- Dunkles Katzen-Design, Tabs wie in Chrome, Suche auf der Seite, Zoom, Downloads, Rechtschreibprüfung.
- Mikrofon, Kamera und Standort gibt es nur, wenn du zustimmst.

---

## Weg A (empfohlen): Fertige App über GitHub

GitHub baut Katti kostenlos in der Cloud für Windows und Mac. Du lädst nur noch den Installer herunter: Doppelklick, und Katti liegt auf dem Desktop. Jede Woche schaut GitHub nach neuen Sicherheits-Updates für Chromium, baut Katti neu, und deine installierte App aktualisiert sich selbst.

**Einmalig einrichten (ca. 10 Minuten):**

1. Kostenloses Konto auf <https://github.com> anlegen (falls noch keins).
2. Neues Repository anlegen: Name `katti`, Sichtbarkeit **Public**. Das ist nötig, damit die App ihre Updates ohne Passwort findet, und GitHub baut öffentliche Projekte kostenlos.
3. Den Inhalt dieses Ordners hochladen (alles, auch den Ordner `.github`). Oder: GitHub in Claude verbinden, dann lädt Claude das für dich hoch.
4. Optional für Netflix: siehe unten, „Netflix“.
5. Auf GitHub unter **Actions → Katti bauen → Run workflow** den ersten Bau starten (dauert ca. 15 Minuten).
6. Unter **Releases** liegt dann `Katti-Setup-….exe` (Windows) bzw. `Katti-…-arm64.dmg` (Mac mit Apple-Chip) / `Katti-…-x64.dmg` (Intel-Mac).

**Windows:** Beim ersten Öffnen kann Windows warnen („Der Computer wurde durch Windows geschützt“), weil Katti kein gekauftes Zertifikat hat. Klick auf **Weitere Informationen → Trotzdem ausführen**.
**Mac:** Beim ersten Öffnen Rechtsklick auf Katti → **Öffnen**.

## Weg B: Selbst am eigenen Computer bauen

Braucht einmalig **Node.js** (<https://nodejs.org>, Version „LTS“).

- **Windows:** `Katti-testen-Windows.bat` doppelklicken zum Ausprobieren. `Katti-bauen-Windows.bat` baut den Installer (`dist\Katti-Setup-….exe`) mit Desktop-Symbol.
- **Mac:** Rechtsklick auf `Katti-testen-Mac.command` bzw. `Katti-bauen-Mac.command` → **Öffnen**.

Selbst gebaute Versionen aktualisieren sich nicht automatisch. Hier also alle 4–6 Wochen neu bauen.

---

## Netflix

Netflix, Disney+, Amazon Prime & Co. schützen ihre Videos mit dem Kopierschutz **Widevine** von Google. Katti nutzt deshalb die Electron-Fassung von **castLabs**, einem offiziellen Widevine-Partner. Damit Netflix Katti vertraut, braucht jeder Bau zusätzlich eine **VMP-Signatur**. Die gibt castLabs kostenlos, aber nur mit eigenem Konto.

1. `Netflix-einrichten-Windows.bat` doppelklicken (Mac: Rechtsklick auf `Netflix-einrichten-Mac.command` → Öffnen). Das Skript installiert bei Bedarf das castLabs-Werkzeug (braucht Python von <https://www.python.org>) und legt dein kostenloses Konto an. Du bekommst einen Bestätigungscode per E-Mail.
2. **Weg A (GitHub):** Im Repository unter **Settings → Secrets and variables → Actions** zwei Secrets anlegen: `EVS_ACCOUNT_NAME` (dein castLabs-Kontoname) und `EVS_PASSWD` (dein Passwort).
   **Weg B (eigener PC):** Nichts weiter, beim nächsten Bau wird automatisch signiert.

Gut zu wissen: Netflix entscheidet selbst über die Qualität. In Browsern dieser Art gibt es meist nur geringere Auflösung (oft SD bis 720p), Full HD und 4K bleiben Chrome, Edge und den offiziellen Apps vorbehalten.

## VPN einrichten (Beispiel: Proton VPN, kostenlos)

1. Bei Proton VPN ein kostenloses Konto anlegen und auf `account.protonvpn.com` anmelden.
2. Links **Downloads** → **WireGuard configuration**: Plattform egal (z. B. „Router“ oder „Windows“), ein Land wählen und **Create**, dann die `.conf`-Datei herunterladen.
3. Oben fragt Katti: „VPN-Datei erkannt … aufnehmen?“ Auf **Hinzufügen** klicken, dann auf das Land. Hast du die Datei woanders heruntergeladen, nimm in der Länder-Auswahl **VPN-Datei hinzufügen** (gern mehrere auf einmal).
4. Der Knopf oben wird grün und zeigt die Flagge. Für weitere Länder erstellst du bei Proton weitere Dateien.

Jeder andere Anbieter mit WireGuard-Dateien klappt genauso (Mullvad, IVPN, AirVPN, die eigene FRITZ!Box …).

## Updates und Sicherheit

- **Weg A:** Montags früh prüft GitHub, ob castLabs eine neue Fassung mit Chromium-Sicherheits-Updates veröffentlicht hat. Wenn ja, wird Katti automatisch neu gebaut. Unter **Windows** lädt Katti das Update im Hintergrund. Installiert wird es erst, wenn du oben auf „Update bereit – installieren“ klickst, und zwar sichtbar mit dem normalen Installationsfenster. (Bis Version 1.5 lief das unsichtbar beim Beenden. Hat ein Virenscanner das abgebrochen, war Katti danach weg. Dann hilft: `Win+R` → `%LOCALAPPDATA%\katti-updater\pending` öffnen und den Installer dort starten.) Auf dem **Mac** zeigt Katti einen Hinweis mit Download-Knopf, denn ganz automatisch geht das bei Apple nur mit einem kostenpflichtigen Entwickler-Zertifikat.
- castLabs veröffentlicht etwa einmal im Monat neue Fassungen, meist ein bis zwei Versionen hinter Chrome.
- Die Werbefilter aktualisieren sich wöchentlich von selbst.

## Tastenkürzel

| Kürzel (Mac: ⌘ statt Strg) | Funktion |
|---|---|
| `Strg+T` / `Strg+W` | Neuer Tab / Tab schließen |
| `Strg+Umschalt+T` | Geschlossenen Tab zurückholen |
| `Strg+L` oder `F6` | In die Adressleiste |
| `Strg+F` | Auf der Seite suchen |
| `Strg+D` | Lesezeichen setzen / entfernen |
| `Strg+Umschalt+O` | Lesezeichen öffnen |
| `Alt+P` | Video als Bild im Bild |
| `Alt+V` | VPN-Land wählen |
| `Strg+J` (Mac: `⌥⌘L`) | Downloads |
| `Strg+Umschalt+S` | Bildschirmfoto kopieren |
| `Strg+Umschalt+K` | Claude-Seitenleiste |
| `Strg+H` (Mac: `⌘Y`) | Verlauf |
| `Strg+Umschalt+N` | Privater Tab |
| `Alt+Umschalt+N` (Mac: `⌥⌘N`) | Tor-Tab |
| `Strg+Umschalt+A` | Aufräumrunde mit Katti |
| `Strg+Umschalt+U` | Seite übersetzen / Original |
| `Strg+Tab` / `Strg+1…9` | Tabs wechseln |
| `Strg + / − / 0` | Zoom |
| `Alt+←` / `Alt+→` (Mac: `⌘[` / `⌘]`) | Zurück / Vorwärts |
| `F5`, `F11`, `F12` | Neu laden, Vollbild, Entwicklertools |

## Was Katti (noch) nicht kann

- **Kein eigener Passwort-Speicher** und **kein Sync** zwischen Geräten. Für Passwörter eignet sich die Erweiterung Bitwarden.
- **Nicht signiert:** Katti hat (noch) kein Code-Signatur-Zertifikat. Darum warnt Windows SmartScreen beim ersten Download, und manche Virenscanner (z. B. Bitdefender) sind misstrauisch.
- **Erweiterungen:** Die meisten laufen, aber nicht jede Chrome-Schnittstelle gibt es in Katti. Wenn eine Erweiterung zickt, liegt es meist daran.
- **Für schnelle VPN-Länder brauchst du ein eigenes Konto:** Katti bringt den Tunnel mit, die Server kommen von deinem Anbieter (Proton VPN Free reicht). Ohne Konto geht es nur über Tor, also langsamer. Das VPN gilt nur für Katti, nicht für andere Programme. Für echte Anonymität nimm einen Tor-Tab, ein VPN versteckt nur deine IP.
- **Google-Anmeldung:** Katti meldet sich bei Google ehrlich mit seinem Namen. So verlangt es Google von Browsern, und das klappt mit aktuellem Electron in der Regel. Ob Google die Anmeldung zulässt, entscheidet am Ende aber Google.
- **YouTube** ändert seine Werbung ständig. Wenn der Spezialblocker mal nicht greift, kommt die Reparatur als normales Update. Hängt ein Video, notiert Katti das in `katti-youtube-protokoll.txt` (im selben Ordner wie die Einstellungen). Die Datei hilft bei der Fehlersuche.

## Wo liegt was?

- `src/main.js`: das Herz (Fenster, Tabs, Menüs, Kürzel)
- `src/search.js`: Katti-Suche · `src/adblock.js`: Werbeblocker · `src/popups.js`: Pop-up-Schutz · `src/updater.js`: Updates
- `src/vpn.js`: Katti-VPN (WireGuard über wireproxy) · `src/torland.js`: Länder ohne Konto (über Tor) · `src/laender.js`: Ländernamen und Erkennung · `src/ui/vpn.*`: Länder-Auswahl · `src/shield.js`: Nur-HTTPS und Gefahrenliste · `src/bookmarks.js`: Lesezeichen und Umzug · `src/defaultbrowser.js`: Standardbrowser
- `src/translate.js` + `src/translator/`: Übersetzen (Bergamot) · `src/downloads.js`: Downloads und Download-Stopp · `src/ui/karte.*`: Tab-Karte und Vorschläge · `src/history.js`: Verlauf · `src/tabcare.js`: Katzenkorb und Leckerlis · `src/network.js`: Proxy, DNS, privat & Tor · `src/extensions.js`: Erweiterungen
- `src/selftest.js`: Selbsttest, der bei jeder Änderung auf GitHub den echten Browser durchprobiert
- `src/ui/`: die Leiste oben · `src/pages/`: Startseite, Einstellungen, Fehlerseite
- `build/`: App-Symbole und die castLabs-Signatur-Schritte
- `.github/workflows/`: automatischer Bau und wöchentliche Sicherheitsupdates
- Deine Einstellungen, dein Verlauf (`katti-verlauf.json`), deine Lesezeichen (`katti-lesezeichen.json`) und dein Korb (`katti-korb.json`) liegen unter Windows in `%APPDATA%\Katti`, auf dem Mac in `~/Library/Application Support/Katti`.

## Lizenz

Katti steht unter der GPL-3.0 (wegen der eingebauten Erweiterungs-Unterstützung aus `electron-chrome-extensions`). Du darfst Katti frei nutzen, ändern und weitergeben. Wer eine veränderte Fassung weitergibt, muss den Quellcode mitliefern. Der eingebaute VPN-Baustein ist [wireproxy](https://github.com/whyvl/wireproxy) (ISC-Lizenz), gebaut aus dem Quellcode. Die Flaggen stammen aus [flag-icons](https://github.com/lipis/flag-icons) (MIT-Lizenz). Das Miauen ist eine bearbeitete Aufnahme aus dem Spiel [Brain Party](https://launchpad.net/brainparty) von Paul Hudson (GPL-3.0 oder neuer), das Schnurren ist berechnet.

Viel Spaß beim Surfen! 🐾
