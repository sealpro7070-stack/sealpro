@echo off
title Oblivion Updater
echo Waiting for Oblivion to close...
:wait
tasklist /FI "PID eq 18652" 2>nul | find "18652" >nul
if not errorlevel 1 (timeout /t 1 /nobreak >nul && goto wait)
echo Applying update...
copy /Y "C:\Users\vaske\Desktop\Oblivion\dist\Oblivion.exe" "C:\Users\vaske\Desktop\Oblivion\Oblivion.exe"
echo Launching Oblivion...
start "" "C:\Users\vaske\Desktop\Oblivion\Oblivion.exe"
del "%~f0"
