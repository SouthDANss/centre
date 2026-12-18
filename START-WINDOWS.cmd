@echo off
cd /d "%~dp0"
chcp 65001 >nul
where npm.cmd >nul 2>&1
if errorlevel 1 (
  echo Please install Node.js 24 LTS from https://nodejs.org/ and restart.
  pause
  exit /b 1
)
call npm.cmd run setup
pause
