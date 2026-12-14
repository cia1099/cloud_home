#!/usr/bin/env bash
# R-021 / R-107 runtime check: packaging/{linux,macos}/install.sh against a local mirror signed with a throwaway key,
# using their documented test hooks (--no-system, UPDATE_ROOT, CLOUD_HOME_BASE_URL, CLOUD_HOME_API_URL,
# CLOUD_HOME_PUBLIC_KEY). The mirror imitates github.com/<repo>/releases: latest/download/, download/<tag>/,
# plus a fake Release list (api/releases) for --channel beta.
#
#   scripts/e2e_install.sh
#
# The packages hold a tiny shell script that answers --self-test, so the Linux script can run on a Mac too.
# NOT covered: the real systemd / launchd parts (user creation, unit file, enabling the service) need root and
# a Linux machine; --no-system skips exactly those.
set -uo pipefail
# shellcheck source=scripts/e2e_lib.sh
. "$(dirname "${BASH_SOURCE[0]}")/e2e_lib.sh"

for c in minisign python3 curl tar; do
  command -v "$c" >/dev/null || die "missing command: $c"
done

WORK="$(mktemp -d)"
MIRROR_PID=""
cleanup() {
  [ -n "$MIRROR_PID" ] && kill "$MIRROR_PID" 2>/dev/null
  wait 2>/dev/null
  rm -rf "$WORK"
}
trap cleanup EXIT

VER=9.9.9
MIRROR="$WORK/mirror"
STABLE="$MIRROR/latest/download"
mkdir -p "$STABLE" "$MIRROR/api"
gen_key "$WORK/key-good"
gen_key "$WORK/key-other"
start_mirror "$MIRROR" "$WORK/mirror.log"
URL="http://127.0.0.1:$MIRROR_PORT"

# fake_binary <file> <version> <target>: stands in for cloud_home, answers --self-test only.
fake_binary() {
  printf '#!/bin/sh\n[ "$1" = --self-test ] && echo "ok %s %s"\n' "$2" "$3" > "$1"
}

# install <script> <public key or empty for the built-in one>: runs the installer into a fresh root.
# Sets OUT (output) and RC (exit code); the root is $WORK/root.
install() {
  rm -rf "$WORK/root"
  run_install "$@"
}
run_install() {
  local script="$1" key="$2"
  shift 2
  local env=(UPDATE_ROOT="$WORK/root" CLOUD_HOME_BASE_URL="$URL" CLOUD_HOME_API_URL="$URL/api/releases")
  [ -n "$key" ] && env+=(CLOUD_HOME_PUBLIC_KEY="$key")
  OUT="$(env "${env[@]}" bash "$script" --no-system "$@" 2>&1)"
  RC=$?
}
# run_piped <script> <key> [options]: like `curl ... | sudo bash -s -- <options>`, the script arrives on stdin.
run_piped() {
  local script="$1" key="$2"
  shift 2
  local env=(UPDATE_ROOT="$WORK/root" CLOUD_HOME_BASE_URL="$URL" CLOUD_HOME_API_URL="$URL/api/releases")
  [ -n "$key" ] && env+=(CLOUD_HOME_PUBLIC_KEY="$key")
  OUT="$(cat "$script" | env "${env[@]}" bash -s -- --no-system "$@" 2>&1)"
  RC=$?
}
mirror_requests() { wc -l < "$WORK/mirror.log" | tr -d ' '; }
channel_of() { sed -n 's/^UPDATE_CHANNEL=//p' "$WORK/root/.env"; }
# usage_error <description> <expected message fragment> [options]: the installer must exit 2, touch nothing, fetch nothing.
usage_error() {
  local desc="$1" frag="$2" before
  shift 2
  rm -rf "$WORK/root"
  before="$(mirror_requests)"
  run_install "$script" "$good" "$@"
  expect "$desc: exit code" "$RC" 2
  case "$OUT" in *"$frag"*) ok "$desc: says '$frag'" ;; *) bad "$desc: expected '$frag' in: $OUT" ;; esac
  if [ ! -e "$WORK/root" ]; then ok "$desc: nothing created"; else bad "$desc: root created"; fi
  expect "$desc: no network" "$(mirror_requests)" "$before"
}
refused() { # refused <description> <expected message fragment>
  if [ "$RC" != 0 ]; then ok "$1: installer exits non-zero"; else bad "$1: installer succeeded"; fi
  case "$OUT" in
    *"$2"*) ok "$1: says '$2'" ;;
    *) bad "$1: expected '$2' in: $OUT" ;;
  esac
  if [ ! -e "$WORK/root/current" ]; then ok "$1: nothing installed"; else bad "$1: current link exists"; fi
}
perms() { stat -f %Lp "$1" 2>/dev/null || stat -c %a "$1"; }

# wizard: the Linux installer's interactive wizard; answers come from a file standing in
# for /dev/tty (INSTALL_TTY). The signed setup-drive.sh is served by the mirror; run as non-root it stops at
# "请用 root", which proves it was fetched, verified and executed.
wizard() {
  local pw="s3cret-pass-word" env_file="$WORK/root/.env"
  cp "$REPO/packaging/linux/setup-drive.sh" "$STABLE/setup-drive.sh"
  minisign -S -s "$WORK/key-good/key.sec" -m "$STABLE/setup-drive.sh" -x "$STABLE/setup-drive.sh.minisig" >/dev/null || die "sign failed"

  echo "-- wizard"
  wiz_run 'y\n%s\n%s\ny\ny\n' "$pw" "$pw"
  expect "wizard: exit code" "$RC" 0
  expect "wizard: ADMIN_PASSWORD written once" "$(grep -c '^ADMIN_PASSWORD=' "$env_file")" 1
  expect "wizard: ADMIN_PASSWORD value" "$(sed -n 's/^ADMIN_PASSWORD=//p' "$env_file")" "'$pw'"
  expect "wizard: SERVER_HOST replaced, not duplicated" "$(grep -c '^SERVER_HOST=' "$env_file")" 1
  expect "wizard: SERVER_HOST value" "$(sed -n 's/^SERVER_HOST=//p' "$env_file")" 0.0.0.0
  expect "wizard: .env mode" "$(perms "$env_file")" 600
  expect "wizard: JWT_SECRET kept" "$(grep -c '^JWT_SECRET=' "$env_file")" 1
  case "$OUT" in *"$pw"*) bad "wizard: password leaked into the output" ;; *) ok "wizard: password not printed" ;; esac
  case "$OUT" in *"请用 root"*) ok "wizard: setup-drive.sh fetched, verified and run" ;; *) bad "wizard: setup-drive.sh did not run: $OUT" ;; esac

  wiz_run 'y\nshort\nlong-enough-1\nlong-enough-2\nlong-enough-3\nlong-enough-3\nn\nn\n'
  expect "wizard retry: password finally set" "$(sed -n 's/^ADMIN_PASSWORD=//p' "$env_file")" "'long-enough-3'"
  expect "wizard retry: LAN not enabled on 'n'" "$(sed -n 's/^SERVER_HOST=//p' "$env_file")" 127.0.0.1
  case "$OUT" in *"至少 8 位"*) ok "wizard retry: short password rejected" ;; *) bad "wizard retry: no length message" ;; esac
  case "$OUT" in *"两次不一致"*) ok "wizard retry: mismatch rejected" ;; *) bad "wizard retry: no mismatch message" ;; esac

  wiz_run 'n\nn\nn\n'
  expect "wizard: all 'n' leaves .env without ADMIN_PASSWORD" "$(grep -c '^ADMIN_PASSWORD=' "$env_file")" 0

  # Piped form: the script arrives on stdin, the answers still come from the tty.
  rm -rf "$WORK/root"
  printf 'n\ny\nn\n' > "$WORK/tty"
  OUT="$(cat "$REPO/packaging/linux/install.sh" | INSTALL_TTY="$WORK/tty" UPDATE_ROOT="$WORK/root" CLOUD_HOME_BASE_URL="$URL" \
    CLOUD_HOME_PUBLIC_KEY="$(cat "$WORK/key-good/pubkey.txt")" bash -s -- --no-system 2>&1)"
  expect "wizard piped: LAN answer read from the tty" "$(sed -n 's/^SERVER_HOST=//p' "$env_file")" 0.0.0.0

  minisign -S -s "$WORK/key-other/key.sec" -m "$STABLE/setup-drive.sh" -x "$STABLE/setup-drive.sh.minisig" >/dev/null || die "sign failed"
  wiz_run 'n\nn\ny\n'
  case "$OUT" in *"setup-drive.sh 签名校验失败"*) ok "wizard: setup-drive.sh signed by another key is refused" ;; *) bad "wizard: bad signature not caught: $OUT" ;; esac
  case "$OUT" in *"请用 root"*) bad "wizard: unverified setup-drive.sh was run" ;; *) ok "wizard: unverified script not executed" ;; esac

  wiz_run 'y\ny\ny\n' --no-prompt
  expect "no-prompt: .env has no ADMIN_PASSWORD" "$(grep -c '^ADMIN_PASSWORD=' "$env_file")" 0
  case "$OUT" in *"[y/N]"*) bad "no-prompt: still asked" ;; *) ok "no-prompt: asks nothing" ;; esac
  rm -f "$STABLE/setup-drive.sh" "$STABLE/setup-drive.sh.minisig"
}
# wiz_run <printf format of the answers> [printf args... | --no-prompt]: fresh root, answers via INSTALL_TTY; sets OUT, RC.
wiz_run() {
  local fmt="$1" extra=()
  shift
  [ "${1:-}" = --no-prompt ] && { extra=(--no-prompt); shift; }
  rm -rf "$WORK/root"
  # shellcheck disable=SC2059
  printf "$fmt" "$@" > "$WORK/tty"
  OUT="$(INSTALL_TTY="$WORK/tty" UPDATE_ROOT="$WORK/root" CLOUD_HOME_BASE_URL="$URL" \
    CLOUD_HOME_PUBLIC_KEY="$(cat "$WORK/key-good/pubkey.txt")" bash "$REPO/packaging/linux/install.sh" --no-system ${extra[@]+"${extra[@]}"} 2>&1)"
  RC=$?
}

suite() { # suite <name> <script> <target>
  local name="$1" script="$2" target="$3" good dist="$WORK/dist-$1"
  good="$(cat "$WORK/key-good/pubkey.txt")"
  echo "== $name ($script, target $target)"
  fake_binary "$WORK/bin" "$VER" "$target"
  make_pkg "$dist" "$VER" "$target" "$WORK/bin"
  publish "$dist" "$VER" "$STABLE" "$WORK/key-good/key.sec" "$URL/latest/download"

  install "$script" "$good"
  expect "happy: exit code" "$RC" 0
  if [ -x "$WORK/root/versions/$VER/cloud_home" ]; then ok "happy: binary placed and executable"; else bad "happy: no executable binary ($OUT)"; fi
  expect "happy: current link" "$(readlink "$WORK/root/current")" "versions/$VER"
  expect "happy: .env mode" "$(perms "$WORK/root/.env")" 600
  if grep -Eq '^JWT_SECRET=.{40,}$' "$WORK/root/.env"; then ok "happy: random JWT_SECRET generated"; else bad "happy: JWT_SECRET missing or short"; fi
  case "$OUT" in
    *"$(sed -n 's/^JWT_SECRET=//p' "$WORK/root/.env")"*) bad "happy: JWT_SECRET leaked into the output" ;;
    *) ok "happy: JWT_SECRET not printed" ;;
  esac

  run_install "$script" "$good"
  expect "rerun: exit code" "$RC" 0
  case "$OUT" in
    *不覆盖*) ok "rerun: existing install is not overwritten" ;;
    *) bad "rerun: expected the 'not overwritten' message, got: $OUT" ;;
  esac

  [ "$name" = linux ] && wizard

  echo "-- one-line forms and options"
  local RC_VER=10.0.0-rc.1 dist_rc="$WORK/dist-rc-$name"
  # download/v9.9.9 is the stable release; download/v10.0.0-rc.1 a newer pre-release; the Release list names the rc first.
  mkdir -p "$MIRROR/download/v$VER" "$MIRROR/download/v$RC_VER"
  publish "$dist" "$VER" "$MIRROR/download/v$VER" "$WORK/key-good/key.sec" "$URL/download/v$VER"
  fake_binary "$WORK/bin-rc" "$RC_VER" "$target"
  make_pkg "$dist_rc" "$RC_VER" "$target" "$WORK/bin-rc"
  publish "$dist_rc" "$RC_VER" "$MIRROR/download/v$RC_VER" "$WORK/key-good/key.sec" "$URL/download/v$RC_VER"
  cat > "$MIRROR/api/releases" <<JSON
[
  {
    "url": "https://api.example/releases/2",
    "tag_name": "v$RC_VER",
    "draft": false,
    "prerelease": true,
    "author": { "login": "someone" },
    "assets": [ { "name": "manifest.json" } ]
  },
  {
    "tag_name": "v$VER",
    "draft": false,
    "prerelease": false
  }
]
JSON

  rm -rf "$WORK/root"
  run_piped "$script" "$good"
  expect "piped default: exit code" "$RC" 0
  expect "piped default: installs the stable release" "$(readlink "$WORK/root/current")" "versions/$VER"
  expect "piped default: UPDATE_CHANNEL" "$(channel_of)" stable

  install "$script" "$good" --channel stable
  expect "--channel stable: exit code" "$RC" 0
  expect "--channel stable: installs the stable release" "$(readlink "$WORK/root/current")" "versions/$VER"
  expect "--channel stable: UPDATE_CHANNEL" "$(channel_of)" stable

  install "$script" "$good" --channel beta
  expect "--channel beta: exit code" "$RC" 0
  expect "--channel beta: picks the newer rc" "$(readlink "$WORK/root/current")" "versions/$RC_VER"
  expect "--channel beta: UPDATE_CHANNEL" "$(channel_of)" beta
  if [ -x "$WORK/root/versions/$RC_VER/cloud_home" ]; then ok "--channel beta: rc binary placed"; else bad "--channel beta: no rc binary ($OUT)"; fi

  rm -rf "$WORK/root"
  run_piped "$script" "$good" --channel beta
  expect "piped --channel beta: exit code" "$RC" 0
  expect "piped --channel beta: picks the newer rc" "$(readlink "$WORK/root/current")" "versions/$RC_VER"
  expect "piped --channel beta: UPDATE_CHANNEL" "$(channel_of)" beta

  install "$script" "$good" --channel=beta
  expect "--channel=beta: picks the newer rc" "$(readlink "$WORK/root/current")" "versions/$RC_VER"

  install "$script" "$good" --version "$VER"
  expect "--version $VER: exit code" "$RC" 0
  expect "--version $VER: installs that release" "$(readlink "$WORK/root/current")" "versions/$VER"
  expect "--version $VER: UPDATE_CHANNEL" "$(channel_of)" stable

  install "$script" "$good" --version "$RC_VER"
  expect "--version $RC_VER: installs that release" "$(readlink "$WORK/root/current")" "versions/$RC_VER"
  expect "--version $RC_VER: UPDATE_CHANNEL follows the pre-release" "$(channel_of)" beta

  rm -rf "$WORK/root"
  run_piped "$script" "$good" --version "v$VER"
  expect "piped --version v$VER: installs that release" "$(readlink "$WORK/root/current")" "versions/$VER"

  install "$script" "$good" --version 8.8.8
  refused "--version of a release that does not exist" 下载清单失败

  # A release whose signed manifest names another version than the one asked for.
  mkdir -p "$MIRROR/download/v7.7.7"
  cp "$MIRROR/download/v$RC_VER"/* "$MIRROR/download/v7.7.7"/
  install "$script" "$good" --version 7.7.7
  refused "--version against a manifest of another version" 不符

  echo "-- bad usage"
  usage_error "unknown option" 未知选项 --bogus
  usage_error "--channel with an unknown value" "stable 或 beta" --channel gamma
  usage_error "--channel without a value" "需要参数" --channel
  usage_error "--version without a value" "需要参数" --version
  usage_error "--version without patch part" "格式" --version 1.2
  usage_error "--version with junk" "格式" --version "1.2.3; rm -rf /"
  usage_error "--channel together with --version" "不能同时使用" --channel beta --version "$VER"

  echo "-- truncated download runs nothing"
  local total cut before main_line
  main_line="$(grep -n "^main() {" "$script" | cut -d: -f1)"
  total="$(wc -l < "$script" | tr -d ' ')"
  for cut in $((main_line + 3)) $((main_line + 40)) $((total / 2)) $((total - 3)); do
    head -n "$cut" "$script" > "$WORK/truncated.sh"
    rm -rf "$WORK/root"
    before="$(mirror_requests)"
    run_piped "$WORK/truncated.sh" "$good" --channel beta
    if [ "$RC" != 0 ]; then ok "truncated at line $cut: syntax error, exits non-zero"; else bad "truncated at line $cut: exited 0 ($OUT)"; fi
    if [ ! -e "$WORK/root" ]; then ok "truncated at line $cut: nothing created"; else bad "truncated at line $cut: root created"; fi
    expect "truncated at line $cut: no network" "$(mirror_requests)" "$before"
  done
  # Only the final `main "$@"` line missing: parses fine, defines the function, runs nothing.
  sed '$d' "$script" > "$WORK/truncated.sh"
  rm -rf "$WORK/root"
  before="$(mirror_requests)"
  run_piped "$WORK/truncated.sh" "$good" --channel beta
  if [ ! -e "$WORK/root" ]; then ok "last line cut: nothing created"; else bad "last line cut: root created"; fi
  expect "last line cut: no network" "$(mirror_requests)" "$before"

  echo "-- signature still mandatory under beta and --version"
  publish "$dist_rc" "$RC_VER" "$MIRROR/download/v$RC_VER" "$WORK/key-other/key.sec" "$URL/download/v$RC_VER"
  install "$script" "$good" --channel beta
  refused "beta, manifest signed with another key" 签名校验失败
  install "$script" "$good" --version "$RC_VER"
  refused "--version, manifest signed with another key" 签名校验失败
  install "$script" "" --channel beta
  refused "beta, throwaway signature against the built-in key" 签名校验失败
  rm -f "$MIRROR/download/v$RC_VER/manifest.json.minisig"
  install "$script" "$good" --version "$RC_VER"
  refused "--version, signature file missing" 下载清单签名失败

  echo "-- refusals"
  python3 -I - "$STABLE/manifest.json" <<'PY'
import sys
p = sys.argv[1]
s = open(p).read()
open(p, "w").write(s.replace('"size":', '"size": 1,\n      "x":', 1))
PY
  install "$script" "$good"
  refused "tampered manifest" 签名校验失败

  publish "$dist" "$VER" "$STABLE" "$WORK/key-other/key.sec" "$URL"
  install "$script" "$good"
  refused "manifest signed with another key" 签名校验失败

  install "$script" ""
  refused "throwaway signature against the built-in key" 签名校验失败

  publish "$dist" "$VER" "$STABLE" "$WORK/key-good/key.sec" "$URL"
  python3 -I - "$STABLE/cloud_home-$VER-$target.tar.gz" <<'PY'
import sys
p = sys.argv[1]
b = bytearray(open(p, "rb").read())
b[len(b) // 2] ^= 0xFF
open(p, "wb").write(b)
PY
  install "$script" "$good"
  refused "tampered package" "sha256 不符"

  make_pkg "$WORK/dist-other" "$VER" some-other-target "$WORK/bin"
  publish "$WORK/dist-other" "$VER" "$STABLE" "$WORK/key-good/key.sec" "$URL"
  install "$script" "$good"
  refused "no package for this machine" "没有 $target 的安装包"

  fake_binary "$WORK/bin-bad" "0.0.1" "$target"
  rm -rf "$WORK/dist-bad"
  make_pkg "$WORK/dist-bad" "$VER" "$target" "$WORK/bin-bad"
  publish "$WORK/dist-bad" "$VER" "$STABLE" "$WORK/key-good/key.sec" "$URL"
  install "$script" "$good"
  refused "binary whose self-test reports another version" 自检失败
}

suite "linux" "$REPO/packaging/linux/install.sh" "$([ "$(uname -m)" = x86_64 ] && echo x86_64-unknown-linux-musl || echo aarch64-unknown-linux-musl)"
if [ "$(uname -s)-$(uname -m)" = Darwin-arm64 ]; then
  suite "macos" "$REPO/packaging/macos/install.sh" aarch64-apple-darwin
else
  echo "== macos: skipped, needs an Apple silicon Mac"
fi
summary
