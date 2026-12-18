#!/usr/bin/env bash
# Local release build. Signs the updater artifacts with the key in ~/.tauri if present.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f "$HOME/.cargo/env" ] && . "$HOME/.cargo/env"
KEY="$HOME/.tauri/ditherscape.key"
if [ -z "${TAURI_SIGNING_PRIVATE_KEY:-}" ] && [ -f "$KEY" ]; then
  export TAURI_SIGNING_PRIVATE_KEY="$(cat "$KEY")"
  export TAURI_SIGNING_PRIVATE_KEY_PASSWORD="$(cat "$KEY.password" 2>/dev/null || true)"
fi
if [ -z "${TAURI_SIGNING_PRIVATE_KEY:-}" ]; then
  echo "No updater signing key found (~/.tauri/ditherscape.key); building without updater artifacts."
  exec npx tauri build --config '{"bundle":{"createUpdaterArtifacts":false}}' "$@"
fi
exec npx tauri build "$@"
