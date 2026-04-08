#!/bin/sh
set -eu

PROJECT_DIR=$(cd "$(dirname "$0")/.." && pwd)
RUNTIME_DIR="${RDA_RUNTIME_DIR:-$PROJECT_DIR/.runtime}"
LOG_DIR="$RUNTIME_DIR/logs"

export NODE_ENV="${NODE_ENV:-production}"
export RDA_ENV_NAME="${RDA_ENV_NAME:-prd}"

# shellcheck disable=SC1091
. "$PROJECT_DIR/scripts/load_project_env.sh"

mkdir -p "$LOG_DIR"

export LANG="${LANG:-${RDA_TERMINAL_LOCALE:-en_US.UTF-8}}"
export LC_CTYPE="${LC_CTYPE:-$LANG}"
export RDA_TERMINAL_LOCALE="${RDA_TERMINAL_LOCALE:-$LANG}"

{
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] starting macOS service wrapper"
  echo "project_dir=$PROJECT_DIR"
  echo "node=$(command -v node)"
  echo "tmux=$(command -v tmux)"
  echo "host=${RDA_HOST:-127.0.0.1}"
  echo "port=${RDA_PORT:-3000}"
  echo "lang=$LANG"
  echo "lc_ctype=$LC_CTYPE"
} >> "$LOG_DIR/wrapper.log"

exec node "$PROJECT_DIR/src/server.js"
