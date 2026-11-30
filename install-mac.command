#!/bin/bash
# Instala Whalemate Agent HQ en macOS. Se puede volver a ejecutar para actualizar (no pisa workspace ni datos).
HERE="$(cd "$(dirname "$0")" && pwd)"
SRC="$HERE/app"
APP_DIR="${AGENTHQ_APP_DIR:-$HOME/Library/Application Support/WhalemateAgentHQ/app}"
WS_DIR="${AGENTHQ_WORKSPACE_DIR:-$HOME/WhalemateAgentHQ/workspace}"
APPS_DIR="${AGENTHQ_APPS_DIR:-$HOME/Applications}"
CFG="$HOME/.agentcore/whalemate-product-os/claude"

fail() { echo; echo "ERROR: $1"; echo; read -r -p "Enter para cerrar" _; exit 1; }

# 1. Node >= 24
command -v node >/dev/null 2>&1 || fail "Falta Node.js. Instalalo con 'brew install node' o desde https://nodejs.org (version 24 o superior) y volve a ejecutar este instalador."
MAJOR=$(node -p "process.versions.node.split('.')[0]")
[ "$MAJOR" -ge 24 ] || fail "Tenes Node $MAJOR y hace falta 24 o superior. Actualizalo con 'brew upgrade node' o desde https://nodejs.org."

# 2. Claude Code
CLAUDE_BIN=$(node "$SRC/scripts/check-claude.mjs" "$CFG"); CODE=$?
[ "$CODE" -eq 3 ] && fail "No encontre Claude Code. Instalalo (https://claude.com/claude-code o la app Claude), inicia sesion con la cuenta del equipo y volve a ejecutar este instalador."
CLAUDE_BIN=$(echo "$CLAUDE_BIN" | head -n1)

# 3. App
rm -rf "$APP_DIR"; mkdir -p "$APP_DIR"
cp -R "$SRC/." "$APP_DIR/"
echo "App instalada en $APP_DIR"

# 4. Workspace (nunca se pisa)
if [ -f "$WS_DIR/.agentcore/workspace.yaml" ]; then echo "Workspace existente, se conserva: $WS_DIR"
else mkdir -p "$WS_DIR"; cp -R "$HERE/workspace/.agentcore" "$WS_DIR/"; echo "Workspace creado en $WS_DIR"; fi

# 5. Apps (bundles minimos). Args: nombre, contenido del launcher, id, LSUIElement
make_app() {
  local B="$APPS_DIR/$1.app"
  rm -rf "$B"; mkdir -p "$B/Contents/MacOS"
  cat > "$B/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>$1</string>
<key>CFBundleIdentifier</key><string>com.whalemate.agenthq.$3</string>
<key>CFBundleExecutable</key><string>launcher</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleVersion</key><string>1</string>
<key>LSUIElement</key><$4/>
</dict></plist>
PLIST
  printf '%s\n' "$2" > "$B/Contents/MacOS/launcher"
  chmod +x "$B/Contents/MacOS/launcher"
}
mkdir -p "$APPS_DIR"

# Los launchers se escriben con placeholders y se sustituyen despues (evita problemas de comillas)
read -r -d '' LAUNCH <<'LAUNCHER'
#!/bin/bash
APP_DIR="@APP_DIR@"
WS="@WS_DIR@"
PORT=4317
URL="http://127.0.0.1:$PORT/"
LOG="$HOME/Library/Logs/WhalemateAgentHQ.log"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
unset ANTHROPIC_API_KEY
up() { curl -s -m 2 -o /dev/null "http://127.0.0.1:$PORT/api/mode"; }
if ! up; then
  NODE=$(command -v node)
  if [ -z "$NODE" ]; then osascript -e 'display dialog "No encuentro Node.js (hace falta 24+)." buttons {"OK"}'; exit 1; fi
  cd "$APP_DIR" && nohup "$NODE" packages/cli/src/acore.mjs --workspace "$WS" serve --port $PORT >> "$LOG" 2>&1 &
  for i in $(seq 1 40); do up && break; sleep 0.5; done
  if ! up; then osascript -e 'display dialog "Agent HQ no pudo iniciar. Revisa ~/Library/Logs/WhalemateAgentHQ.log" buttons {"OK"}'; exit 1; fi
fi
if [ -d "/Applications/Google Chrome.app" ]; then open -na "Google Chrome" --args --app="$URL" --window-size=1600,960
elif [ -d "/Applications/Microsoft Edge.app" ]; then open -na "Microsoft Edge" --args --app="$URL" --window-size=1600,960
else open "$URL"; fi
LAUNCHER
LAUNCH="${LAUNCH//@APP_DIR@/$APP_DIR}"; LAUNCH="${LAUNCH//@WS_DIR@/$WS_DIR}"

read -r -d '' STOP <<'STOPPER'
#!/bin/bash
TOKEN_FILE="$HOME/.agentcore/whalemate-product-os/data/api-token"
[ -f "$TOKEN_FILE" ] || exit 0
curl -s -m 5 -X POST "http://127.0.0.1:4317/api/shutdown" -H "x-agentcore-token: $(tr -d '[:space:]' < "$TOKEN_FILE")" -H "Content-Type: application/json" -d "{}" >/dev/null
osascript -e 'display notification "Agent HQ cerrado" with title "Agent HQ"'
STOPPER

make_app "Whalemate Agent HQ" "$LAUNCH" start false
make_app "Cerrar Agent HQ" "$STOP" stop true
echo "Apps creadas en $APPS_DIR"

# 6. Login (una sola vez)
if [ "$CODE" -eq 4 ] && [ -z "$AGENTHQ_NO_LOGIN" ]; then
  LOGIN="export CLAUDE_CONFIG_DIR='$CFG'; unset ANTHROPIC_API_KEY; echo 'Inicia sesion con tu cuenta Claude Team en el navegador. Al terminar, cerra esta ventana y abri Whalemate Agent HQ.'; '$CLAUDE_BIN' auth login"
  ESC=${LOGIN//\\/\\\\}; ESC=${ESC//\"/\\\"}
  osascript -e 'tell application "Terminal" to activate' -e "tell application \"Terminal\" to do script \"$ESC\"" >/dev/null 2>&1 \
    || echo "Ejecuta en Terminal: $LOGIN"
  echo "Se abrio Terminal para iniciar sesion en Claude (solo la primera vez)."
fi
echo; echo "Listo. Abri 'Whalemate Agent HQ' desde ~/Applications."
