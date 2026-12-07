@echo off
title Katti - Netflix-Signatur einrichten
cd /d "%~dp0"
set "PY="
where py >nul 2>nul && set "PY=py"
if not defined PY if exist "%LOCALAPPDATA%\Programs\Python\Launcher\py.exe" set "PY=%LOCALAPPDATA%\Programs\Python\Launcher\py.exe"
if not defined PY if exist "%WINDIR%\py.exe" set "PY=%WINDIR%\py.exe"
if not defined PY (
  echo  Python fehlt noch - ich installiere es jetzt automatisch ^(1-2 Minuten^) ...
  winget install -e --id Python.Python.3.12 --scope user --silent --accept-package-agreements --accept-source-agreements
  if exist "%LOCALAPPDATA%\Programs\Python\Launcher\py.exe" set "PY=%LOCALAPPDATA%\Programs\Python\Launcher\py.exe"
  if exist "%WINDIR%\py.exe" set "PY=%WINDIR%\py.exe"
)
if not defined PY (
  echo.
  echo  Python konnte nicht automatisch installiert werden.
  echo  Bitte von https://www.python.org/downloads/ installieren und dabei
  echo  den Haken bei "Add python.exe to PATH" setzen. Danach diese Datei nochmal starten.
  start "" https://www.python.org/downloads/
  pause
  exit /b 1
)
echo.
echo  Schritt 1/3: castLabs-Werkzeug installieren ...
"%PY%" -m pip install --upgrade castlabs-evs
if errorlevel 1 goto fehler
echo.
echo  Schritt 2/3: castLabs-Konto ^(kostenlos^)
echo  Neues Konto: Du gibst Kontoname, Passwort, E-Mail, Vor- und Nachname und eine
echo  Organisation ^(einfach "privat"^) ein und bekommst einen Code per E-Mail.
echo  WICHTIG: Kontoname und Passwort gut merken - die brauchst du gleich nochmal.
echo.
choice /c jn /m "  Hast du schon ein castLabs-Konto"
if errorlevel 2 (
  "%PY%" -m castlabs_evs.account signup
) else (
  "%PY%" -m castlabs_evs.account reauth
)
if errorlevel 1 goto fehler
echo.
echo  Schritt 3/3: Kontoname und Passwort bei GitHub hinterlegen
echo  Gleich oeffnet sich GitHub. Dort zweimal auf "New repository secret" klicken:
echo     Name: EVS_ACCOUNT_NAME   Secret: dein castLabs-Kontoname
echo     Name: EVS_PASSWD         Secret: dein castLabs-Passwort
echo  Danach Claude Bescheid sagen - dann kommt Katti mit Netflix als Update.
echo.
pause
start "" https://github.com/GermanPresident/katti/settings/secrets/actions
exit /b 0

:fehler
echo.
echo  Da ist etwas schiefgegangen. Bitte die Meldungen oben an Claude schicken.
pause
exit /b 1
