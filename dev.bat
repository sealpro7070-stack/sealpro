@echo off
setlocal EnableDelayedExpansion
cd /d "%~dp0"
title Oblivion dev launcher
color 0B

echo.
echo   ============================================
echo     Oblivion  ^|  DEV  (backend + frontend)
echo   ============================================
echo.

REM --- 1) locate the venv python -------------------------------------------
if not exist ".venv\Scripts\python.exe" (
  color 0C
  echo   [!] No .venv found. Run setup.bat first.
  echo.
  pause
  exit /b 1
)
set "PY=%~dp0.venv\Scripts\python.exe"

REM --- 2) load provider key / env from secrets.bat (optional) ---------------
if exist "secrets.bat" (
  call secrets.bat
  echo   [+] loaded secrets.bat
) else (
  echo   [i] no secrets.bat ^(fine if the backend doesn't need a provider key^)
)

REM --- 3) config -----------------------------------------------------------
set "HOST=127.0.0.1"
set "PORT=8000"

REM --- 4) mint a first key if the keyring is empty -------------------------
"%PY%" -c "from worker import apikeys as a; n=a.count_active(); r=(a.create('me') if n==0 else None); print('  NEW KEY (copy it): '+r['key']) if r else print('  keys: '+str(n)+' active')"

REM --- 5) start the BACKEND (hot-reload) in its own window ------------------
echo   [+] starting backend  -> http://%HOST%:%PORT%
start "oblivion-backend" /d "%~dp0" cmd /k ""%PY%" -m uvicorn backend.main:app --host %HOST% --port %PORT% --reload"

REM --- 6) start the FRONTEND (vite dev) in its own window -------------------
where npm >nul 2>nul
if errorlevel 1 (
  color 0E
  echo   [!] npm not on PATH - skipping frontend. Install Node.js to run vite.
) else (
  if not exist "frontend\node_modules" (
    echo   [i] installing frontend deps first run ^(npm install^)...
    pushd frontend & call npm install & popd
  )
  echo   [+] starting frontend -> http://%HOST%:5173
  start "oblivion-frontend" /d "%~dp0frontend" cmd /k "npm run dev"
)

REM --- 7) wait until vite actually answers, THEN open the UI ----------------
REM     (opening too early makes the browser cache a 404 for the dev URL)
echo   [i] waiting for frontend to come up on :5173 ...
set "READY="
for /L %%i in (1,1,40) do (
  if not defined READY (
    "%PY%" -c "import urllib.request,sys;sys.exit(0 if urllib.request.urlopen('http://%HOST%:5173/',timeout=2).status==200 else 1)" 2>nul && set "READY=1"
    if not defined READY ping -n 2 127.0.0.1 >nul
  )
)
if defined READY (
  echo   [+] frontend is live - opening browser
  start "" "http://%HOST%:5173"
) else (
  echo   [!] frontend didn't answer in time - check the oblivion-frontend window,
  echo       then open http://%HOST%:5173 yourself once it's ready.
)

echo.
echo   Two windows are now running:
echo     - oblivion-backend   (uvicorn, auto-reloads on save)
echo     - oblivion-frontend  (vite, hot module reload)
echo   Close either window to stop that service.
echo.
echo   Manage keys:  curl -X POST http://%HOST%:%PORT%/v1/keys -d "{\"name\":\"bob\",\"token_limit\":100000}"
echo.
echo   This launcher window can be closed - the two dev windows keep running.
echo.
pause
endlocal
