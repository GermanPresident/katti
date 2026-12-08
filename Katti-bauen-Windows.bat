@echo off
title Katti - Installer bauen
cd /d "%~dp0"
where npm >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js fehlt noch. Bitte zuerst installieren: https://nodejs.org  ^(Version "LTS"^)
  echo.
  start "" https://nodejs.org
  pause
  exit /b 1
)
echo  Schritt 1/2: Bausteine laden ^(1-3 Minuten^) ...
call npm install
if errorlevel 1 goto fehler
echo  Tor fuer Tor-Tabs laden ...
call node .github\scripts\tor-holen.js win x64
if errorlevel 1 echo  Hinweis: Tor konnte nicht geladen werden - Katti geht trotzdem, nur ohne Tor-Tabs.
echo  Schritt 2/2: Katti-Installer bauen ^(2-5 Minuten^) ...
call npm run bauen-win
if errorlevel 1 goto fehler
echo.
echo  Fertig! Im Ordner "dist" liegt jetzt der Installer "Katti-Setup-...exe".
echo  Doppelklick darauf installiert Katti mit Desktop-Symbol.
echo.
start "" "%~dp0dist"
pause
exit /b 0

:fehler
echo.
echo  Da ist etwas schiefgegangen. Bitte die Meldungen oben an Claude schicken.
pause
exit /b 1
