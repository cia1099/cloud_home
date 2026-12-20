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

# ---- LAN access, mDNS name, printed addresses (R-118) ----
# Stubs on PATH: apt-get / systemctl only log their arguments (to $WORK/stub.log); hostname / ip (Linux) and scutil /
# ipconfig (macOS) report a fixed host name and a fixed set of addresses (loopback, a public one, then 192.168.1.23).
make_lan_stubs() {
  local d="$WORK/stubs"
  rm -rf "$d"
  mkdir -p "$d"
  printf '#!/bin/sh\necho "apt-get $*" >> "%s"\n' "$WORK/stub.log" > "$d/apt-get"
  printf '#!/bin/sh\necho "systemctl $*" >> "%s"\n' "$WORK/stub.log" > "$d/systemctl"
  printf '#!/bin/sh\n[ "$1" = -s ] && echo homebox || echo homebox.lan\n' > "$d/hostname"
  printf '#!/bin/sh\necho "1: lo    inet 127.0.0.1/8 scope host lo"\necho "2: eth0    inet 203.0.113.9/24 brd 203.0.113.255 scope global eth0"\necho "3: eth1    inet 192.168.1.23/24 brd 192.168.1.255 scope global eth1"\n' > "$d/ip"
  printf '#!/bin/sh\n[ "$1" = --get ] && [ "$2" = LocalHostName ] && echo homebox\n' > "$d/scutil"
  printf '#!/bin/sh\n[ "$2" = en0 ] && echo 192.168.1.23\n' > "$d/ipconfig"
  chmod +x "$d"/*
}
# lan_run <script> <tty answers or empty for no terminal> [options]: fresh root, stubs first on PATH, avahi step enabled.
lan_run() {
  local script="$1" answers="$2"
  shift 2
  rm -rf "$WORK/root"
  : > "$WORK/stub.log"
  local env=(PATH="$WORK/stubs:$PATH" INSTALL_AVAHI=1 UPDATE_ROOT="$WORK/root" CLOUD_HOME_BASE_URL="$URL"
    CLOUD_HOME_PUBLIC_KEY="$(cat "$WORK/key-good/pubkey.txt")")
  if [ -n "$answers" ]; then
    # shellcheck disable=SC2059
    printf "$answers" > "$WORK/tty"
    OUT="$(env "${env[@]}" INSTALL_TTY="$WORK/tty" bash "$script" --no-system "$@" 2>&1)"
  else
    OUT="$(env "${env[@]}" bash "$script" --no-system "$@" 2>&1 < /dev/null)"
  fi
  RC=$?
}
lan_tests() {
  local name="$1" script="$2" env_file="$WORK/root/.env"
  echo "-- LAN access and addresses ($name)"
  make_lan_stubs
  # Linux only: the avahi step needs a PATH without a real avahi-daemon / apt-get to prove the "missing" branches.
  local real_avahi="" real_apt=""
  command -v avahi-daemon >/dev/null && real_avahi=1
  command -v apt-get >/dev/null && real_apt=1

  lan_run "$script" ""
  expect "$name lan: exit code" "$RC" 0
  expect "$name lan: no terminal opens the LAN in the new .env" "$(sed -n 's/^SERVER_HOST=//p' "$env_file")" 0.0.0.0
  expect "$name lan: SERVER_HOST written once" "$(grep -c '^SERVER_HOST=' "$env_file")" 1
  case "$OUT" in *"SERVER_HOST=0.0.0.0"*"--local-only"*) ok "$name lan: says it opened the LAN and how to undo it" ;; *) bad "$name lan: no explanation: $OUT" ;; esac
  case "$OUT" in *"http://homebox.local:8080"*) ok "$name lan: prints the .local address" ;; *) bad "$name lan: no .local address: $OUT" ;; esac
  case "$OUT" in *"http://192.168.1.23:8080"*) ok "$name lan: prints the first private IPv4" ;; *) bad "$name lan: no IP address: $OUT" ;; esac
  case "$(printf '%s\n' "$OUT" | tail -n 3)" in *"「需要批准」"*) ok "$name lan: last lines say the first account is accepted, then Needs Approval" ;; *) bad "$name lan: no registration note at the end: $OUT" ;; esac
  case "$OUT" in *203.0.113.9*) bad "$name lan: printed a public address" ;; *) ok "$name lan: public address not printed" ;; esac

  lan_run "$script" "" --local-only
  expect "$name --local-only: SERVER_HOST stays on loopback" "$(sed -n 's/^SERVER_HOST=//p' "$env_file")" 127.0.0.1
  case "$OUT" in *"只监听本机"*) ok "$name --local-only: says it listens on this machine only" ;; *) bad "$name --local-only: no message: $OUT" ;; esac
  case "$OUT" in *"homebox.local"*) bad "$name --local-only: printed a .local address" ;; *) ok "$name --local-only: no LAN address printed" ;; esac
  if [ -z "$(cat "$WORK/stub.log")" ]; then ok "$name --local-only: no avahi, no apt-get"; else bad "$name --local-only: touched the system: $(cat "$WORK/stub.log")"; fi

  # An existing .env is never touched, whatever the LAN default is.
  rm -rf "$WORK/root"
  mkdir -p "$WORK/root"
  printf 'JWT_SECRET=keep-me\nSERVER_PORT=9191\n' > "$env_file"
  : > "$WORK/stub.log"
  OUT="$(PATH="$WORK/stubs:$PATH" INSTALL_AVAHI=1 UPDATE_ROOT="$WORK/root" CLOUD_HOME_BASE_URL="$URL" \
    CLOUD_HOME_PUBLIC_KEY="$(cat "$WORK/key-good/pubkey.txt")" bash "$script" --no-system 2>&1 < /dev/null)"
  case "$OUT" in *"「需要批准」"*) bad "$name lan: existing .env: printed the new-box registration note" ;; *) ok "$name lan: existing .env: no new-box registration note" ;; esac
  expect "$name lan: existing .env kept byte for byte" "$(cat "$env_file")" "$(printf 'JWT_SECRET=keep-me\nSERVER_PORT=9191')"
  case "$OUT" in *"只监听本机"*"9191"* | *"127.0.0.1:9191"*) ok "$name lan: existing .env without SERVER_HOST reads as local-only, port 9191" ;; *) bad "$name lan: wrong report for the existing .env: $OUT" ;; esac
  if [ -z "$(cat "$WORK/stub.log")" ]; then ok "$name lan: existing .env: no avahi, no apt-get"; else bad "$name lan: existing .env touched the system"; fi

  if [ "$name" = linux ]; then
    if [ -n "$real_avahi" ] || [ -n "$real_apt" ]; then
      echo "  SKIP  avahi branches: this machine has a real avahi-daemon or apt-get on PATH"
    else
      lan_run "$script" ""
      case "$(cat "$WORK/stub.log")" in
        *"apt-get install -y avahi-daemon"*"systemctl enable --now avahi-daemon"*) ok "avahi missing: installed with apt-get and enabled" ;;
        *) bad "avahi missing: expected apt-get + systemctl, log: $(cat "$WORK/stub.log")" ;;
      esac
      case "$OUT" in *"没有终端可询问"*"avahi-daemon"*) ok "avahi missing, no terminal: says what it does" ;; *) bad "avahi missing: no explanation: $OUT" ;; esac

      lan_run "$script" 'n\ny\nn\nn\n'
      expect "avahi declined: apt-get not called" "$(grep -c apt-get "$WORK/stub.log")" 0
      case "$OUT" in *"已跳过 avahi"*) ok "avahi declined: says how to install it later" ;; *) bad "avahi declined: no message: $OUT" ;; esac
      case "$OUT" in *"http://192.168.1.23:8080"*) ok "avahi declined: IP address still printed" ;; *) bad "avahi declined: no IP address" ;; esac

      lan_run "$script" 'n\ny\ny\nn\n'
      case "$(cat "$WORK/stub.log")" in *"apt-get install -y avahi-daemon"*) ok "avahi accepted on the prompt: installed" ;; *) bad "avahi accepted: not installed: $OUT" ;; esac

      # avahi present: a stub avahi-daemon on PATH means nothing is installed.
      printf '#!/bin/sh\n' > "$WORK/stubs/avahi-daemon"
      chmod +x "$WORK/stubs/avahi-daemon"
      lan_run "$script" ""
      expect "avahi present: apt-get not called" "$(cat "$WORK/stub.log")" ""
      case "$OUT" in *"avahi-daemon 已安装"*) ok "avahi present: says so" ;; *) bad "avahi present: no message: $OUT" ;; esac
      rm -f "$WORK/stubs/avahi-daemon"

      # No apt-get (not Debian/Ubuntu): prints how to install it, installs nothing.
      mv "$WORK/stubs/apt-get" "$WORK/apt-get.hidden"
      lan_run "$script" ""
      case "$OUT" in *"没有 apt-get"*"systemctl enable --now avahi-daemon"*) ok "no apt-get: prints how to install avahi" ;; *) bad "no apt-get: no instructions: $OUT" ;; esac
      expect "no apt-get: nothing run" "$(cat "$WORK/stub.log")" ""
      mv "$WORK/apt-get.hidden" "$WORK/stubs/apt-get"
    fi
  fi
}

# ---- uninstall (R-109) ----
# Stubs for the one system command the --no-system uninstall still calls (findmnt) plus lsblk (volume label).
SHIMS="$WORK/shims"
mkdir -p "$SHIMS"
shim() { printf '#!/bin/sh\n%s\n' "$2" > "$SHIMS/$1"; chmod +x "$SHIMS/$1"; }
# findmnt --verify fails on a tab file without a "# cloud_home" line when FAKE_VERIFY_FAIL is set (the file the
# uninstall writes) and passes on the backup; findmnt -rno SOURCE <dir> reports a mounted drive when FAKE_MOUNTED is set.
shim findmnt 'case "$1" in
  --verify) [ -n "$FAKE_VERIFY_FAIL" ] && ! grep -q "# cloud_home" "$3" && { echo "fake: bad line"; exit 1; }; exit 0 ;;
  *) [ -n "$FAKE_MOUNTED" ] && echo /dev/fake1; exit 0 ;;
esac'
shim lsblk '[ -n "$FAKE_LABEL" ] && echo "$FAKE_LABEL"; exit 0'
UN_FSTAB_BASE='# /etc/fstab
UUID=sys-uuid-0000 / ext4 errors=remount-ro 0 1
/dev/other /srv/cloud_home_backup ext4 defaults 0 0'
UN_ENV=(PATH="$SHIMS:$PATH" UPDATE_ROOT="$WORK/root" FSTAB_FILE="$WORK/etc/fstab" SYSTEMD_DIR="$WORK/etc/systemd"
  UNINSTALL_BACKUP_DIR="$WORK/bak" LAUNCHD_DIR="$WORK/launchd" VOLUMES_DIR="$WORK/vols")
# un_run <script> [options]: --uninstall --no-system against $WORK; answers come from $UN_TTY (default: no terminal).
un_run() {
  local script="$1"
  shift
  OUT="$(env "${UN_ENV[@]}" INSTALL_TTY="${UN_TTY:-$WORK/no-such-tty}" bash "$script" --no-system --uninstall "$@" 2>&1)"
  RC=$?
}
# un_piped <script> [options]: the same as `curl ... | sudo bash -s -- --uninstall [options]`.
un_piped() {
  local script="$1"
  shift
  OUT="$(cat "$script" | env "${UN_ENV[@]}" INSTALL_TTY="${UN_TTY:-$WORK/no-such-tty}" bash -s -- --no-system --uninstall "$@" 2>&1)"
  RC=$?
}
un_count() { find "$WORK/bak" -type f 2>/dev/null | wc -l | tr -d ' '; }
un_exists() { if [ -e "$2" ]; then ok "$1"; else bad "$1 (missing: $2)"; fi; }
un_gone() { if [ ! -e "$2" ]; then ok "$1"; else bad "$1 (still there: $2)"; fi; }

# un_world <name> <script> <good key>: fresh install plus what the system part would have written.
# Linux: fstab line "# cloud_home", unit, drop-in, created-mount-points, and a drive with data at $UN_MP.
# macOS: plist and a volume with data under $WORK/vols.
un_world() {
  local name="$1" script="$2" good="$3"
  install "$script" "$good"
  [ "$RC" = 0 ] || die "un_world: install failed: $OUT"
  cp "$WORK/root/.env" "$WORK/env.orig"
  rm -rf "$WORK/etc" "$WORK/bak" "$WORK/launchd" "$WORK/vols" "$WORK/mnt"
  if [ "$name" = linux ]; then
    UN_MP="$WORK/mnt/cloud_home"
    UN_DATA="$UN_MP/cloud_home_data"
    mkdir -p "$WORK/etc/systemd/cloud_home.service.d" "$UN_DATA"
    printf '%s\nUUID=AAAA-1111 %s exfat defaults,nofail 0 0 # cloud_home\n' "$UN_FSTAB_BASE" "$UN_MP" > "$WORK/etc/fstab"
    cp "$WORK/etc/fstab" "$WORK/fstab.orig"
    echo unit > "$WORK/etc/systemd/cloud_home.service"
    printf '[Unit]\nRequiresMountsFor=%s\n' "$UN_MP" > "$WORK/etc/systemd/cloud_home.service.d/drive.conf"
    printf '%s\n' "$UN_MP" > "$WORK/etc/systemd/cloud_home.service.d/created-mount-points"
  else
    UN_MP="$WORK/vols/Expansion"
    UN_DATA="$UN_MP/cloud_home_data"
    mkdir -p "$WORK/launchd" "$UN_DATA"
    echo plist > "$WORK/launchd/com.cloudhome.server.plist"
  fi
  echo "family photo" > "$UN_DATA/photo.bin"
}
un_service_gone() { # <name>
  if [ "$1" = linux ]; then
    un_gone "unit file removed" "$WORK/etc/systemd/cloud_home.service"
    un_gone "drop-in directory removed" "$WORK/etc/systemd/cloud_home.service.d"
  else
    un_gone "LaunchDaemon plist removed" "$WORK/launchd/com.cloudhome.server.plist"
  fi
}
un_untouched() { # <name> <description>: a refused or cancelled purge changed nothing
  un_exists "$2: install root intact" "$WORK/root/current"
  un_exists "$2: data intact" "$UN_DATA/photo.bin"
  if [ "$1" = linux ]; then
    un_exists "$2: unit intact" "$WORK/etc/systemd/cloud_home.service"
    expect "$2: fstab unchanged" "$(cmp -s "$WORK/etc/fstab" "$WORK/fstab.orig" && echo same || echo changed)" same
  else
    un_exists "$2: plist intact" "$WORK/launchd/com.cloudhome.server.plist"
  fi
  expect "$2: no .env backup written" "$(un_count)" 0
}

uninstall_tests() { # uninstall_tests <name> <script> <good key>
  local name="$1" script="$2" good="$3" before secret ans
  echo "-- uninstall"
  FAKE_MOUNTED=1
  export FAKE_MOUNTED
  unset FAKE_VERIFY_FAIL FAKE_LABEL

  un_world "$name" "$script" "$good"
  secret="$(sed -n 's/^JWT_SECRET=//p' "$WORK/env.orig")"
  un_run "$script"
  expect "uninstall: exit code" "$RC" 0
  un_gone "uninstall: install root removed" "$WORK/root"
  un_service_gone "$name"
  expect "uninstall: one .env backup" "$(un_count)" 1
  expect "uninstall: .env backup is a copy of the original" "$(cat "$WORK"/bak/cloud_home.env.bak-* | cmp - "$WORK/env.orig" && echo same)" same
  expect "uninstall: .env backup mode" "$(perms "$(ls "$WORK"/bak/cloud_home.env.bak-* | head -1)")" 600
  case "$OUT" in *"$WORK/bak/cloud_home.env.bak-"*) ok "uninstall: prints where the .env copy went" ;; *) bad "uninstall: backup path not printed: $OUT" ;; esac
  case "$OUT" in *"$secret"*) bad "uninstall: JWT_SECRET leaked into the output" ;; *) ok "uninstall: JWT_SECRET not printed" ;; esac
  un_exists "uninstall: drive data kept by default" "$UN_DATA/photo.bin"
  case "$OUT" in *"$UN_DATA"*) ok "uninstall: says where the data is" ;; *) bad "uninstall: data location not printed: $OUT" ;; esac
  case "$OUT" in *"在同一块硬盘上重新安装"*) ok "uninstall: says a reinstall on the same drive picks the data up" ;; *) bad "uninstall: no reinstall hint: $OUT" ;; esac
  if [ "$name" = linux ]; then
    expect "uninstall: no marked fstab line left" "$(grep -c '# cloud_home$' "$WORK/etc/fstab")" 0
    expect "uninstall: other fstab lines (even ones mentioning cloud_home) untouched" \
      "$(cat "$WORK/etc/fstab")" "$UN_FSTAB_BASE"
    expect "uninstall: fstab backup is the original" "$(cat "$WORK"/etc/fstab.cloud_home.bak.* | cmp - "$WORK/fstab.orig" && echo same)" same
    un_exists "uninstall: non-empty mount point kept" "$UN_MP"
    case "$OUT" in *"不是空的"*) ok "uninstall: says the mount point is kept because it is not empty" ;; *) bad "uninstall: no mount-point message: $OUT" ;; esac
  fi

  # Twice: nothing left, nothing to do, no new backup, still exit 0.
  before="$(un_count)"
  un_run "$script"
  expect "uninstall twice: exit code" "$RC" 0
  case "$OUT" in *无事可做*) ok "uninstall twice: says there is nothing to do" ;; *) bad "uninstall twice: expected 无事可做, got: $OUT" ;; esac
  expect "uninstall twice: no new backup" "$(un_count)" "$before"
  un_exists "uninstall twice: drive data still there" "$UN_DATA/photo.bin"

  # Reinstall on the same drive: the data is still there for the new install to find.
  install "$script" "$good"
  expect "reinstall after uninstall: exit code" "$RC" 0
  expect "reinstall after uninstall: current link" "$(readlink "$WORK/root/current")" "versions/$VER"
  un_exists "reinstall after uninstall: drive data still there" "$UN_DATA/photo.bin"

  # Half-installed: a root without current/.env, nothing else.
  rm -rf "$WORK/root" "$WORK/etc" "$WORK/bak" "$WORK/launchd"
  mkdir -p "$WORK/root/versions/0.0.1"
  un_run "$script"
  expect "half-installed box: exit code" "$RC" 0
  un_gone "half-installed box: root removed" "$WORK/root"
  un_run "$script"
  case "$OUT" in *无事可做*) ok "half-installed box, second run: nothing to do" ;; *) bad "half-installed box, second run: $OUT" ;; esac

  echo "-- uninstall --purge-data"
  # No terminal: refuse, delete nothing, exit non-zero (also in the piped form).
  un_world "$name" "$script" "$good"
  un_run "$script" --purge-data
  if [ "$RC" != 0 ]; then ok "purge without terminal: exits non-zero"; else bad "purge without terminal: exit 0"; fi
  case "$OUT" in *"没有可用的终端"*) ok "purge without terminal: says why" ;; *) bad "purge without terminal: $OUT" ;; esac
  un_untouched "$name" "purge without terminal"
  un_piped "$script" --purge-data
  if [ "$RC" != 0 ]; then ok "piped purge without terminal: exits non-zero"; else bad "piped purge without terminal: exit 0"; fi
  un_untouched "$name" "piped purge without terminal"

  # Wrong answers cancel before anything is touched.
  for ans in "" "no" "delete" "yes"; do
    printf '%s\n' "$ans" > "$WORK/tty"
    UN_TTY="$WORK/tty" un_run "$script" --purge-data
    if [ "$RC" != 0 ]; then ok "purge answered '$ans': exits non-zero"; else bad "purge answered '$ans': exit 0"; fi
    un_untouched "$name" "purge answered '$ans'"
  done
  : > "$WORK/tty"
  UN_TTY="$WORK/tty" un_run "$script" --purge-data
  un_untouched "$name" "purge with an empty tty"

  # --purge-data alone, or --uninstall with --channel, is a usage error.
  OUT="$(env "${UN_ENV[@]}" bash "$script" --no-system --purge-data 2>&1)"; RC=$?
  expect "--purge-data without --uninstall: exit code" "$RC" 2
  OUT="$(env "${UN_ENV[@]}" bash "$script" --no-system --uninstall --channel beta 2>&1)"; RC=$?
  expect "--uninstall with --channel: exit code" "$RC" 2
  un_untouched "$name" "usage errors"

  # DELETE: only cloud_home_data goes; the rest of the drive stays.
  echo "not ours" > "$UN_MP/vacation.mov"
  printf 'DELETE\n' > "$WORK/tty"
  UN_TTY="$WORK/tty" un_run "$script" --purge-data
  expect "purge DELETE: exit code" "$RC" 0
  un_gone "purge DELETE: cloud_home_data removed" "$UN_DATA"
  un_exists "purge DELETE: other files on the drive kept" "$UN_MP/vacation.mov"
  un_gone "purge DELETE: install root removed" "$WORK/root"
  case "$OUT" in *"永久删除"*) ok "purge DELETE: says it deleted" ;; *) bad "purge DELETE: $OUT" ;; esac

  # Piped, answered with the drive label / volume name; an emptied drive loses the mount point setup-drive created.
  un_world "$name" "$script" "$good"
  FAKE_LABEL=Expansion
  export FAKE_LABEL
  printf 'Expansion\n' > "$WORK/tty"
  UN_TTY="$WORK/tty" un_piped "$script" --purge-data
  unset FAKE_LABEL
  expect "piped purge with the label: exit code" "$RC" 0
  un_gone "piped purge with the label: cloud_home_data removed" "$UN_DATA"
  un_gone "piped purge with the label: install root removed" "$WORK/root"
  if [ "$name" = linux ]; then un_gone "purge: empty mount point created by setup-drive removed" "$UN_MP"; fi

  if [ "$name" = linux ]; then
    echo "-- uninstall: fstab restore"
    un_world "$name" "$script" "$good"
    FAKE_VERIFY_FAIL=1
    export FAKE_VERIFY_FAIL
    un_run "$script"
    if [ "$RC" != 0 ]; then ok "bad fstab: exits non-zero"; else bad "bad fstab: exit 0"; fi
    case "$OUT" in *"还原为备份"*) ok "bad fstab: says it restored the backup" ;; *) bad "bad fstab: $OUT" ;; esac
    expect "bad fstab: fstab restored byte for byte" "$(cmp -s "$WORK/etc/fstab" "$WORK/fstab.orig" && echo same || echo changed)" same
    un_exists "bad fstab: install root not removed" "$WORK/root/current"
    un_exists "bad fstab: data intact" "$UN_DATA/photo.bin"
    unset FAKE_VERIFY_FAIL
    un_run "$script"
    expect "bad fstab fixed, rerun: exit code" "$RC" 0
    expect "bad fstab fixed, rerun: marked line removed" "$(grep -c '# cloud_home$' "$WORK/etc/fstab")" 0
    un_gone "bad fstab fixed, rerun: install root removed" "$WORK/root"

    # Drive not mounted: --purge-data cannot see the data, so it refuses instead of silently skipping.
    un_world "$name" "$script" "$good"
    unset FAKE_MOUNTED
    printf 'DELETE\n' > "$WORK/tty"
    UN_TTY="$WORK/tty" un_run "$script" --purge-data
    if [ "$RC" != 0 ]; then ok "purge, drive not mounted: exits non-zero"; else bad "purge, drive not mounted: exit 0"; fi
    un_untouched "$name" "purge, drive not mounted"
  fi
  unset FAKE_MOUNTED FAKE_VERIFY_FAIL FAKE_LABEL

  echo "-- --help"
  OUT="$(bash "$script" --help 2>&1)"; RC=$?
  expect "--help: exit code" "$RC" 0
  case "$OUT" in *--uninstall*--purge-data*) ok "--help documents --uninstall and --purge-data" ;; *) bad "--help lacks the uninstall options: $OUT" ;; esac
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

  expect "happy: no REGISTRATION_MODE written (the mode lives in the database)" "$(grep -c 'REGISTRATION_MODE=' "$WORK/root/.env")" 0
  expect "happy: MAPS_* keys only as commented placeholders" "$(grep -c '^MAPS_' "$WORK/root/.env")/$(grep -c '^# MAPS_' "$WORK/root/.env")" 0/4
  case "$OUT" in *REGISTRATION_MODE*) bad "happy: still mentions REGISTRATION_MODE: $OUT" ;; *) ok "happy: no REGISTRATION_MODE hint" ;; esac
  case "$OUT" in *"「管理」页"*) ok "happy: points at the Administration page" ;; *) bad "happy: no Administration page hint: $OUT" ;; esac

  # An existing .env is never overwritten.
  rm -rf "$WORK/root"
  mkdir -p "$WORK/root"
  printf 'JWT_SECRET=keep-me\nSERVER_HOST=127.0.0.1\n' > "$WORK/root/.env"
  run_install "$script" "$good"
  expect "existing .env: exit code" "$RC" 0
  expect "existing .env: kept byte for byte" "$(cat "$WORK/root/.env")" "$(printf 'JWT_SECRET=keep-me\nSERVER_HOST=127.0.0.1')"
  case "$OUT" in *"「管理」页"*) bad "existing .env: printed the first-install hint" ;; *) ok "existing .env: no first-install hint" ;; esac
  install "$script" "$good"

  run_install "$script" "$good"
  expect "rerun: exit code" "$RC" 0
  case "$OUT" in
    *不覆盖*) ok "rerun: existing install is not overwritten" ;;
    *) bad "rerun: expected the 'not overwritten' message, got: $OUT" ;;
  esac

  [ "$name" = linux ] && wizard

  lan_tests "$name" "$script"

  uninstall_tests "$name" "$script" "$good"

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
