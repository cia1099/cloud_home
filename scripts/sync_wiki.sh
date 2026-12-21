#!/usr/bin/env bash
# Copies the wiki pages kept in this repository (wiki/*.md and wiki/images/) into the GitHub wiki clone
# that sits next to the sources as cloud_home.wiki/ (git-ignored here). R-075.
#
# Copy only: scripts/publish_wiki.sh calls this, then commits and pushes the clone (the manager publishes after each
# merge that changes wiki/). Run it alone to look at the result before publishing.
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
