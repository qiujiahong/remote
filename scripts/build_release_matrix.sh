#!/bin/sh
set -eu

ROOT_DIR=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
DIST_DIR="$ROOT_DIR/dist/releases"
STAMP=$(date -u +"%Y%m%dT%H%M%SZ")

if [ "$#" -gt 0 ]; then
  TARGETS="$*"
else
  TARGETS="darwin-x64 darwin-arm64 linux-x64 linux-arm64"
fi

mkdir -p "$DIST_DIR"

copy_workspace() {
  target_dir="$1"
  rsync -a \
    --delete \
    --exclude '.git' \
    --exclude '.runtime' \
    --exclude 'dist' \
    --exclude 'node_modules' \
    --exclude '*.log' \
    "$ROOT_DIR/" \
    "$target_dir/"
}

resolve_target() {
  case "$1" in
    darwin-x64)
      printf '%s %s\n' 'darwin' 'x64'
      ;;
    darwin-arm64)
      printf '%s %s\n' 'darwin' 'arm64'
      ;;
    linux-x64)
      printf '%s %s\n' 'linux' 'x64'
      ;;
    linux-arm64)
      printf '%s %s\n' 'linux' 'arm64'
      ;;
    *)
      printf 'Unsupported target: %s\n' "$1" >&2
      exit 1
      ;;
  esac
}

for target in $TARGETS; do
  set -- $(resolve_target "$target")
  os="$1"
  cpu="$2"
  stage_dir="$DIST_DIR/remote-$target"
  archive_path="$DIST_DIR/remote-$target.tar.gz"

  rm -rf "$stage_dir" "$archive_path"
  mkdir -p "$stage_dir"
  copy_workspace "$stage_dir"

  (
    cd "$stage_dir"
    if [ "${RDA_RELEASE_SKIP_INSTALL:-0}" != "1" ]; then
      npm ci --omit=dev --os="$os" --cpu="$cpu"
    fi
    cat > release-manifest.json <<EOF
{
  "name": "remote",
  "target": "$target",
  "os": "$os",
  "cpu": "$cpu",
  "builtAt": "$STAMP",
  "basePath": "/remote",
  "notes": [
    "Requires tmux and code-server on the target host.",
    "If native dependencies need rebuilding on the target host, rerun npm rebuild after extraction."
  ]
}
EOF
  )

  tar -czf "$archive_path" -C "$stage_dir" .
  rm -rf "$stage_dir"
  printf 'Built %s\n' "$archive_path"
done
