@echo off
setlocal enabledelayedexpansion
title Pressing - Lancement

set "SCRIPT_DIR=%~dp0"
set "PROJECT_DIR=%SCRIPT_DIR%.."

if not exist "%PROJECT_DIR%\server\package.json" (
    set "PROJECT_DIR=C:\Users\HP\Documents\claudecode"
)

if not exist "%PROJECT_DIR%\server\package.json" (
    echo Impossible de trouver le projet Pressing.
    echo Attendu a cote de ce dossier "launcher", ou dans C:\Users\HP\Documents\claudecode
    pause
    exit /b 1
)

echo ============================================
echo   Pressing - demarrage de l'application
echo ============================================
echo.

rem --- Installer les dependances si besoin ---
if not exist "%PROJECT_DIR%\server\node_modules" (
    echo Installation des dependances serveur...
    pushd "%PROJECT_DIR%\server"
    call npm install || goto :error
    popd
)

if not exist "%PROJECT_DIR%\client\node_modules" (
    echo Installation des dependances client...
    pushd "%PROJECT_DIR%\client"
    call npm install || goto :error
    popd
)

rem --- Construire si besoin ---
if not exist "%PROJECT_DIR%\server\dist\index.js" (
    echo Construction du serveur...
    pushd "%PROJECT_DIR%\server"
    call npm run build || goto :error
    popd
)

if not exist "%PROJECT_DIR%\client\dist\index.html" (
    echo Construction du client...
    pushd "%PROJECT_DIR%\client"
    call npm run build || goto :error
    popd
)

rem --- Appliquer les migrations (sans danger, idempotent) ---
pushd "%PROJECT_DIR%\server"
call npx prisma migrate deploy
popd

rem --- Demarrer le serveur (fenetre separee, NODE_ENV force en production) ---
echo Demarrage du serveur...
start "Pressing - Serveur (ne pas fermer)" /min cmd /c "cd /d "%PROJECT_DIR%\server" && set NODE_ENV=production&& node dist\index.js"

rem --- Installer un raccourci sur le Bureau au premier lancement ---
rem (un "\" juste avant le guillemet fermant echapperait ce guillemet, d'ou le retrait)
set "SCRIPT_DIR_NOSLASH=%SCRIPT_DIR:~0,-1%"
powershell -NoProfile -ExecutionPolicy Bypass -File "%SCRIPT_DIR%install-shortcut.ps1" -ScriptDir "%SCRIPT_DIR_NOSLASH%"

rem --- Attendre que le serveur soit pret, puis ouvrir le navigateur ---
ping -n 4 127.0.0.1 >nul
start "" "http://localhost:4000"

echo.
echo L'application est lancee. Fermez la fenetre "Pressing - Serveur" pour l'arreter.
ping -n 5 127.0.0.1 >nul
exit /b 0

:error
echo.
echo Une erreur est survenue pendant le demarrage.
pause
exit /b 1
