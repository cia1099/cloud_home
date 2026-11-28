#!/usr/bin/env bash
# Retakes the README screenshots (R-075) from the real web app and the real binary:
# docs/images/shot-{files,preview,upload,share,trash,update}-{light,dark}.webp, each at most 300 KB.
# Usage: scripts/readme_shots.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
( cd "$ROOT" && cargo build --quiet )
( cd "$ROOT/ui" && bun install --frozen-lockfile >/dev/null && bun run build >/dev/null )
cd "$ROOT/e2e/ui"
bun install --frozen-lockfile >/dev/null 2>&1 || bun install >/dev/null
bun run readme_shots.ts
