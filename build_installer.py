#!/usr/bin/env python3
"""
build_installer.py — bake the seal client into a single self-contained Windows
installer (`seal-install.bat`). Friends download that ONE file, run it, and get
a working `seal` command. The client source is embedded as base64 inside the bat
(after a ::PAYLOAD:: marker) and unpacked by PowerShell on their machine.

Usage:
    python build_installer.py --url https://your-server-url [--out dist/seal-install.bat]

Re-run it whenever seal/seal.py changes to refresh the shipped client.
"""
import argparse
import base64
import os
import textwrap

HERE = os.path.dirname(os.path.abspath(__file__))
CLIENT = os.path.join(HERE, "seal", "seal.py")

BAT_TEMPLATE = r"""@echo off
setlocal
title Seal installer
REM ============================================================================
REM  Self-contained Seal installer. The client is embedded below (base64).
REM  Server URL was baked in at build time.
REM ============================================================================
set "SERVER_URL=__SERVER_URL__"
set "DEST=%USERPROFILE%\.seal\bin"

echo(
echo   Installing seal ...
echo(

where python >nul 2>&1
if errorlevel 1 (
  echo   [!] Python is not installed or not on PATH.
  echo       Get it from https://python.org  ^(tick "Add Python to PATH" in the installer^),
  echo       then run this file again.
  echo(
  pause
  exit /b 1
)

if not exist "%DEST%" mkdir "%DEST%"

REM --- unpack the embedded client to %DEST%\seal.py --------------------------
powershell -NoProfile -Command "$f=Get-Content -Raw -LiteralPath '%~f0'; $b64=($f -split '::PAYLOAD::')[-1].Trim(); [IO.File]::WriteAllBytes((Join-Path $env:DEST 'seal.py'),[Convert]::FromBase64String($b64))"
if not exist "%DEST%\seal.py" (
  echo   [!] Failed to unpack the client. Aborting.
  pause
  exit /b 1
)

REM --- write the launcher ----------------------------------------------------
> "%DEST%\seal.cmd" echo @echo off
>>"%DEST%\seal.cmd" echo python "%%~dp0seal.py" %%*

REM --- add %DEST% to the user PATH (no clobber) ------------------------------
powershell -NoProfile -Command "$d=$env:DEST; $p=[Environment]::GetEnvironmentVariable('Path','User'); if($p -notlike ('*'+$d+'*')){[Environment]::SetEnvironmentVariable('Path',($p.TrimEnd(';')+';'+$d),'User'); Write-Host '  PATH updated.'} else {Write-Host '  PATH already set.'}"

REM --- point the client at the server ----------------------------------------
python "%DEST%\seal.py" config set-url "%SERVER_URL%" >nul

echo(
echo   Installed to %DEST%
echo   Server:      %SERVER_URL%
echo(
echo   One more step - sign in with your access key:
echo(
python "%DEST%\seal.py" login

echo(
echo   Done. Open a NEW terminal and type:  seal
echo(
pause
endlocal
goto :eof

::PAYLOAD::
__PAYLOAD__
"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", required=True, help="your server URL (baked into the installer)")
    ap.add_argument("--out", default=os.path.join(HERE, "dist", "seal-install.bat"))
    args = ap.parse_args()

    with open(CLIENT, "rb") as f:
        payload = base64.b64encode(f.read()).decode("ascii")
    wrapped = "\n".join(textwrap.wrap(payload, 120))

    bat = (BAT_TEMPLATE
           .replace("__SERVER_URL__", args.url)
           .replace("__PAYLOAD__", wrapped))
    # Windows batch wants CRLF line endings.
    bat = bat.replace("\r\n", "\n").replace("\n", "\r\n")

    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    with open(args.out, "w", newline="", encoding="ascii") as f:
        f.write(bat)

    kb = os.path.getsize(args.out) / 1024
    print(f"built {args.out}  ({kb:.0f} KB)  url={args.url}")


if __name__ == "__main__":
    main()
