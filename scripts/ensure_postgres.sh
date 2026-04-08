#!/bin/sh
set -eu

SCRIPT_DIR=$(cd "$(dirname "$0")" && pwd)
PROJECT_DIR=$(cd "$SCRIPT_DIR/.." && pwd)

# shellcheck disable=SC1091
. "$SCRIPT_DIR/load_project_env.sh"

required_vars="POSTGRES_USER POSTGRES_PASSWORD POSTGRES_DB POSTGRES_VOLUME_PATH"
for var_name in $required_vars; do
  eval "var_value=\${$var_name:-}"
  if [ -z "$var_value" ]; then
    echo "Missing required variable: $var_name" >&2
    exit 1
  fi
done

if ! command -v docker >/dev/null 2>&1; then
  echo "docker command not found" >&2
  exit 1
fi

mkdir -p "$POSTGRES_VOLUME_PATH"

if docker inspect postgres >/dev/null 2>&1; then
  container_running=$(docker inspect --format '{{.State.Running}}' postgres)
  if [ "$container_running" = "true" ]; then
    echo "Using existing postgres container."
  else
    echo "Starting existing postgres container."
    docker start postgres >/dev/null
  fi
else
  echo "Creating postgres container with postgres:16."
  docker run -d \
    --name postgres \
    --restart always \
    -e POSTGRES_USER="$POSTGRES_USER" \
    -e POSTGRES_PASSWORD="$POSTGRES_PASSWORD" \
    -e POSTGRES_DB="$POSTGRES_DB" \
    -p 5432:5432 \
    -v "$POSTGRES_VOLUME_PATH:/var/lib/postgresql/data" \
    postgres:16 >/dev/null
fi

container_image=$(docker inspect --format '{{.Config.Image}}' postgres)
if [ "$container_image" != "postgres:16" ]; then
  echo "Warning: existing postgres container is using image $container_image, not postgres:16." >&2
fi

attempt=0
until docker exec postgres sh -lc 'pg_isready -U "${POSTGRES_USER:-postgres}" -d postgres >/dev/null 2>&1'; do
  attempt=$((attempt + 1))
  if [ "$attempt" -ge 30 ]; then
    echo "postgres container is not ready after 30 seconds." >&2
    exit 1
  fi
  sleep 1
done

docker exec -i \
  -e RDA_TARGET_USER="$POSTGRES_USER" \
  -e RDA_TARGET_PASSWORD="$POSTGRES_PASSWORD" \
  -e RDA_TARGET_DB="$POSTGRES_DB" \
  postgres sh <<'SH'
set -eu

admin_user="${POSTGRES_USER:-postgres}"
escape_sql_literal() {
  printf "%s" "$1" | sed "s/'/''/g"
}

target_user_sql=$(escape_sql_literal "$RDA_TARGET_USER")
target_password_sql=$(escape_sql_literal "$RDA_TARGET_PASSWORD")
target_db_sql=$(escape_sql_literal "$RDA_TARGET_DB")

psql \
  -v ON_ERROR_STOP=1 \
  -U "$admin_user" \
  -d postgres <<SQL
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', '$target_user_sql', '$target_password_sql')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '$target_user_sql') \gexec
SELECT format('ALTER ROLE %I LOGIN PASSWORD %L', '$target_user_sql', '$target_password_sql') \gexec
SELECT format('CREATE DATABASE %I OWNER %I', '$target_db_sql', '$target_user_sql')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = '$target_db_sql') \gexec
SELECT format('GRANT ALL PRIVILEGES ON DATABASE %I TO %I', '$target_db_sql', '$target_user_sql') \gexec
SQL
SH

docker exec -i \
  -e RDA_TARGET_DB="$POSTGRES_DB" \
  postgres sh <<'SH'
set -eu

admin_user="${POSTGRES_USER:-postgres}"
psql -U "$admin_user" -d postgres -tAc "SELECT datname FROM pg_database WHERE datname = '$RDA_TARGET_DB';"
SH

echo "postgres container ready: name=postgres image=$container_image db=$POSTGRES_DB user=$POSTGRES_USER"
