#!/usr/bin/env bash
# Set the app version everywhere it's declared (package.json, tauri.conf.json, Cargo.toml).
# Usage: npm run version:bump -- 0.2.0
set -euo pipefail
cd "$(dirname "$0")/.."
NEW="${1:?usage: npm run version:bump -- <x.y.z>}"
[[ "$NEW" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "version must look like 1.2.3"; exit 1; }

node -e '
  const fs = require("fs"), v = process.argv[1];
  for (const f of ["package.json", "src-tauri/tauri.conf.json"]) {
    const j = JSON.parse(fs.readFileSync(f, "utf8")); j.version = v;
    fs.writeFileSync(f, JSON.stringify(j, null, 2) + "\n");
  }
  const lock = "package-lock.json";
  if (fs.existsSync(lock)) {
    const j = JSON.parse(fs.readFileSync(lock, "utf8")); j.version = v;
    if (j.packages && j.packages[""]) j.packages[""].version = v;
    fs.writeFileSync(lock, JSON.stringify(j, null, 2) + "\n");
  }
' "$NEW"
# Only the first `version = ` line (the [package] one) in Cargo.toml.
perl -0pi -e 's/^version = ".*?"/version = "'"$NEW"'"/m' src-tauri/Cargo.toml
echo "Version set to $NEW. Commit this on a feature branch; merging it to main creates the v$NEW draft release."
