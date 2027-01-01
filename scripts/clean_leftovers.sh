#!/bin/bash
# Free disk space before a manager run (called by scripts/run_manager.sh, which holds the lock).
#   - Empties the team's temp folders: target/team_tmp, design/.tmp and design/.scratch.
#     An entry stays when "## Active tasks" in plan/STATUS.md says "keep: <path>" (the path as
#     written in temp_dirs below, without spaces), or when a program has it open.
#   - Empties the rest of target/ when it is over 10 GB, unless a build or the app is running from it.
# Never touches reports/, worktrees, node_modules or anything else.
set -euo pipefail
cd "$(dirname "$0")/.."

temp_dirs=(target/team_tmp design/.tmp design/.scratch)
target_limit_gb=10

say() { echo "[clean_leftovers] $*"; }

active="$(awk '/^## /{on = ($0 ~ /^## Active tasks/)} on' plan/STATUS.md)"
keep="$(grep -oE 'keep: [^][:space:],;`)]+' <<<"$active" | sed 's/^keep: //; s#/$##' || true)"
if [ -z "$active" ]; then
  say "no \"## Active tasks\" in plan/STATUS.md; temp folders kept"
else
  for dir in "${temp_dirs[@]}"; do
    if [ ! -d "$dir" ] || [ -L "$dir" ]; then continue; fi
    size="$(du -sh "$dir" | cut -f1 | tr -d ' ')"
    removed=0
    while IFS= read -r -d '' path; do
      if grep -qxF "$path" <<<"$keep"; then
        say "kept $path (active task)"
      elif [ -n "$(if [ -d "$path" ]; then lsof -t +D "$path"; else lsof -t "$path"; fi 2>/dev/null || true)" ]; then
        say "kept $path (in use)"
      else
        rm -rf "$path"
        removed=$((removed + 1))
      fi
    done < <(find "$dir" -mindepth 1 -maxdepth 1 -print0)
    say "$dir was $size; removed $removed entries"
  done
fi

if [ -d target ]; then
  size_kb="$(du -sk target | cut -f1)"
  if [ "$size_kb" -le $((target_limit_gb * 1024 * 1024)) ]; then
    say "target/ is $((size_kb / 1048576)) GB; kept (limit $target_limit_gb GB)"
  elif pgrep -x "cargo|rustc" >/dev/null || [ -n "$(lsof -t target/debug/cloud_home target/release/cloud_home 2>/dev/null || true)" ]; then
    say "target/ is $((size_kb / 1048576)) GB, but a build or the app is running; kept"
  else
    # Not "cargo clean": that would also delete the temp folders kept above.
    find target -mindepth 1 -maxdepth 1 ! -name team_tmp ! -name CACHEDIR.TAG -exec rm -rf {} +
    say "emptied target/ ($((size_kb / 1048576)) GB)"
  fi
fi
say "free space: $(df -h . | awk 'NR==2 {print $4}')"
