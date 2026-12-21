#!/usr/bin/env bash
# Publishes the repository's wiki pages (wiki/) to the GitHub wiki. Pre-approved for the manager (owner, 2026-12-21).
#
#   scripts/publish_wiki.sh            sync wiki/ into the clone cloud_home.wiki/, commit there, push to its origin
#   DRY_RUN=1 scripts/publish_wiki.sh  sync and show what would be committed; no commit, no push
#
# It pushes only the GitHub wiki repository (the clone's origin must be the expected URL), only fast-forward,
# and never forces. If the GitHub wiki has commits the clone lacks (someone edited it on GitHub), it brings them in
# with a fast-forward first and stops if that is not possible, so nothing written there is lost.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WIKI="$ROOT/cloud_home.wiki"
EXPECTED_ORIGIN="https://github.com/cia1099/cloud_home.wiki.git"

[ -d "$WIKI/.git" ] || { echo "error: $WIKI is not a git clone of the GitHub wiki" >&2; exit 1; }
wgit() { git -C "$WIKI" "$@"; }

origin="$(wgit remote get-url origin)"
[ "$origin" = "$EXPECTED_ORIGIN" ] || { echo "error: wiki clone origin is $origin, expected $EXPECTED_ORIGIN" >&2; exit 1; }
branch="$(wgit branch --show-current)"
[ -n "$branch" ] || { echo "error: wiki clone is not on a branch" >&2; exit 1; }

wgit fetch --quiet origin
if ! wgit merge --ff-only --quiet "origin/$branch"; then
  echo "error: the GitHub wiki has changes that cannot be fast-forwarded into the clone; ask the owner" >&2
  exit 1
fi

"$ROOT/scripts/sync_wiki.sh" "$WIKI"

wgit add -A
if wgit diff --cached --quiet; then
  echo "GitHub wiki already up to date"
  exit 0
fi
echo "pages to publish:"
wgit diff --cached --name-status
if [ "${DRY_RUN:-0}" = 1 ]; then
  wgit reset --quiet
  echo "DRY_RUN: nothing committed or pushed"
  exit 0
fi

source_commit="$(git -C "$ROOT" rev-parse --short HEAD)"
wgit commit --quiet -m "Update wiki from $source_commit"
wgit push --quiet origin "HEAD:$branch"
echo "GitHub wiki published ($(wgit rev-parse --short HEAD), from $source_commit)"
