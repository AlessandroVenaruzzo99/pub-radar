#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$ROOT_DIR"

if [ ! -d "node_modules" ]; then
  echo "Installazione dipendenze (prima esecuzione)..."
  npm install
fi

if [ ! -d "dist" ]; then
  npm run build
fi

PORT="${PORT:-4173}"
URL="http://127.0.0.1:${PORT}"

echo "Avvio PubRadar Desktop Server su ${URL}"
node server/local_server.mjs &
SERVER_PID=$!

trap 'kill "$SERVER_PID" 2>/dev/null || true' EXIT
sleep 1

if command -v open >/dev/null 2>&1; then
  open "$URL"
elif command -v xdg-open >/dev/null 2>&1; then
  xdg-open "$URL"
else
  echo "Apri manualmente: $URL"
fi

wait "$SERVER_PID"
