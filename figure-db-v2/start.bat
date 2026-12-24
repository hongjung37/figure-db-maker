@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Get the LTS version from https://nodejs.org and run this again.
  pause
  exit /b 1
)
rem npm writes this file last, so a cut-off install is run again
if not exist node_modules\.package-lock.json (
  echo Installing packages. This takes a few minutes the first time.
  call npm ci
  if errorlevel 1 goto :fail
)
if not exist .next\BUILD_ID (
  echo Building.
  call npm run build
  if errorlevel 1 goto :fail
)
echo Opening http://127.0.0.1:3210  (close this window to stop)
start "" /min cmd /c "timeout /t 4 /nobreak >nul & start http://127.0.0.1:3210"
call npm start
pause
exit /b 0
:fail
echo Something went wrong. Check the messages above.
pause
exit /b 1
