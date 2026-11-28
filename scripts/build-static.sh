#!/usr/bin/env bash
# Static build for GitHub Pages: temporarily remove server-only API routes
# (Next's output:'export' forbids them), run the export build, restore.
set -euo pipefail
cd "$(dirname "$0")/.."

API_DIR="src/app/api"
BACKUP=".static-api-backup"

if [ -d "$BACKUP" ]; then
  echo "restoring leftover backup from an interrupted build"
  rm -rf "$API_DIR"
  mv "$BACKUP" "$API_DIR"
fi

cleanup() {
  if [ -d "$BACKUP" ]; then
    rm -rf "$API_DIR"
    mv "$BACKUP" "$API_DIR"
    echo "api routes restored"
  fi
}
trap cleanup EXIT

mv "$API_DIR" "$BACKUP"
NEXT_PUBLIC_STATIC=1 NEXT_PUBLIC_BASE_PATH="${NEXT_PUBLIC_BASE_PATH:-/PineTrader-Pro}" npx next build
cleanup
trap - EXIT

echo "static export ready: ./out"
