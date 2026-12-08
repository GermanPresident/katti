@echo off
title Katti - Testlauf
cd /d "%~dp0"
where npm >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js fehlt noch. Bitte zuerst installieren: https://nodejs.org  ^(Version "LTS"^)
  echo  Danach dieses Fenster schliessen und die Datei nochmal doppelklicken.
  echo.
  start "" https://nodejs.org
  pause
  exit /b 1
)
if not exist node_modules (
  echo  Lade die Bausteine fuer Katti herunter ^(nur beim ersten Mal, 1-3 Minuten^) ...
  call npm install
  if errorlevel 1 goto fehler
)
if not exist vendor\tor\win-x64 (
  echo  Lade Tor fuer Tor-Tabs ^(nur beim ersten Mal^) ...
  call node .github\scripts\tor-holen.js win x64
)
echo  Katti startet ...
call npm start
exit /b 0

:fehler
echo.
echo  Da ist etwas schiefgegangen. Bitte die Meldungen oben an Claude schicken.
pause
exit /b 1
