@echo off
REM HóTikTok - helyi éles futtatás + ideiglenes publikus HTTPS link (Cloudflare alagút)
REM Használat: dupla kattintás, majd a kiírt https://....trycloudflare.com címet oszd meg.
setlocal
cd /d "%~dp0"

echo [1/3] Függőségek ellenőrzése...
if not exist node_modules (
  call bun install || call npm install --no-audit --no-fund
)

echo [2/3] Kliens buildelése...
call npx vite build
if errorlevel 1 goto :hiba

echo [3/3] Szerver indítása a 3100-as porton...
start "HóTikTok szerver" cmd /c "set NODE_ENV=production&& set PORT=3100&& set HOST=127.0.0.1&& npx tsx server.ts"

timeout /t 6 /nobreak >nul

echo Publikus HTTPS link létrehozása (Cloudflare alagút)...
echo A megjelenő https://....trycloudflare.com címet oszd meg. Bezárás: Ctrl+C
npx --yes cloudflared tunnel --url http://127.0.0.1:3100 --no-autoupdate
goto :eof

:hiba
echo A build nem sikerült, a publikálás leállt.
pause
