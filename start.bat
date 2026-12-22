@echo off
title InvoIQ — Unified Server
cd /d "%~dp0"

where py >nul 2>nul
if %errorlevel%==0 (
    py -3 run.py %*
    goto :eof
)

where python >nul 2>nul
if %errorlevel%==0 (
    python run.py %*
    goto :eof
)

echo [ERROR] Python 3.10+ was not found on PATH.
echo Please install Python from https://www.python.org/downloads/ and check "Add Python to PATH".
pause
