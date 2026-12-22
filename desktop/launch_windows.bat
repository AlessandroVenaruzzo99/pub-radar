@echo off
setlocal
cd /d "%~dp0\.."

if not exist node_modules (
  echo Installazione dipendenze...
  call npm install
)

if not exist dist (
  call npm run build
)

if not defined PORT set PORT=4173
set URL=http://127.0.0.1:%PORT%
echo Avvio PubRadar Desktop Server su %URL%
start "" "%URL%"
node server\local_server.mjs
