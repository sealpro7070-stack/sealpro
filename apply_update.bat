@echo off
setlocal
title Oblivion Updater
color 0A

echo.
echo  ==========================================
echo    Oblivion  ^|  Applying Update
echo  ==========================================
echo.

:: Check new exe exists
if not exist "%~dp0dist\Oblivion.exe" (
    color 0C
    echo  ERROR: dist\Oblivion.exe not found.
    echo  Run rebuild_self() inside Oblivion first, then close Oblivion and run this.
    echo.
    pause
    exit /b 1
)

:: Wait until Oblivion.exe is no longer running
echo  Waiting for Oblivion to close...
:wait
tasklist /FI "IMAGENAME eq Oblivion.exe" 2>nul | find "Oblivion.exe" >nul
if not errorlevel 1 (
    timeout /t 2 /nobreak >nul
    goto wait
)

:: Backup old exe
if exist "%~dp0Oblivion.exe" (
    copy /Y "%~dp0Oblivion.exe" "%~dp0Oblivion.exe.bak" >nul
    echo  [OK] Backed up old exe to Oblivion.exe.bak
)

:: Apply new exe
copy /Y "%~dp0dist\Oblivion.exe" "%~dp0Oblivion.exe" >nul
echo  [OK] New Oblivion.exe applied.

:: Launch
echo  Launching Oblivion...
start "" "%~dp0Oblivion.exe"

echo.
echo  Update complete!
timeout /t 3 /nobreak >nul
exit /b 0
