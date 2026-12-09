# 🐱 Katti – dein eigener Browser

Katti ist ein eigener Desktop-Browser für Windows und Mac. Unter der Haube steckt Chromium wie in Edge, Opera und Chrome, genauer: die Fassung von castLabs mit eingebautem Kopierschutz-Modul (für Netflix & Co.). Alles drumherum ist neu: Design, Startseite, Suche, Werbeblocker und KI-Seitenleiste.

## Was Katti kann

- **Suchen direkt in der Adressleiste**, ohne Umweg über die Google-Seite.
- **Katti-Suche:** Standard ist **Google pur**, also Google-Treffer ohne KI-Übersicht, Shopping- und Video-Kästen. Auf jeder Ergebnisseite wiederholst du dieselbe Suche mit einem Klick bei **Brave** oder **Mojeek** (beide mit eigenem, von Google unabhängigem Index).
- **Kürzel:** `!b` Brave · `!s` Startpage · `!m` Mojeek · `!d` DuckDuckGo · `!yt` YouTube · `!w` Wikipedia · `!maps` Karte · `!gg` normales Google.
- **Werbeblocker** mit Zähler im Schild. Er nutzt dieselben Filterlisten wie uBlock Origin (uBlock-Filter, Badware, Privacy, Quick-Fixes) plus EasyList und EasyPrivacy, über den Ghostery-Adblocker.
- **Pop-up-Schutz:**
  - Werbe-Fenster und Werbe-Tabs blockiert Katti nach den Pop-up-Regeln aus uBlock Origin und EasyList.
  - Fenster, die ohne Klick aufgehen wollen, blockiert Katti immer.
  - Auf Seiten, die besonders nerven, gibt es den **strengen Schutz**. Dann öffnen sich nur noch Links, die du selbst anklickst, und die Seite kann dich nicht heimlich woandershin umleiten. Katti schlägt ihn von selbst vor, wenn eine Seite es mehrfach versucht. Ein- und ausschalten kannst du ihn über das Schild oder über den Hinweis „Pop-up blockiert“.
  - Im strengen Schutz können Formulare, die auf eine andere Seite schicken (z. B. Anmeldungen), hängen bleiben. Dann schalte ihn für diese Seite wieder aus.
  - uBlock Origin selbst läuft in Katti nicht. Die klassische Version gibt es im Chrome Web Store nicht mehr, und uBlock Origin Lite braucht eine Chrome-Schnittstelle (declarativeNetRequest), die Electron nicht hat.
- **YouTube-Spezialblocker:** entfernt die Werbung schon aus den Daten, bevor der Player sie sieht. Rutscht doch ein Spot durch, wird er stumm vorgespult und übersprungen. Werbekästen und der Hinweis „Werbeblocker nicht erlaubt“ werden ausgeblendet. An- und ausschalten über das Schild-Symbol. Startet ein angeklicktes Video nicht, drückt Katti nach ein paar Sekunden selbst auf Abspielen und lädt notfalls einmal neu.
- **Claude-Seitenleiste** rechts neben jeder Seite: Knopf „Claude“ oder `Strg+Umschalt+K`.
- **Seiten übersetzen** mit einem Klick auf **文A** in der Adressleiste (`Strg+Umschalt+U`). Die Übersetzung läuft auf deinem Rechner, mit derselben Technik wie in Firefox. Der Seitentext geht an niemanden. Pro Sprache lädt Katti einmalig ein Sprachpaket (ca. 20–40 MB) aus Mozillas öffentlichem Modell-Verzeichnis. Links und Knöpfe der Seite funktionieren danach weiter, nachgeladener Text wird mitübersetzt. Ein zweiter Klick zeigt wieder das Original. Mit Rechtsklick wählst du die Ausgangssprache von Hand oder öffnest die Seite in Google Translate.
- **Man sieht, welcher Tab Ton macht:** Spielt ein Tab etwas ab, hüpfen in ihm kleine orange Balken und oben am Tab leuchtet eine Linie. Ein Klick darauf schaltet ihn stumm. Spielt ein Tab im Hintergrund, zeigt die Leiste oben rechts, welcher es ist. Ein Klick führt hin, ein Klick auf den Lautsprecher macht ihn stumm. Im Tab-Menü gibt es zusätzlich „Alle anderen Tabs stummschalten“.
- **Verlauf** mit Suche, Tagesgruppen und „Zuletzt geschlossen“ (`Strg+H`, Mac `⌘Y`). Die Adressleiste ergänzt beim Tippen Seiten, die du oft besuchst.
- **Tabs bleiben im Gedächtnis:** Beim nächsten Start sind alle Tabs wieder da. Sie laden erst, wenn du sie anklickst. Tabs, die lange niemand angesehen hat, schlafen (💤) und sparen Speicher.
- **Katti gegen Tab-Chaos:** Das Katzen-Maskottchen oben zählt deine Tabs und wird bei zu vielen immer zerzauster. Dann schlägt Katti eine **Aufräumrunde** vor (`Strg+Umschalt+A`): Tab für Tab entscheidest du „Erledigt“, „In den Korb“ oder „Behalten“. Jeder erledigte Tab bringt ein 🐟-Leckerli, mit genug Leckerlis steigst du vom Kätzchen bis zur Legendären Katzenkönigin auf. Tabs für später kommen in den **Katzenkorb** statt offen zu bleiben. Das Tab-Limit und wann alte Tabs von selbst in den Korb wandern, stellst du in den Einstellungen ein.
- **Erweiterungen aus dem Chrome Web Store**, mit Knöpfen oben rechts in der Leiste. Empfehlungen wie SponsorBlock, Dark Reader oder Bitwarden findest du unter `katti://erweiterungen`.
- **Private Tabs** (`Strg+Umschalt+N`): kein Verlauf, eigene Cookies, nach dem Schließen ist alles weg.
- **Tor-Tabs** (`Alt+Umschalt+N`, Mac `⌥⌘N`): surfen über das Tor-Netzwerk. Tor ist eingebaut, du musst nichts installieren.
- **VPN/Proxy:** In den Einstellungen trägst du den SOCKS5- oder HTTP-Proxy deines VPN-Anbieters ein (z. B. Mullvad, Proton, NordVPN). „Meine IP prüfen“ zeigt, ob es wirkt.
- **DNS über HTTPS (DoH):** Webadressen werden verschlüsselt abgefragt statt im Klartext beim Router. Zur Wahl stehen Cloudflare, Quad9, Mullvad, AdGuard, dnsforge und Google, oder du trägst einen **eigenen DoH-Server** ein (z. B. NextDNS oder ein eigenes Pi-hole). Katti prüft den Server, bevor er benutzt wird. Mit „Nur verschlüsselt“ geht nie etwas unverschlüsselt raus, ohne weicht Katti im Notfall auf das Router-DNS aus.
- **Startseite** mit Begrüßung, Suche und Schnellzugriffen (Stern in der Adressleiste = `Strg+D`).
- **Netflix & Co.** mit castLabs-Signatur (siehe unten).
- **Automatische Updates**, wenn Katti über GitHub gebaut wird (siehe unten).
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

## Updates und Sicherheit

- **Weg A:** Montags früh prüft GitHub, ob castLabs eine neue Fassung mit Chromium-Sicherheits-Updates veröffentlicht hat. Wenn ja, wird Katti automatisch neu gebaut. Unter **Windows** lädt Katti das Update im Hintergrund und installiert es beim Beenden. Oben erscheint dazu „Update bereit – neu starten“. Auf dem **Mac** zeigt Katti einen Hinweis mit Download-Knopf, denn ganz automatisch geht das bei Apple nur mit einem kostenpflichtigen Entwickler-Zertifikat.
- castLabs veröffentlicht etwa einmal im Monat neue Fassungen, meist ein bis zwei Versionen hinter Chrome.
- Die Werbefilter aktualisieren sich wöchentlich von selbst.

## Tastenkürzel

| Kürzel (Mac: ⌘ statt Strg) | Funktion |
|---|---|
| `Strg+T` / `Strg+W` | Neuer Tab / Tab schließen |
| `Strg+Umschalt+T` | Geschlossenen Tab zurückholen |
| `Strg+L` oder `F6` | In die Adressleiste |
| `Strg+F` | Auf der Seite suchen |
| `Strg+D` | Seite zu Schnellzugriffen |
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

- **Kein eigener Passwort-Speicher** und **kein Sync**. Für Passwörter eignet sich die Erweiterung Bitwarden.
- **Erweiterungen:** Die meisten laufen, aber nicht jede Chrome-Schnittstelle gibt es in Katti. Wenn eine Erweiterung zickt, liegt es meist daran.
- **Kein eigenes VPN:** Katti nutzt den Proxy deines VPN-Anbieters oder Tor. Ein Konto bei einem VPN-Anbieter brauchst du dafür selbst. Der Proxy gilt nur für Katti, nicht für andere Programme.
- **Google-Anmeldung:** Katti meldet sich bei Google ehrlich mit seinem Namen. So verlangt es Google von Browsern, und das klappt mit aktuellem Electron in der Regel. Ob Google die Anmeldung zulässt, entscheidet am Ende aber Google.
- **YouTube** ändert seine Werbung ständig. Wenn der Spezialblocker mal nicht greift, kommt die Reparatur als normales Update. Hängt ein Video, notiert Katti das in `katti-youtube-protokoll.txt` (im selben Ordner wie die Einstellungen). Die Datei hilft bei der Fehlersuche.
- **Kein Standardbrowser:** Links aus anderen Programmen öffnen sich weiter im bisherigen Browser.

## Wo liegt was?

- `src/main.js`: das Herz (Fenster, Tabs, Menüs, Kürzel)
- `src/search.js`: Katti-Suche · `src/adblock.js`: Werbeblocker · `src/popups.js`: Pop-up-Schutz · `src/updater.js`: Updates
- `src/translate.js` + `src/translator/`: Übersetzen (Bergamot) · `src/history.js`: Verlauf · `src/tabcare.js`: Katzenkorb und Leckerlis · `src/network.js`: Proxy, DNS, privat & Tor · `src/extensions.js`: Erweiterungen
- `src/selftest.js`: Selbsttest, der bei jeder Änderung auf GitHub den echten Browser durchprobiert
- `src/ui/`: die Leiste oben · `src/pages/`: Startseite, Einstellungen, Fehlerseite
- `build/`: App-Symbole und die castLabs-Signatur-Schritte
- `.github/workflows/`: automatischer Bau und wöchentliche Sicherheitsupdates
- Deine Einstellungen, dein Verlauf (`katti-verlauf.json`) und dein Korb (`katti-korb.json`) liegen unter Windows in `%APPDATA%\Katti`, auf dem Mac in `~/Library/Application Support/Katti`.

## Lizenz

Katti steht unter der GPL-3.0 (wegen der eingebauten Erweiterungs-Unterstützung aus `electron-chrome-extensions`). Du darfst Katti frei nutzen, ändern und weitergeben. Wer eine veränderte Fassung weitergibt, muss den Quellcode mitliefern.

Viel Spaß beim Surfen! 🐾
