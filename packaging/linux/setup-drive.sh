#!/usr/bin/env bash
# Cloud Home 外接硬盘向导（Linux，需 root）：
#   curl -fsSL https://github.com/cia1099/cloud_home/releases/latest/download/setup-drive.sh | sudo bash -s -- [选项]
#   或  sudo bash setup-drive.sh [选项]
#
# 作用：让服务用户 cloudhome 能读写你的外接硬盘，不用手改 fstab、不用 systemctl edit。
#   1. 选盘（列出 USB/可移动磁盘的分区；也可用 --drive 指定）
#   2. 若桌面把它自动挂载在 /media/<用户>/…（cloudhome 读不了），先卸载
#   3. 备份 /etc/fstab → 按文件系统写一行（以 UUID 标识、行尾标记 "# cloud_home"）→ findmnt --verify 检查
#   4. 挂载，ext4/xfs/btrfs 把挂载点属主改为 cloudhome
#   5. 用 cloudhome 身份试建/删文件确认可写
#   6. 写 systemd drop-in（RequiresMountsFor：盘没挂上服务就不启动）→ daemon-reload → 重启 cloud_home
# 绝不格式化、不建文件系统、不写分区表。任何一步失败都会还原 fstab 备份并说明。可重复运行：只替换自己
# 那一行（行尾 "# cloud_home"），不动其它行，不重复。
#
# 选项：
#   --drive /dev/sdX2     要使用的分区（须带文件系统）；省略则列出外接硬盘让你选（需要终端）
#   --mount-point DIR     挂载点，默认 /media/cloud_home（别放在任何用户目录下）
#   --yes                 不再询问确认（配合 --drive 用于脚本）
#   --help                显示本说明
# 支持的文件系统：exfat、ntfs（用内核 ntfs3）、vfat、ext4、xfs、btrfs；其它一律拒绝。
# exfat/ntfs3/vfat 本身没有 Unix 属主，所以在挂载选项里写 cloudhome 的数字 uid/gid（部分驱动不认用户名）。
#
# 环境变量（仅测试用，生产勿设）：
#   FSTAB_FILE    代替 /etc/fstab
#   SYSTEMD_DIR   代替 /etc/systemd/system
#   SETUP_DRIVE_TTY  代替 /dev/tty（交互输入来源）
# 测试时还会把 lsblk/findmnt/mount/umount/systemctl/id/sudo 等命令用 PATH 里的替身顶替（scripts/e2e_drive_setup.sh）。
#
# 手动真机验证（需要 Linux + root，不进 CI）：
#   truncate -s 64M /tmp/d.img && mkfs.exfat /tmp/d.img   # 这是在测试镜像上建，不是脚本做的
#   dev=$(sudo losetup --find --show /tmp/d.img)
#   sudo bash setup-drive.sh --drive "$dev" --mount-point /mnt/cloud_home_test --yes
#   sudo -u cloudhome touch /mnt/cloud_home_test/x && echo OK
#   清理：sudo umount /mnt/cloud_home_test; sudo losetup -d "$dev"; 删掉 fstab 里带 "# cloud_home" 的行与
#   /etc/systemd/system/cloud_home.service.d/drive.conf，再 systemctl daemon-reload。
set -uo pipefail

usage() {
  cat <<'USAGE_EOF'
Cloud Home 外接硬盘向导（Linux，需 root）

用法：sudo bash setup-drive.sh [选项]
      curl -fsSL https://github.com/cia1099/cloud_home/releases/latest/download/setup-drive.sh | sudo bash -s -- [选项]

选项：
  --drive /dev/sdX2     要使用的分区（须带文件系统）；省略则列出外接硬盘让你选（需要终端）
  --mount-point DIR     挂载点，默认 /media/cloud_home（不要放在用户目录或 /media/<用户>/ 下）
  --yes                 不再询问确认（配合 --drive 用于脚本）
  --help                显示本说明

做什么：卸载桌面自动挂载 → 备份 /etc/fstab 并写一行（UUID，行尾 "# cloud_home"）→ 挂载 → 验证 cloudhome
可读写 → 写 systemd drop-in（RequiresMountsFor）→ 重启 cloud_home。失败会还原 fstab。可重复运行。
绝不格式化、不建文件系统、不写分区表。支持 exfat、ntfs（ntfs3）、vfat、ext4、xfs、btrfs。
USAGE_EOF
}

main() {
  local FSTAB="${FSTAB_FILE:-/etc/fstab}"
  local SYSD="${SYSTEMD_DIR:-/etc/systemd/system}"
  local TTY="${SETUP_DRIVE_TTY:-/dev/tty}"
  local SVC_USER=cloudhome UNIT=cloud_home.service MARK="# cloud_home"
  local DRIVE="" MP=/media/cloud_home YES=0

  while [ $# -gt 0 ]; do
    case "$1" in
      --drive) [ $# -ge 2 ] || { echo "错误: --drive 需要一个设备，例如 --drive /dev/sdb1" >&2; exit 2; }
        DRIVE="$2"; shift 2 ;;
      --mount-point) [ $# -ge 2 ] || { echo "错误: --mount-point 需要一个目录" >&2; exit 2; }
        MP="$2"; shift 2 ;;
      --yes | -y) YES=1; shift ;;
      --help | -h) usage; exit 0 ;;
      *) echo "未知选项: $1（用 --help 查看用法）" >&2; exit 2 ;;
    esac
  done

  local LINES_FILE="" TMP BACKUP="" FSTAB_CHANGED=0 STOPPED=0 MOUNTED_BY_US=0 DROPIN_CREATED=0 MP_CREATED=0
  TMP="$(mktemp -d)" || { echo "错误: 无法创建临时目录" >&2; exit 1; }
  trap 'rm -rf "$TMP"' EXIT

  say() { printf '%s\n' "$*"; }

  # 失败：还原 fstab、尽量恢复服务，说明做了什么，退出。
  fail() {
    local msg="$1"
    echo "错误: $msg" >&2
    if [ "$FSTAB_CHANGED" = 1 ] && [ -n "$BACKUP" ]; then
      if cat "$BACKUP" > "$FSTAB"; then
        echo "已把 $FSTAB 还原为备份 ${BACKUP}（改动前的内容）。" >&2
      else
        echo "还原 $FSTAB 失败！请手动执行：cp $BACKUP $FSTAB" >&2
      fi
    else
      echo "$FSTAB 未被修改。" >&2
    fi
    if [ "$MOUNTED_BY_US" = 1 ]; then
      umount "$MP" >/dev/null 2>&1 && echo "已卸载 ${MP}（脚本刚挂上的）。" >&2
    fi
    if [ "$MP_CREATED" = 1 ]; then rmdir "$MP" 2>/dev/null; fi
    if [ "$DROPIN_CREATED" = 1 ]; then
      rm -f "$SYSD/$UNIT.d/drive.conf"
      rmdir "$SYSD/$UNIT.d" 2>/dev/null
      systemctl daemon-reload >/dev/null 2>&1
    fi
    if [ "$STOPPED" = 1 ]; then
      systemctl start "$UNIT" >/dev/null 2>&1 && echo "已重新启动 ${UNIT}。" >&2
    fi
    echo "没有格式化或改动硬盘上的数据。排查后可再次运行本脚本。" >&2
    exit 1
  }

  # ---- 前置检查 ----
  [ "$(id -u)" = 0 ] || { echo "错误: 请用 root 运行（sudo bash setup-drive.sh …）" >&2; exit 1; }
  for c in lsblk findmnt mount umount; do
    command -v "$c" >/dev/null 2>&1 || { echo "错误: 缺少命令 ${c}（需要 util-linux / mount 软件包）" >&2; exit 1; }
  done
  case "$MP" in
    /*) ;; *) echo "错误: 挂载点必须是绝对路径: $MP" >&2; exit 1 ;;
  esac
  case "$MP" in
    / | *[[:space:]#]* | /home/* | /root/* | /media/*/*)
      echo "错误: 挂载点不能是 /、含空白或 #，也不能放在用户目录或 /media/<用户>/ 下（cloudhome 进不去）: $MP" >&2; exit 1 ;;
  esac
  local SVC_UID SVC_GID
  SVC_UID="$(id -u "$SVC_USER" 2>/dev/null)" && SVC_GID="$(id -g "$SVC_USER" 2>/dev/null)" \
    || { echo "错误: 没有 $SVC_USER 用户。请先运行 install.sh 安装 Cloud Home，再来设置硬盘。" >&2; exit 1; }
  case "$SVC_UID$SVC_GID" in *[!0-9]*) echo "错误: 无法取得 $SVC_USER 的数字 uid/gid" >&2; exit 1 ;; esac

  # ---- 读磁盘信息 ----
  LINES_FILE="$TMP/lsblk.txt"
  lsblk -P -o NAME,PATH,PKNAME,TYPE,TRAN,RM,HOTPLUG,LABEL,SIZE,FSTYPE,UUID,MOUNTPOINT > "$LINES_FILE" 2>"$TMP/lsblk.err" \
    || { echo "错误: lsblk 失败: $(cat "$TMP/lsblk.err")" >&2; exit 1; }

  # f <行> <列名>：取 lsblk -P 的某一列（值里的引号已被 lsblk 转义，不会错位）。
  f() { printf '%s\n' "$1" | sed -nE "s/^(.* )?$2=\"([^\"]*)\".*/\2/p" | head -1; }
  # row_by <列名> <值>：第一行匹配的整行。
  row_by() {
    local l
    while IFS= read -r l; do
      [ "$(f "$l" "$1")" = "$2" ] && { printf '%s\n' "$l"; return 0; }
    done < "$LINES_FILE"
    return 1
  }
  is_system_mount() {
    case "$1" in / | /boot | /boot/* | /home | /usr | /var | /opt | /etc | "[SWAP]") return 0 ;; esac
    return 1
  }
  # 这块盘（或同一块物理盘上的任何分区）是否挂着系统目录。
  on_system_disk() { # <行>
    local row="$1" name pk l lname lpk
    name="$(f "$row" NAME)"; pk="$(f "$row" PKNAME)"
    while IFS= read -r l; do
      lname="$(f "$l" NAME)"; lpk="$(f "$l" PKNAME)"
      if [ "$lname" = "$name" ] || [ "$lpk" = "$name" ] || { [ -n "$pk" ] && { [ "$lname" = "$pk" ] || [ "$lpk" = "$pk" ]; }; }; then
        is_system_mount "$(f "$l" MOUNTPOINT)" && return 0
      fi
    done < "$LINES_FILE"
    return 1
  }
  is_external() { # <行>：自己或所在整盘是 USB / 可移动 / 热插拔
    local row="$1" pk parent="" x
    pk="$(f "$row" PKNAME)"
    [ -n "$pk" ] && parent="$(row_by NAME "$pk")"
    for x in "$row" "$parent"; do
      [ -n "$x" ] || continue
      [ "$(f "$x" TRAN)" = usb ] && return 0
      [ "$(f "$x" RM)" = 1 ] && return 0
      [ "$(f "$x" HOTPLUG)" = 1 ] && return 0
    done
    return 1
  }

  # ---- 选盘 ----
  local ROW l
  if [ -z "$DRIVE" ]; then
    if ! { : < "$TTY"; } 2>/dev/null; then
      echo "错误: 没有终端可以让你选盘。请加 --drive /dev/sdX2 指定分区（用 lsblk -f 查看）。" >&2; exit 1
    fi
    local cands=() n=0 desc
    while IFS= read -r l; do
      case "$(f "$l" TYPE)" in part | disk) ;; *) continue ;; esac
      [ -n "$(f "$l" FSTYPE)" ] || continue
      is_external "$l" || continue
      on_system_disk "$l" && continue
      cands+=("$(f "$l" PATH)")
      n=$((n + 1))
      desc="$(f "$l" LABEL)"; [ -n "$desc" ] || desc="（无卷标）"
      printf '  %d) %s  卷标 %s  %s  %s  挂载于 %s\n' "$n" "$(f "$l" PATH)" "$desc" "$(f "$l" SIZE)" "$(f "$l" FSTYPE)" \
        "$(m="$(f "$l" MOUNTPOINT)"; [ -n "$m" ] && echo "$m" || echo 未挂载)"
    done < "$LINES_FILE"
    if [ "$n" = 0 ]; then
      echo "错误: 没找到外接硬盘分区（带文件系统的 USB/可移动盘）。请插好硬盘后重试，或用 lsblk -f 找到分区再加 --drive。" >&2; exit 1
    fi
    local ans
    printf '选择要给 Cloud Home 用的硬盘编号 [1-%d]（直接回车取消）: ' "$n" > /dev/stderr
    IFS= read -r ans < "$TTY" || ans=""
    case "$ans" in
      '' | *[!0-9]*) echo "已取消，未做任何改动。"; exit 1 ;;
    esac
    { [ "$ans" -ge 1 ] && [ "$ans" -le "$n" ]; } || { echo "已取消：编号无效，未做任何改动。"; exit 1; }
    DRIVE="${cands[$((ans - 1))]}"
  fi

  ROW="$(row_by PATH "$DRIVE")" || {
    local real
    real="$(readlink -f "$DRIVE" 2>/dev/null || true)"
    [ -n "$real" ] && ROW="$(row_by PATH "$real")"
  }
  [ -n "${ROW:-}" ] || { echo "错误: 找不到设备 ${DRIVE}（用 lsblk -f 查看可用分区）。" >&2; exit 1; }
  DRIVE="$(f "$ROW" PATH)"

  local TYPE FSTYPE UUID LABEL CURMP
  TYPE="$(f "$ROW" TYPE)"; FSTYPE="$(f "$ROW" FSTYPE)"; UUID="$(f "$ROW" UUID)"
  LABEL="$(f "$ROW" LABEL)"; CURMP="$(f "$ROW" MOUNTPOINT)"
  case "$TYPE" in part | disk | loop) ;; *)
    echo "错误: $DRIVE 不是分区（类型 ${TYPE}）。请指定带文件系统的分区，例如 /dev/sdb1。" >&2; exit 1 ;;
  esac
  [ -n "$FSTYPE" ] || { echo "错误: $DRIVE 上没有文件系统（可能是整块盘或未格式化）。本脚本不会格式化硬盘；请先在别处格式化，再指定其中的分区。" >&2; exit 1; }
  [ -n "$UUID" ] || { echo "错误: $DRIVE 没有 UUID，无法稳定识别。" >&2; exit 1; }
  case "$UUID" in *[!0-9A-Za-z-]*) echo "错误: UUID 含异常字符，已中止。" >&2; exit 1 ;; esac
  if on_system_disk "$ROW"; then
    echo "错误: $DRIVE 所在的磁盘挂着系统目录（/、/boot、/home 等），拒绝处理。" >&2; exit 1
  fi
  # 同一挂载点被别的设备占用？
  while IFS= read -r l; do
    if [ "$(f "$l" MOUNTPOINT)" = "$MP" ] && [ "$(f "$l" PATH)" != "$DRIVE" ]; then
      echo "错误: $MP 已被 $(f "$l" PATH) 占用，请换 --mount-point。" >&2; exit 1
    fi
  done < "$LINES_FILE"

  local FSTYPE_OUT OPTS CHOWN=0 COMMON="nofail,x-systemd.device-timeout=10s"
  case "$FSTYPE" in
    exfat) FSTYPE_OUT=exfat; OPTS="uid=$SVC_UID,gid=$SVC_GID,umask=027,$COMMON" ;;
    ntfs | ntfs3) FSTYPE_OUT=ntfs3; OPTS="uid=$SVC_UID,gid=$SVC_GID,umask=027,$COMMON" ;;
    vfat) FSTYPE_OUT=vfat; OPTS="uid=$SVC_UID,gid=$SVC_GID,umask=027,$COMMON" ;;
    ext4 | xfs | btrfs) FSTYPE_OUT="$FSTYPE"; OPTS="defaults,$COMMON"; CHOWN=1 ;;
    *) echo "错误: 不支持的文件系统 ${FSTYPE}（支持 exfat、ntfs、vfat、ext4、xfs、btrfs）。本脚本不会格式化硬盘；请换一块盘，或自行转换后再试。" >&2; exit 1 ;;
  esac
  local LINE="UUID=$UUID $MP $FSTYPE_OUT $OPTS 0 0 $MARK"

  say "将要做的事："
  say "  硬盘      ${DRIVE}（卷标 ${LABEL:-无}，$(f "$ROW" SIZE)，${FSTYPE}，UUID ${UUID}）"
  say "  挂载点    $MP"
  say "  fstab 行  $LINE"
  say "  同时：写 $SYSD/$UNIT.d/drive.conf，重启 ${UNIT}。不会格式化硬盘，数据不动。"
  if [ "$YES" != 1 ]; then
    if ! { : < "$TTY"; } 2>/dev/null; then
      echo "错误: 没有终端可以确认。确认无误后请加 --yes 再运行。" >&2; exit 1
    fi
    local go
    printf '继续？[y/N] ' > /dev/stderr
    IFS= read -r go < "$TTY" || go=""
    case "$go" in y | Y | yes | YES) ;; *) echo "已取消，未做任何改动。"; exit 1 ;; esac
  fi

  # ---- fstab：与别人手写的行冲突就停 ----
  [ -f "$FSTAB" ] || { echo "错误: 找不到 $FSTAB" >&2; exit 1; }
  local clash
  clash="$(awk -v u="UUID=$UUID" -v mp="$MP" -v mark="$MARK" '
    /^[[:space:]]*#/ || NF == 0 { next }
    $0 ~ ("[[:space:]]" mark "$") { next }
    $1 == u || $2 == mp { print; exit }' "$FSTAB")"
  if [ -n "$clash" ]; then
    echo "错误: $FSTAB 里已有一行手写的配置与此盘或挂载点冲突：" >&2
    echo "  $clash" >&2
    echo "为避免重复挂载，脚本不动它。请删除或注释这一行后重试（脚本会自己写一行带 \"$MARK\" 标记的）。" >&2
    exit 1
  fi

  grep -v "[[:space:]]$MARK\$" "$FSTAB" > "$TMP/fstab.new" || true
  # 保证原文件末尾有换行再追加
  if [ -s "$TMP/fstab.new" ] && [ -n "$(tail -c1 "$TMP/fstab.new")" ]; then printf '\n' >> "$TMP/fstab.new"; fi
  printf '%s\n' "$LINE" >> "$TMP/fstab.new"

  if [ ! -d "$MP" ]; then MP_CREATED=1; fi
  mkdir -p "$MP" || fail "无法创建挂载点 $MP"

  local NEED_REMOUNT=0
  if cmp -s "$FSTAB" "$TMP/fstab.new"; then
    say "$FSTAB 里已是这一行，无需修改。"
  else
    # 先在副本上检查，通过了才写进真正的 fstab。
    if ! findmnt --verify --tab-file "$TMP/fstab.new" >"$TMP/verify.out" 2>&1; then
      if findmnt --verify --tab-file "$FSTAB" >/dev/null 2>&1; then
        echo "findmnt --verify 对新 fstab 的报告：" >&2
        sed 's/^/  /' "$TMP/verify.out" >&2
        fail "新的 fstab 没通过 findmnt --verify 检查，未写入"
      fi
      echo "提示：$FSTAB 里本来就有 findmnt --verify 报告的问题（与本脚本无关），无法用它判断新行，继续。"
    fi
    BACKUP="$FSTAB.cloud_home.bak.$(date +%Y%m%d-%H%M%S)"
    [ ! -e "$BACKUP" ] || BACKUP="$BACKUP-$$"
    cp -p "$FSTAB" "$BACKUP" || fail "无法备份 $FSTAB"
    say "已备份 $FSTAB → $BACKUP"
    cat "$TMP/fstab.new" > "$FSTAB" || fail "无法写入 $FSTAB"
    FSTAB_CHANGED=1
    NEED_REMOUNT=1
  fi

  # ---- 卸载桌面自动挂载 / 旧挂载，再按 fstab 挂载 ----
  if [ -n "$CURMP" ] && [ "$CURMP" != "$MP" ]; then
    case "$CURMP" in
      /media/* | /run/media/*)
        say "桌面系统已把这块盘自动挂载在 ${CURMP}（cloudhome 读不了那里），先卸载它。"
        umount "$CURMP" || fail "无法卸载 ${CURMP}：可能有程序或文件管理器正在使用，关闭后重试" ;;
      *) fail "$DRIVE 已挂载在 ${CURMP}，请先手动 umount $CURMP 再重试（脚本只处理桌面自动挂载）" ;;
    esac
  elif [ "$CURMP" = "$MP" ] && [ "$NEED_REMOUNT" = 1 ]; then
    if [ -f "$SYSD/$UNIT" ] && systemctl is-active --quiet "$UNIT" 2>/dev/null; then
      systemctl stop "$UNIT" && STOPPED=1
    fi
    umount "$MP" || fail "无法卸载 $MP 以应用新选项：有程序在使用，关闭后重试"
    CURMP=""
  fi
  if [ "$CURMP" != "$MP" ]; then
    mount "$MP" || fail "挂载 $MP 失败（可能内核缺少 $FSTYPE_OUT 驱动，或硬盘文件系统有问题；NTFS 需要 Linux 5.15+ 的 ntfs3）"
    MOUNTED_BY_US=1
  fi
  if [ "$CHOWN" = 1 ]; then
    chown "$SVC_USER:$SVC_USER" "$MP" || fail "无法把 $MP 的属主改为 $SVC_USER"
    say "已把挂载点 $MP 的属主设为 ${SVC_USER}（盘里原有文件的属主不动；如服务读不了，请对相应目录 chown -R $SVC_USER:${SVC_USER}）。"
  fi

  # ---- 以 cloudhome 身份验证读写 ----
  as_svc() {
    if command -v sudo >/dev/null 2>&1; then sudo -u "$SVC_USER" "$@"
    elif command -v runuser >/dev/null 2>&1; then runuser -u "$SVC_USER" -- "$@"
    else su -s /bin/sh "$SVC_USER" -c "$(printf '%q ' "$@")"; fi
  }
  local probe="$MP/.cloud_home_write_test.$$" step
  step="sudo -u $SVC_USER touch $probe"
  if ! as_svc touch "$probe" 2>"$TMP/probe.err"; then
    echo "失败的命令: $step" >&2
    sed 's/^/  /' "$TMP/probe.err" >&2
    fail "$SVC_USER 不能在 $MP 里创建文件"
  fi
  step="sudo -u $SVC_USER rm $probe"
  if ! as_svc rm -f "$probe" 2>"$TMP/probe.err"; then
    echo "失败的命令: $step" >&2
    sed 's/^/  /' "$TMP/probe.err" >&2
    fail "$SVC_USER 不能在 $MP 里删除文件"
  fi
  say "OK：$SVC_USER 可以在 $MP 里创建和删除文件。"

  # ---- systemd drop-in ----
  local dropin="$SYSD/$UNIT.d/drive.conf" want
  want="$(printf '[Unit]\nRequiresMountsFor=%s\n' "$MP")"
  if [ "$(cat "$dropin" 2>/dev/null)" != "$want" ]; then
    [ -e "$dropin" ] || DROPIN_CREATED=1
    mkdir -p "$SYSD/$UNIT.d" && printf '%s\n' "$want" > "$dropin" || fail "无法写入 $dropin"
  fi
  say "已写 ${dropin}（RequiresMountsFor=${MP}：硬盘没挂上时服务不会启动）。"
  systemctl daemon-reload || fail "systemctl daemon-reload 失败"
  DROPIN_CREATED=0
  # 记下「挂载点目录是本脚本新建的」，install.sh --uninstall 据此决定要不要删这个（空）目录。
  if [ "$MP_CREATED" = 1 ] && ! grep -qxF "$MP" "$SYSD/$UNIT.d/created-mount-points" 2>/dev/null; then
    printf '%s\n' "$MP" >> "$SYSD/$UNIT.d/created-mount-points" || fail "无法写入 $SYSD/$UNIT.d/created-mount-points"
  fi

  if [ -f "$SYSD/$UNIT" ]; then
    if systemctl restart "$UNIT"; then
      STOPPED=0
      say "已重启 ${UNIT}。"
    else
      echo "硬盘已设置好，但 $UNIT 没能启动。查看原因：journalctl -u cloud_home -n 50；修好后 systemctl restart cloud_home。fstab 不需要还原。" >&2
      exit 1
    fi
  else
    say "没找到 $SYSD/${UNIT}：先运行 install.sh 安装 Cloud Home，装好后服务会自动要求这块盘挂载。"
  fi
  say "完成。下一步：在浏览器打开 Cloud Home，应能看到这块硬盘。以后更换硬盘，再运行本脚本即可（会替换 fstab 里带 \"$MARK\" 的那一行）。"
}

main "$@"
