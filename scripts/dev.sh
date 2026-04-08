#!/bin/sh
set -eu

SCRIPT_DIR=$(cd "$(dirname "$0")" && pwd)
PROJECT_DIR=$(cd "$SCRIPT_DIR/.." && pwd)

export NODE_ENV="${NODE_ENV:-development}"
export RDA_ENV_NAME="${RDA_ENV_NAME:-dev}"

# shellcheck disable=SC1091
. "$SCRIPT_DIR/load_project_env.sh"

exec node --watch "$PROJECT_DIR/src/server.js"
