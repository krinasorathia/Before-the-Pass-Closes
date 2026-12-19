@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Install Node.js 24 LTS first. & pause & exit /b 1)
powershell.exe -NoProfile -Command "$secret=Read-Host 'Choose the Admin password for this run (12 or more characters)' -AsSecureString; if ($secret.Length -lt 12) {Write-Host 'Password too short';exit 1}; $env:SETU_ADMIN_PASSWORD=[System.Net.NetworkCredential]::new('', $secret).Password; node server.mjs"
pause
