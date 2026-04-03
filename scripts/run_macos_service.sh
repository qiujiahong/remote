#!/bin/sh
set -eu

PROJECT_DIR=$(cd "$(dirname "$0")/.." && pwd)
RUNTIME_DIR="${RDA_RUNTIME_DIR:-$PROJECT_DIR/.runtime}"
LOG_DIR="$RUNTIME_DIR/logs"

mkdir -p "$LOG_DIR"

{
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] starting macOS service wrapper"
  echo "project_dir=$PROJECT_DIR"
  echo "node=$(command -v node)"
  echo "tmux=$(command -v tmux)"
  echo "host=${RDA_HOST:-127.0.0.1}"
  echo "port=${RDA_PORT:-3000}"
} >> "$LOG_DIR/wrapper.log"

exec node "$PROJECT_DIR/src/server.js"
