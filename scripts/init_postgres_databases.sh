#!/bin/sh
set -eu

SCRIPT_DIR=$(cd "$(dirname "$0")" && pwd)

# shellcheck disable=SC1091
. "$SCRIPT_DIR/load_project_env.sh"

sh "$SCRIPT_DIR/ensure_postgres.sh"

if [ -n "${POSTGRES_SOURCE_DB:-}" ]; then
  source_db="$POSTGRES_SOURCE_DB"
else
  source_db=$(docker inspect postgres --format '{{range .Config.Env}}{{println .}}{{end}}' | awk -F= '$1=="POSTGRES_DB"{print $2; exit}')
fi

if [ -z "$source_db" ]; then
  echo "Unable to determine source database." >&2
  exit 1
fi

if [ "$source_db" = "$POSTGRES_DB" ]; then
  echo "Source database must be different from target database when running init: $source_db" >&2
  exit 1
fi

echo "Initializing database from source: $source_db -> $POSTGRES_DB"

docker exec -i \
  -e RDA_TARGET_USER="$POSTGRES_USER" \
  -e RDA_TARGET_DB="$POSTGRES_DB" \
  postgres sh <<'SH'
set -eu

admin_user="${POSTGRES_USER:-postgres}"

psql -v ON_ERROR_STOP=1 -U "$admin_user" -d postgres <<SQL
SELECT pg_terminate_backend(pid)
FROM pg_stat_activity
WHERE datname IN ('$RDA_TARGET_DB')
  AND pid <> pg_backend_pid();
DROP DATABASE IF EXISTS "$RDA_TARGET_DB";
CREATE DATABASE "$RDA_TARGET_DB" OWNER "$RDA_TARGET_USER";
GRANT ALL PRIVILEGES ON DATABASE "$RDA_TARGET_DB" TO "$RDA_TARGET_USER";
SQL
SH

echo "Restoring $source_db -> $POSTGRES_DB"
docker exec postgres sh -lc "PGPASSWORD=\"\$POSTGRES_PASSWORD\" pg_dump -U \"\$POSTGRES_USER\" --no-owner --no-privileges \"$source_db\"" \
  | docker exec -i postgres sh -lc "PGPASSWORD=\"\$POSTGRES_PASSWORD\" psql -v ON_ERROR_STOP=1 -U \"\$POSTGRES_USER\" \"$POSTGRES_DB\" >/dev/null"

docker exec -i \
  -e RDA_SOURCE_DB="$source_db" \
  -e RDA_TARGET_DB="$POSTGRES_DB" \
  postgres sh <<'SH'
set -eu

admin_user="${POSTGRES_USER:-postgres}"
for db_name in "$RDA_SOURCE_DB" "$RDA_TARGET_DB"; do
  table_count=$(psql -U "$admin_user" -d "$db_name" -tAc "SELECT count(*) FROM pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema');")
  echo "$db_name tables=$table_count"
done
SH
