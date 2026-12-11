@echo off
rem Cloudflare mode of the auto updater: installs, signs in to Cloudflare and deploys.
rem Double-click this file. Setup guide: /setup on the OpenBanner site.
cd /d "%~dp0"
where node >nul 2>nul || goto nonode

echo.
echo Step 1 of 3: installing. This takes a few minutes.
call npm ci || goto failed
echo.
echo Step 2 of 3: sign in to Cloudflare in the browser window that opens, then press Allow.
call npx wrangler login || goto failed
echo.
echo Step 3 of 3: deploying your updater.
call npm run updater:deploy || goto failed
echo.
echo Done. Your Worker's address is shown above, ending in workers.dev
pause
exit /b 0

:nonode
echo Node.js is not installed. Get the LTS version from https://nodejs.org, then run this again.
pause
exit /b 1

:failed
echo.
echo Something went wrong. The lines above say what. Fix it, then run this again.
pause
exit /b 1
