@echo off
setlocal EnableExtensions
cd /d "%~dp0"

title Image Prompt Studio (dev)
set "DEV_PORT=5282"

if not exist "%~dp0package.json" (
  echo [ERROR] package.json not found.
  echo Run this bat from the Image Prompt Studio folder.
  pause
  exit /b 1
)

if not exist "%~dp0node_modules\" (
  echo Installing dependencies...
  call npm.cmd install
  if errorlevel 1 goto :error
)

if not exist "%~dp0node_modules\electron\dist\electron.exe" (
  echo Installing Electron...
  call node.exe "%~dp0node_modules\electron\install.js"
  if errorlevel 1 goto :error
)

echo Stopping previous Image Prompt Studio dev processes...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\stop-dev.ps1"

echo Starting development mode on http://127.0.0.1:%DEV_PORT% ...
echo Close this window or the app window to stop.
echo.
call npm.cmd run dev
if errorlevel 1 goto :error
exit /b 0

:error
echo.
echo [ERROR] Image Prompt Studio failed to start.
echo Close other Image Prompt Studio windows, then try again.
pause
exit /b 1
