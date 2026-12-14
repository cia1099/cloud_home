#!/usr/bin/env bash
# packaging/linux/setup-drive.sh 的运行时检查，纯桩测试：不需要 root、Linux 或真硬盘，Mac 上也能跑。
#
#   scripts/e2e_drive_setup.sh
#
# 用脚本文档里的测试钩子（FSTAB_FILE、SYSTEMD_DIR、SETUP_DRIVE_TTY）加一个放在 PATH 最前面的替身目录
# （lsblk、findmnt、mount、umount、systemctl、id、sudo），喂假的 lsblk 输出，检查 fstab 行、备份、幂等、
# 失败还原、拒绝场景与 drop-in 内容。
# 未覆盖：真实的内核挂载与权限（exfat/ntfs3 的 uid= 是否生效）——见 packaging/linux/setup-drive.sh 头部的
# 「手动真机验证」（loop 设备），它需要 Linux + root，所以不进 CI。
set -uo pipefail
# shellcheck source=scripts/e2e_lib.sh
. "$(dirname "${BASH_SOURCE[0]}")/e2e_lib.sh"

SCRIPT="$REPO/packaging/linux/setup-drive.sh"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
SHIMS="$WORK/shims"
mkdir -p "$SHIMS"
CALLS="$WORK/calls.log"

shim() { printf '#!/bin/sh\n%s\n' "$2" > "$SHIMS/$1"; chmod +x "$SHIMS/$1"; }
shim lsblk 'cat "$FAKE_LSBLK"'
# 只有带 "# cloud_home" 行的 fstab 才验证失败，像真实 findmnt 对坏行报错而对原 fstab 通过。
shim findmnt '[ "$1" = --verify ] || exit 0
[ -z "$FAKE_VERIFY_FAIL" ] && exit 0
if grep -q "# cloud_home" "$3"; then echo "fake: bad line"; exit 1; fi; exit 0'
shim mount '[ -n "$FAKE_MOUNT_FAIL" ] && { echo "mount: wrong fs type" >&2; exit 32; }
echo "mount $*" >> "$CALLS"; exit 0'
shim chown 'echo "chown $*" >> "$CALLS"; exit 0'
shim umount 'echo "umount $*" >> "$CALLS"; exit 0'
shim systemctl 'echo "systemctl $*" >> "$CALLS"
[ "$1" = is-active ] && exit 3
exit 0'
shim id 'case "$*" in
  -u) echo "${FAKE_UID:-0}" ;;
  "-u cloudhome") [ -n "$FAKE_NO_USER" ] && exit 1; echo 997 ;;
  "-g cloudhome") echo 996 ;;
  *) exit 1 ;;
esac'
shim sudo '[ -n "$FAKE_PROBE_FAIL" ] && { echo "touch: Permission denied" >&2; exit 1; }
[ "$1" = -u ] && shift 2
exec "$@"'
export CALLS

# row <name> <pkname> <type> <tran> <rm> <label> <fstype> <uuid> <mountpoint>：一行 lsblk -P 输出
row() {
  printf 'NAME="%s" PATH="/dev/%s" PKNAME="%s" TYPE="%s" TRAN="%s" RM="%s" HOTPLUG="%s" LABEL="%s" SIZE="1.8T" FSTYPE="%s" UUID="%s" MOUNTPOINT="%s"\n' \
    "$1" "$1" "$2" "$3" "$4" "$5" "$5" "$6" "$7" "$8" "$9"
}
# lsblk_with <fstype> <mountpoint> [label]：内置系统盘 sda + 一块 USB 盘 sdb（分区 sdb1 带给定文件系统）
lsblk_with() {
  {
    row sda "" disk sata 0 "" "" "" ""
    row sda1 sda part "" 0 "" vfat 1111-AAAA /boot/efi
    row sda2 sda part "" 0 "" ext4 sys-uuid-0000 /
    row sdb "" disk usb 1 "" "" "" ""
    row sdb1 sdb part "" 1 "${3:-Expansion}" "$1" 5A3C-77E1 "$2"
  } > "$WORK/lsblk.txt"
}

new_env() { # 每个用例一个干净的 fstab / systemd 目录 / 挂载点
  rm -rf "$WORK/etc" "$WORK/mnt"
  mkdir -p "$WORK/etc/systemd" "$WORK/mnt"
  printf '# /etc/fstab\nUUID=sys-uuid-0000 / ext4 errors=remount-ro 0 1\nUUID=1111-AAAA /boot/efi vfat umask=0077 0 1\n' > "$WORK/etc/fstab"
  cp "$WORK/etc/fstab" "$WORK/fstab.orig"
  : > "$CALLS"
}
MP="$WORK/mnt/cloud_home"
# run <环境变量...> -- <脚本参数...>：设置 OUT 与 RC
run() {
  local envs=()
  while [ "$1" != -- ]; do envs+=("$1"); shift; done
  shift
  OUT="$(env ${envs[@]+"${envs[@]}"} PATH="$SHIMS:$PATH" FAKE_LSBLK="$WORK/lsblk.txt" CALLS="$CALLS" \
    FSTAB_FILE="$WORK/etc/fstab" SYSTEMD_DIR="$WORK/etc/systemd" SETUP_DRIVE_TTY="$WORK/no-such-tty" \
    bash "$SCRIPT" "$@" 2>&1)"
  RC=$?
}
fstab_lines() { grep -c '# cloud_home$' "$WORK/etc/fstab"; }
has() { # has <描述> <文本> <片段>
  case "$2" in *"$3"*) ok "$1" ;; *) bad "$1: 找不到 '$3'，实际: $2" ;; esac
}
unchanged() { # unchanged <描述>
  if cmp -s "$WORK/etc/fstab" "$WORK/fstab.orig"; then ok "$1: fstab 未变"; else bad "$1: fstab 被改动"; fi
}

echo "== 每种文件系统的 fstab 行"
OPT_FAT="uid=997,gid=996,umask=027,nofail,x-systemd.device-timeout=10s"
OPT_NATIVE="defaults,nofail,x-systemd.device-timeout=10s"
for spec in "exfat exfat $OPT_FAT" "ntfs ntfs3 $OPT_FAT" "vfat vfat $OPT_FAT" "ext4 ext4 $OPT_NATIVE" "xfs xfs $OPT_NATIVE" "btrfs btrfs $OPT_NATIVE"; do
  set -- $spec
  new_env
  lsblk_with "$1" ""
  run -- --drive /dev/sdb1 --mount-point "$MP" --yes
  expect "$1: 退出码" "$RC" 0
  expect "$1: fstab 行" "$(grep '# cloud_home$' "$WORK/etc/fstab")" "UUID=5A3C-77E1 $MP $2 $3 0 0 # cloud_home"
  expect "$1: 原有行保留" "$(grep -vc '# cloud_home$' "$WORK/etc/fstab")" 3
  if ls "$WORK"/etc/fstab.cloud_home.bak.* >/dev/null 2>&1; then ok "$1: 已备份"; else bad "$1: 没有备份"; fi
  expect "$1: 备份内容 = 原 fstab" "$(cat "$WORK"/etc/fstab.cloud_home.bak.*)" "$(cat "$WORK/fstab.orig")"
  has "$1: 挂载了" "$(cat "$CALLS")" "mount $MP"
  has "$1: 输出 OK" "$OUT" "OK："
  case "$1" in
    ext4 | xfs | btrfs) has "$1: chown 挂载点" "$(cat "$CALLS")" "chown cloudhome:cloudhome $MP" ;;
    *) case "$(cat "$CALLS")" in *chown*) bad "$1: 不该 chown" ;; *) ok "$1: 不 chown（属主由挂载选项决定）" ;; esac ;;
  esac
done

echo "== drop-in 与服务"
new_env; lsblk_with exfat ""
: > "$WORK/etc/systemd/cloud_home.service"
run -- --drive /dev/sdb1 --mount-point "$MP" --yes
expect "drop-in 内容" "$(cat "$WORK/etc/systemd/cloud_home.service.d/drive.conf")" "[Unit]
RequiresMountsFor=$MP"
has "daemon-reload 与重启" "$(cat "$CALLS")" "systemctl daemon-reload"
has "重启服务" "$(cat "$CALLS")" "systemctl restart cloud_home.service"
expect "记下挂载点是脚本新建的（卸载据此删空目录）" "$(cat "$WORK/etc/systemd/cloud_home.service.d/created-mount-points")" "$MP"
run -- --drive /dev/sdb1 --mount-point "$MP" --yes
expect "再运行不重复记录" "$(grep -c . "$WORK/etc/systemd/cloud_home.service.d/created-mount-points")" 1
new_env; lsblk_with exfat ""; mkdir -p "$MP"
run -- --drive /dev/sdb1 --mount-point "$MP" --yes
if [ ! -e "$WORK/etc/systemd/cloud_home.service.d/created-mount-points" ]; then ok "挂载点本来就在：不记录，卸载时不会删它"; else bad "挂载点本来就在却被记成新建"; fi
new_env; lsblk_with exfat ""
run -- --drive /dev/sdb1 --mount-point "$MP" --yes
case "$(cat "$CALLS")" in *"restart"*) bad "没有 unit 文件却重启" ;; *) ok "没有 unit 文件则不重启" ;; esac

echo "== 幂等"
new_env; lsblk_with exfat ""
run -- --drive /dev/sdb1 --mount-point "$MP" --yes
cp "$WORK/etc/fstab" "$WORK/fstab.after1"
run -- --drive /dev/sdb1 --mount-point "$MP" --yes
expect "第二次退出码" "$RC" 0
expect "只有一行标记行" "$(fstab_lines)" 1
if cmp -s "$WORK/etc/fstab" "$WORK/fstab.after1"; then ok "第二次 fstab 不变"; else bad "第二次 fstab 变了"; fi
has "第二次说明无需修改" "$OUT" "无需修改"
# 换一块盘：替换自己的行，不动别的行
lsblk_with ext4 "" Other
sed -i.bak 's/5A3C-77E1/9999-ZZZZ/g' "$WORK/lsblk.txt"; rm -f "$WORK/lsblk.txt.bak"
run -- --drive /dev/sdb1 --mount-point "$MP" --yes
expect "换盘后仍只有一行" "$(fstab_lines)" 1
has "换盘后是新 UUID" "$(cat "$WORK/etc/fstab")" "UUID=9999-ZZZZ $MP ext4"
expect "换盘后别的行仍在" "$(grep -vc '# cloud_home$' "$WORK/etc/fstab")" 3

echo "== 桌面自动挂载"
new_env; lsblk_with exfat /media/otto/Expansion
run -- --drive /dev/sdb1 --mount-point "$MP" --yes
expect "退出码" "$RC" 0
has "先卸载自动挂载点" "$(cat "$CALLS")" "umount /media/otto/Expansion"
has "说明原因" "$OUT" "桌面系统已把这块盘自动挂载"
new_env; lsblk_with exfat /mnt/manual
run -- --drive /dev/sdb1 --mount-point "$MP" --yes
expect "手动挂载在别处: 退出码" "$RC" 1
has "手动挂载在别处: 提示 umount" "$OUT" "请先手动 umount /mnt/manual"
unchanged "手动挂载在别处"

echo "== 拒绝"
new_env; lsblk_with exfat ""
run FAKE_UID=1000 -- --drive /dev/sdb1 --mount-point "$MP" --yes
expect "非 root: 退出码" "$RC" 1; has "非 root: 说明" "$OUT" "请用 root"; unchanged "非 root"
run -- --drive /dev/sda2 --mount-point "$MP" --yes
expect "根分区: 退出码" "$RC" 1; has "根分区: 说明" "$OUT" "系统目录"; unchanged "根分区"
run -- --drive /dev/sda1 --mount-point "$MP" --yes
expect "系统盘上的 EFI 分区: 退出码" "$RC" 1; has "系统盘上的 EFI 分区" "$OUT" "系统目录"
run -- --drive /dev/sdb --mount-point "$MP" --yes
expect "整块盘(无文件系统): 退出码" "$RC" 1; has "整块盘" "$OUT" "没有文件系统"; unchanged "整块盘"
run -- --drive /dev/nope --mount-point "$MP" --yes
expect "不存在的设备: 退出码" "$RC" 1; has "不存在的设备" "$OUT" "找不到设备"
lsblk_with iso9660 ""
run -- --drive /dev/sdb1 --mount-point "$MP" --yes
expect "不支持的文件系统: 退出码" "$RC" 1; has "不支持的文件系统" "$OUT" "不支持的文件系统 iso9660"; has "保证不格式化" "$OUT" "不会格式化"; unchanged "不支持的文件系统"
lsblk_with exfat ""
run FAKE_NO_USER=1 -- --drive /dev/sdb1 --mount-point "$MP" --yes
expect "没有 cloudhome: 退出码" "$RC" 1; has "没有 cloudhome" "$OUT" "install.sh"
run -- --drive /dev/sdb1 --mount-point /media/otto/x --yes
expect "挂载点在用户目录下: 退出码" "$RC" 1; has "挂载点在用户目录下" "$OUT" "不能放在用户目录"
run -- --drive /dev/sdb1 --mount-point "$MP" --bogus
expect "未知选项: 退出码" "$RC" 2
printf 'UUID=5A3C-77E1 /somewhere exfat defaults 0 0\n' >> "$WORK/etc/fstab"
cp "$WORK/etc/fstab" "$WORK/fstab.orig"
run -- --drive /dev/sdb1 --mount-point "$MP" --yes
expect "与手写行冲突: 退出码" "$RC" 1; has "与手写行冲突" "$OUT" "手写的配置"; unchanged "与手写行冲突"
new_env; lsblk_with exfat ""
run -- --drive /dev/sdb1 --mount-point "$MP"
expect "无终端也没有 --yes: 退出码" "$RC" 1; has "无终端也没有 --yes" "$OUT" "--yes"; unchanged "无终端也没有 --yes"
run -- --mount-point "$MP" --yes
expect "无终端也没有 --drive: 退出码" "$RC" 1; has "无终端也没有 --drive" "$OUT" "--drive"

echo "== 失败时还原 fstab"
new_env; lsblk_with exfat ""
run FAKE_VERIFY_FAIL=1 -- --drive /dev/sdb1 --mount-point "$MP" --yes
expect "findmnt 报错: 退出码" "$RC" 1; has "findmnt 报错" "$OUT" "没通过 findmnt --verify"; unchanged "findmnt 报错"
run FAKE_MOUNT_FAIL=1 -- --drive /dev/sdb1 --mount-point "$MP" --yes
expect "mount 失败: 退出码" "$RC" 1; has "mount 失败: 说明已还原" "$OUT" "已把 $WORK/etc/fstab 还原"; unchanged "mount 失败"
new_env; lsblk_with exfat ""
: > "$WORK/etc/systemd/cloud_home.service"
run FAKE_PROBE_FAIL=1 -- --drive /dev/sdb1 --mount-point "$MP" --yes
expect "cloudhome 写不进去: 退出码" "$RC" 1
has "cloudhome 写不进去: 打印失败的命令" "$OUT" "失败的命令: sudo -u cloudhome touch"
unchanged "cloudhome 写不进去"
has "cloudhome 写不进去: 卸载刚挂的盘" "$(cat "$CALLS")" "umount $MP"
if [ ! -e "$WORK/etc/systemd/cloud_home.service.d/drive.conf" ]; then ok "失败时没有留下 drop-in"; else bad "失败后仍有 drop-in"; fi
if [ ! -e "$MP" ]; then ok "失败时删掉刚建的空挂载点"; else bad "失败后留下了刚建的挂载点"; fi

echo "== 交互选盘"
new_env; lsblk_with exfat ""
run -- --mount-point "$MP" --yes
expect "没终端: 退出码" "$RC" 1
printf '1\n' > "$WORK/tty"
OUT="$(env PATH="$SHIMS:$PATH" FAKE_LSBLK="$WORK/lsblk.txt" CALLS="$CALLS" FSTAB_FILE="$WORK/etc/fstab" \
  SYSTEMD_DIR="$WORK/etc/systemd" SETUP_DRIVE_TTY="$WORK/tty" bash "$SCRIPT" --mount-point "$MP" --yes 2>&1)"
RC=$?
expect "选 1: 退出码" "$RC" 0
has "列表含外接盘与卷标" "$OUT" "/dev/sdb1  卷标 Expansion"
case "$OUT" in *"/dev/sda"*) bad "列表里出现了系统盘" ;; *) ok "列表不含系统盘" ;; esac
expect "选 1: 已写 fstab" "$(fstab_lines)" 1
new_env
printf 'n\n' > "$WORK/tty"
OUT="$(env PATH="$SHIMS:$PATH" FAKE_LSBLK="$WORK/lsblk.txt" CALLS="$CALLS" FSTAB_FILE="$WORK/etc/fstab" \
  SYSTEMD_DIR="$WORK/etc/systemd" SETUP_DRIVE_TTY="$WORK/tty" bash "$SCRIPT" --drive /dev/sdb1 --mount-point "$MP" 2>&1)"
expect "确认答 n: 退出码" "$?" 1
case "$OUT" in *已取消*) ok "确认答 n: 已取消" ;; *) bad "确认答 n: 没取消: $OUT" ;; esac
unchanged "确认答 n"
{ row sda "" disk sata 0 "" "" "" ""; row sda2 sda part "" 0 "" ext4 sys-uuid-0000 /; } > "$WORK/lsblk.txt"
printf '1\n' > "$WORK/tty"
OUT="$(env PATH="$SHIMS:$PATH" FAKE_LSBLK="$WORK/lsblk.txt" CALLS="$CALLS" FSTAB_FILE="$WORK/etc/fstab" \
  SYSTEMD_DIR="$WORK/etc/systemd" SETUP_DRIVE_TTY="$WORK/tty" bash "$SCRIPT" --mount-point "$MP" --yes 2>&1)"
has "没有外接盘" "$OUT" "没找到外接硬盘"

echo "== --help"
OUT="$(bash "$SCRIPT" --help 2>&1)"; RC=$?
expect "--help 退出码" "$RC" 0
for o in --drive --mount-point --yes --help; do has "--help 列出 $o" "$OUT" "$o"; done
echo "== 管道执行（stdin 是脚本）"
OUT="$(bash -s -- --help < "$SCRIPT" 2>&1)"; RC=$?
expect "管道 --help 退出码" "$RC" 0; has "管道 --help 有内容" "$OUT" "--mount-point"

summary
