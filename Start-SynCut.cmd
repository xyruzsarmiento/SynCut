@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1 || goto requirements
where git >nul 2>&1 || goto requirements
where ffmpeg >nul 2>&1 || goto requirements
where ffprobe >nul 2>&1 || goto requirements
call npm run prepare:local
if errorlevel 1 goto failed
start "" /b powershell.exe -NoProfile -Command "Start-Sleep 2; Start-Process 'http://127.0.0.1:4788'"
call npm start
if errorlevel 1 goto failed
exit /b 0
:requirements
echo Install Node.js 24 LTS, Git and FFmpeg, then reopen this launcher.
:failed
pause
exit /b 1
