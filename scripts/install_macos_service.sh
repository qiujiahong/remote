#!/bin/sh
set -eu

PROJECT_DIR=$(cd "$(dirname "$0")/.." && pwd)
PLIST_TEMPLATE="$PROJECT_DIR/deploy/com.remote.devassistant.plist.template"
GENERATED_PLIST="$PROJECT_DIR/.runtime/com.remote.devassistant.plist"
LAUNCH_AGENTS_DIR="$HOME/Library/LaunchAgents"
LAUNCH_AGENT_PLIST="$LAUNCH_AGENTS_DIR/com.remote.devassistant.plist"
DEPLOY_ROOT="$HOME/.remote-dev-assistant"
APP_DIR="$DEPLOY_ROOT/current"
RUNTIME_DIR="$DEPLOY_ROOT/runtime"
TMUX_BINARY=$(command -v tmux)
CURRENT_PATH=$PATH

mkdir -p "$PROJECT_DIR/.runtime"
mkdir -p "$LAUNCH_AGENTS_DIR"
mkdir -p "$APP_DIR"
mkdir -p "$RUNTIME_DIR/logs"

ditto "$PROJECT_DIR/src" "$APP_DIR/src"
ditto "$PROJECT_DIR/public" "$APP_DIR/public"
ditto "$PROJECT_DIR/scripts" "$APP_DIR/scripts"
ditto "$PROJECT_DIR/node_modules" "$APP_DIR/node_modules"
cp "$PROJECT_DIR/package.json" "$APP_DIR/package.json"
cp "$PROJECT_DIR/package-lock.json" "$APP_DIR/package-lock.json"
cp "$PROJECT_DIR/.gitignore" "$APP_DIR/.gitignore"
if [ -f "$PROJECT_DIR/.env.dev" ]; then
  cp "$PROJECT_DIR/.env.dev" "$APP_DIR/.env.dev"
fi
if [ -f "$PROJECT_DIR/.env.prd" ]; then
  cp "$PROJECT_DIR/.env.prd" "$APP_DIR/.env.prd"
fi
find "$APP_DIR/node_modules/node-pty" -name spawn-helper -exec chmod +x {} \; 2>/dev/null || true

if [ -f "$PROJECT_DIR/.runtime/app.sqlite" ] && [ ! -f "$RUNTIME_DIR/app.sqlite" ]; then
  cp "$PROJECT_DIR/.runtime"/app.sqlite* "$RUNTIME_DIR/" 2>/dev/null || true
fi

sed \
  -e "s#__APP_DIR__#$APP_DIR#g" \
  -e "s#__RUNTIME_DIR__#$RUNTIME_DIR#g" \
  -e "s#__TMUX_BINARY__#$TMUX_BINARY#g" \
  -e "s#__PATH__#$CURRENT_PATH#g" \
  "$PLIST_TEMPLATE" > "$GENERATED_PLIST"

cp "$GENERATED_PLIST" "$LAUNCH_AGENT_PLIST"

launchctl unload "$LAUNCH_AGENT_PLIST" >/dev/null 2>&1 || true
launchctl load -w "$LAUNCH_AGENT_PLIST"

echo "Installed launch agent: $LAUNCH_AGENT_PLIST"
echo "Deployed app dir: $APP_DIR"
echo "Runtime dir: $RUNTIME_DIR"
echo "Access URL: http://127.0.0.1:10002/remote/"
