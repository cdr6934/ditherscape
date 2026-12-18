#!/usr/bin/env bash
# End-to-end test of import/export inside the real Tauri app (debug build).
# Usage: npm run test:app [-- path/to/input-image]
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f "$HOME/.cargo/env" ] && . "$HOME/.cargo/env"

INPUT="${1:-$PWD/HYaU6kSbQAAma1O.jpeg}"
OUT="$(mktemp -d "${TMPDIR:-/tmp}/ditherscape-selftest.XXXXXX")"

npx tauri build --debug --no-bundle >/dev/null 2>&1 || npx tauri build --debug --no-bundle

echo "Saving exports to $OUT"
set +e
DITHERSCAPE_SELFTEST_DIR="$OUT" DITHERSCAPE_SELFTEST_INPUT="$INPUT" \
  timeout 600 src-tauri/target/debug/ditherscape
STATUS=$?
set -e

echo
echo "Files on disk:"
for f in "$OUT"/*; do
  [ -e "$f" ] || continue
  printf '  %-40s %10s bytes  %s\n' "$(basename "$f")" "$(stat -f%z "$f")" "$(file -b "$f" | cut -c1-60)"
done

# The filename alone isn't proof: check each file's real content type.
expect() {
  case "$1" in
    *.png) echo "PNG image" ;; *.webp) echo "Web/P image" ;; *.jpg) echo "JPEG image" ;;
    *.svg) echo "SVG" ;; *.gif) echo "GIF image" ;; *.mp4) echo "ISO Media" ;;
    *.webm) echo "WebM" ;; *.csv) echo "text" ;; *) echo "" ;;
  esac
}
COUNT=0
for f in "$OUT"/*; do
  [ -e "$f" ] || continue
  COUNT=$((COUNT + 1))
  want="$(expect "$f")"
  if [ -n "$want" ] && ! file -b "$f" | grep -qi "$want"; then
    echo "FAIL $(basename "$f"): expected '$want', got '$(file -b "$f")'"
    STATUS=1
  fi
done
[ "$COUNT" -ge 12 ] || { echo "FAIL expected 12 exported files, found $COUNT"; STATUS=1; }
[ "$STATUS" -eq 0 ] && echo "All in-app import/export checks passed."
exit $STATUS
