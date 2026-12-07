@echo off
title Katti - Netflix-Signatur einrichten
cd /d "%~dp0"
set PY=
where py >nul 2>nul && set PY=py
if not defined PY (
  echo.
  echo  Python fehlt noch. Bitte installieren: https://www.python.org/downloads/
  echo  Wichtig: Beim Installieren den Haken bei "Add python.exe to PATH" setzen.
  echo  Danach dieses Fenster schliessen und die Datei nochmal doppelklicken.
  echo.
  start "" https://www.python.org/downloads/
  pause
  exit /b 1
)
echo  Schritt 1/2: castLabs-Werkzeug installieren ...
%PY% -m pip install --upgrade castlabs-evs
if errorlevel 1 goto fehler
echo.
echo  Schritt 2/2: castLabs-Konto ^(kostenlos^)
echo  Neues Konto: Du gibst E-Mail, Name, Firma ^(z. B. "privat"^), Kontoname und Passwort ein
echo  und bekommst einen Bestaetigungscode per E-Mail.
echo.
choice /c jn /m "  Hast du schon ein castLabs-Konto"
if errorlevel 2 (
  %PY% -m castlabs_evs.account signup
) else (
  %PY% -m castlabs_evs.account reauth
)
if errorlevel 1 goto fehler
echo.
echo  Fertig! Ab jetzt bekommt Katti beim Bauen die Netflix-Signatur:
echo   - Am PC: einfach "Katti-bauen-Windows.bat" doppelklicken.
echo   - Bei GitHub: Kontoname und Passwort als Secrets EVS_ACCOUNT_NAME und EVS_PASSWD eintragen.
echo.
pause
exit /b 0

:fehler
echo.
echo  Da ist etwas schiefgegangen. Bitte die Meldungen oben an Claude schicken.
pause
exit /b 1
