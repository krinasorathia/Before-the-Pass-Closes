@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Install Node.js 24 LTS and run this file again. & pause & exit /b 1)
start "" /b cmd /c "timeout /t 2 /nobreak >nul & start http://127.0.0.1:8080"
node server.mjs
pause
