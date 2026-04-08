PROJECT_DIR=${PROJECT_DIR:-$(pwd)}
ENV_NAME=${RDA_ENV_NAME:-${NODE_ENV:-development}}

case "$(printf '%s' "$ENV_NAME" | tr '[:upper:]' '[:lower:]')" in
  production|prod|prd) ENV_NAME=prd ;;
  development|develop|dev|"") ENV_NAME=dev ;;
esac

if [ -n "${RDA_ENV_FILE:-}" ]; then
  case "$RDA_ENV_FILE" in
    /*) ENV_FILE="$RDA_ENV_FILE" ;;
    *) ENV_FILE="$PROJECT_DIR/$RDA_ENV_FILE" ;;
  esac
else
  ENV_FILE="$PROJECT_DIR/.env.$ENV_NAME"
  if [ ! -f "$ENV_FILE" ] && [ "$ENV_NAME" = "dev" ] && [ -f "$PROJECT_DIR/.env.development" ]; then
    ENV_FILE="$PROJECT_DIR/.env.development"
  fi
  if [ ! -f "$ENV_FILE" ] && [ "$ENV_NAME" = "prd" ] && [ -f "$PROJECT_DIR/.env.production" ]; then
    ENV_FILE="$PROJECT_DIR/.env.production"
  fi
fi

if [ ! -f "$ENV_FILE" ] && [ -f "$PROJECT_DIR/.env" ]; then
  ENV_FILE="$PROJECT_DIR/.env"
fi

if [ -f "$ENV_FILE" ]; then
  set -a
  # shellcheck disable=SC1090
  . "$ENV_FILE"
  set +a
fi
