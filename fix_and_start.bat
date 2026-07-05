@echo off
setlocal
title Oblivion - Fix and Start (source mode)
color 0E

echo.
echo  ==========================================
echo    Oblivion  ^|  Fix stale instance + start
echo  ==========================================
echo.
echo  [1/3] Killing any stale Oblivion.exe processes...
taskkill /F /IM Oblivion.exe >nul 2>&1
if "%errorlevel%"=="0" (
    echo        Stale Oblivion.exe processes terminated.
) else (
    echo        No running Oblivion.exe found ^(nothing to kill^).
)

echo  [2/3] Waiting for port 8000 and the single-instance lock to free...
set /a _tries=0
:waitloop
set /a _tries+=1
timeout /t 1 /nobreak >nul
netstat -ano | findstr /C:":8000 " | findstr /C:"LISTENING" >nul 2>&1
if "%errorlevel%"=="0" (
    if %_tries% lss 15 goto waitloop
    echo        WARNING: port 8000 still busy after 15s, continuing anyway.
) else (
    echo        Port 8000 is free.
)

echo  [3/3] Launching Oblivion from source...
echo.
call "%~dp0start.bat"
