#!/usr/bin/env bash
set -euo pipefail

# PubRadar one-step desktop installer for macOS and Linux.
# No Python venv, conda environment, or Docker required (stdlib Python + zero-dep Node runtime server).

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$ROOT_DIR"

WITH_PLUGIN=0
WITH_MCP=0
WITH_CLAUDE=0
WITH_CHATGPT=0
WITH_ALL_AI=0
for arg in "$@"; do
  case "$arg" in
    --with-antigravity-plugin) WITH_PLUGIN=1 ;;
    --with-antigravity-mcp) WITH_MCP=1 ;;
    --with-claude) WITH_CLAUDE=1 ;;
    --with-chatgpt) WITH_CHATGPT=1 ;;
    --with-all-ai) WITH_ALL_AI=1 ;;
    -h|--help)
      echo "Usage: ./desktop/install_desktop.sh [--with-antigravity-plugin] [--with-antigravity-mcp] [--with-claude] [--with-chatgpt] [--with-all-ai]"
      exit 0
      ;;
    *)
      echo "Unknown option: $arg" >&2
      exit 1
      ;;
  esac
done

echo "==> Checking prerequisites..."
if ! command -v node >/dev/null 2>&1; then
  echo "ERROR: Node.js >= 18 is required. Install it from https://nodejs.org/" >&2
  exit 1
fi
NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
if [ "$NODE_MAJOR" -lt 18 ]; then
  echo "ERROR: Node.js >= 18 is required (found v$(node -p process.versions.node))." >&2
  exit 1
fi

if ! command -v python3 >/dev/null 2>&1; then
  echo "ERROR: Python >= 3.10 is required." >&2
  exit 1
fi
python3 - <<'PY'
import sys
if sys.version_info < (3, 10):
    raise SystemExit(f"ERROR: Python >= 3.10 required (found {sys.version.split()[0]})")
PY

echo "==> Installing build dependencies (Vite only)..."
if [ -f "package-lock.json" ]; then
  npm ci || npm install
else
  npm install
fi

echo "==> Building production bundle..."
npm run build

OS_NAME="$(uname -s)"
DESKTOP_DIR="${HOME}/Desktop"
mkdir -p "$DESKTOP_DIR"

if [ "$OS_NAME" = "Darwin" ]; then
  LAUNCHER="$DESKTOP_DIR/PubRadar.command"
  cat > "$LAUNCHER" <<EOF
#!/usr/bin/env bash
exec "$ROOT_DIR/desktop/launch_mac_linux.sh"
EOF
  chmod +x "$LAUNCHER"
  echo "[OK] Created macOS Desktop launcher: $LAUNCHER"
else
  APPS_DIR="${HOME}/.local/share/applications"
  mkdir -p "$APPS_DIR"
  DESKTOP_ENTRY="$DESKTOP_DIR/PubRadar.desktop"
  APP_ENTRY="$APPS_DIR/pubradar.desktop"
  cat > "$DESKTOP_ENTRY" <<EOF
[Desktop Entry]
Type=Application
Name=PubRadar
Comment=Local-first academic publication workbench
Exec="$ROOT_DIR/desktop/launch_mac_linux.sh"
Icon=$ROOT_DIR/public/icon.svg
Terminal=false
Categories=Office;Education;Science;
EOF
  cp "$DESKTOP_ENTRY" "$APP_ENTRY"
  chmod +x "$DESKTOP_ENTRY" "$APP_ENTRY"
  echo "[OK] Created Linux Desktop shortcut: $DESKTOP_ENTRY"
  echo "[OK] Registered application menu entry: $APP_ENTRY"
fi

if [ "$WITH_ALL_AI" -eq 1 ]; then
  echo "==> Installing PubRadar integrations for Antigravity, Claude, and ChatGPT / Codex..."
  python3 "$ROOT_DIR/scripts/setup_antigravity.py" --mode all
else
  if [ "$WITH_PLUGIN" -eq 1 ]; then
    echo "==> Installing Antigravity Plugin (MCP + Skill)..."
    python3 "$ROOT_DIR/scripts/setup_antigravity.py" --mode plugin
  fi

  if [ "$WITH_MCP" -eq 1 ]; then
    echo "==> Installing Antigravity Global MCP config..."
    python3 "$ROOT_DIR/scripts/setup_antigravity.py" --mode mcp
  fi

  if [ "$WITH_CLAUDE" -eq 1 ]; then
    echo "==> Installing Claude Desktop / Cowork & Claude Code integration..."
    python3 "$ROOT_DIR/scripts/setup_antigravity.py" --mode claude
    python3 "$ROOT_DIR/scripts/setup_antigravity.py" --mode claude-code
  fi

  if [ "$WITH_CHATGPT" -eq 1 ]; then
    echo "==> Installing ChatGPT Desktop / Codex CLI integration..."
    python3 "$ROOT_DIR/scripts/setup_antigravity.py" --mode chatgpt
  fi
fi

echo ""
echo "PubRadar installation complete!"
echo "  - Double-click the PubRadar icon on your Desktop to launch."
echo "  - Optional: click 'Install PubRadar' in Chrome/Edge/Brave to run as a standalone PWA window."
if [ "$WITH_ALL_AI" -eq 0 ] && [ "$WITH_PLUGIN" -eq 0 ] && [ "$WITH_MCP" -eq 0 ] && [ "$WITH_CLAUDE" -eq 0 ] && [ "$WITH_CHATGPT" -eq 0 ]; then
  echo "  - To connect Antigravity, Claude & ChatGPT/Codex: python3 scripts/setup_antigravity.py --mode all"
fi
