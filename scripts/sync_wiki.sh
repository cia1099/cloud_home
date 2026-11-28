#!/usr/bin/env bash
# Copies the wiki pages kept in this repository (wiki/*.md and wiki/images/) into the GitHub wiki clone
# that sits next to the sources as cloud_home.wiki/ (git-ignored here). R-075.
#
# Recipe (the manager runs step 1 from the main checkout after each merge that changes wiki/):
#   1. scripts/sync_wiki.sh              copy, and remove pages that no longer exist in wiki/
#   2. the owner reviews the result in cloud_home.wiki/, commits and pushes it there.
# This script never runs git, never touches cloud_home.wiki/.git, and leaves every other file in the clone alone.
#
# Usage: scripts/sync_wiki.sh [wiki-clone-dir]     (default: <repo>/cloud_home.wiki)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/wiki"
DST="${1:-$ROOT/cloud_home.wiki}"

[ -d "$SRC" ] || { echo "error: $SRC does not exist" >&2; exit 1; }
[ -d "$DST" ] || { echo "error: $DST does not exist (clone the GitHub wiki there first)" >&2; exit 1; }

shopt -s nullglob

# Pages: copy every wiki/*.md, then delete clone pages that have no source.
for page in "$SRC"/*.md; do
  cp "$page" "$DST/$(basename "$page")"
done
for page in "$DST"/*.md; do
  [ -e "$SRC/$(basename "$page")" ] || { rm -- "$page"; echo "removed stale page $(basename "$page")"; }
done

# Images: when wiki/images/ exists, mirror it into the clone's images/ (copy, then delete files with no source).
if [ -d "$SRC/images" ]; then
  mkdir -p "$DST/images"
  for image in "$SRC/images"/*; do
    [ -f "$image" ] && cp "$image" "$DST/images/$(basename "$image")"
  done
  for image in "$DST/images"/*; do
    [ -e "$SRC/images/$(basename "$image")" ] || { rm -- "$image"; echo "removed stale image $(basename "$image")"; }
  done
fi

echo "wiki synced: $(ls "$SRC"/*.md | wc -l | tr -d ' ') pages -> $DST"
