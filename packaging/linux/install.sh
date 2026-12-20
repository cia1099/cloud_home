#!/usr/bin/env bash
# Cloud Home 一体机安装脚本（Linux，需 root）。一行命令安装（稳定版）：
#   curl -fsSL https://github.com/cia1099/cloud_home/releases/latest/download/install.sh | sudo bash
# 选项写在 bash -s -- 之后（管道）或脚本名之后（先下载再运行）：
#   curl -fsSL <脚本地址> | sudo bash -s -- --channel beta
#   curl -fsSL <脚本地址> | sudo bash -s -- --version 0.4.0-rc.1
#
# 创建 cloudhome 用户 → 取发布清单并用 minisign 验签 → 下载匹配本机架构的安装包并校验 sha256
# → 布置 /opt/cloud_home（versions/<ver>/、current 符号链接）→ 安装 systemd 服务（Restart=always）。
# 布局与在线更新器完全一致（spec/update.md），装好后更新器自动启用。已安装（current 存在）则不覆盖。
# 整个脚本体都在 main 函数里、最后一行才调用：下载被截断时只会语法错误，什么都不执行；脚本不读 stdin。
#
# 选项：
#   --channel stable|beta   发布通道，默认 stable；beta = 最新的 Release（含 -rc 预发布）。写入 .env 的 UPDATE_CHANNEL
#   --version X.Y.Z[-rc.N]  安装指定版本（可带前缀 v），与 --channel 互斥；带预发布后缀的版本把 UPDATE_CHANNEL 写成 beta，否则 stable
#   --no-system             只布置目录与文件，不建用户、不写 systemd（测试用，可非 root）
#   --no-prompt             全新安装结束后不做交互询问（脚本化安装用；没有终端时本来就不询问）
#   --local-only            新建 .env 时保持只监听本机（SERVER_HOST=127.0.0.1），不开放局域网访问，也不装 avahi。
#                           默认开放局域网（SERVER_HOST=0.0.0.0）：交互时询问（默认「是」），没有终端或 --no-prompt 时直接开放并说明
#   --uninstall             卸载（见下文「卸载」），不能与 --channel/--version 同用；可重复运行
#   --purge-data            只与 --uninstall 一起用：连外接硬盘上的 cloud_home_data 一起永久删除（须在终端里确认）
#   --help                  显示用法
#
# 交互向导（仅全新安装、且有终端时；读 /dev/tty 而不是 stdin，所以 curl ... | sudo bash 也能用；每项默认「否」）：
#   1. 设置管理员口令 ADMIN_PASSWORD（read -s 输入两遍，不回显、不进命令行参数、不打印；.env 保持 600）
#   2. 允许局域网访问：SERVER_HOST=0.0.0.0（默认「是」；--local-only 时不问，保持只监听本机）。只写进「这次新建的」.env，
#      已有的 .env 一个字节都不动
#   3. 设置外接硬盘：从装包用的同一个发布下载 setup-drive.sh 与 setup-drive.sh.minisig，用与清单相同的公钥
#      验签通过才运行（等价于 sudo bash setup-drive.sh，不带参数）。1、2 在服务启动前写进 .env；
#      3 在服务启动后运行（它会重启服务）。以后随时可单独运行 setup-drive.sh。
# .env 里已有的键会被替换，不会重复。
# 局域网访问时（全新安装）：Debian/Ubuntu（有 apt-get）上若没有 avahi-daemon，就装上并启用，让同一网络里的设备能用
#   http://<主机名>.local:<端口> 找到这台机器（交互时先问，默认「是」；没有终端时直接装并说明；没有 apt-get 就打印安装方法）。
#   结束时打印这台机器的地址：http://<主机名>.local:<端口> 与备用的 http://<局域网 IP>:<端口>（第一个私网 IPv4）。
#   这是明文 HTTP，只在家庭网络里用；从外面访问仍要走反向代理 + HTTPS，管理操作只能在家里做。
#
# 卸载（--uninstall，需 root；管道形式：curl -fsSL <脚本地址> | sudo bash -s -- --uninstall）：
#   停止并停用服务 → 把 .env 另存为 /root/cloud_home.env.bak-<时间>（权限 600，含密钥；只打印路径，不打印内容）
#   → 备份 /etc/fstab，只删行尾标记 "# cloud_home" 的行（setup-drive.sh 写的），findmnt --verify 不通过就还原备份
#   → 卸载该挂载点；挂载点目录只有 setup-drive.sh 当初新建、且现在是空的才删 → 删除 /opt/cloud_home
#   （versions/ update/ logs/ .env dev_drive）→ 删 systemd 服务文件与 drop-in cloud_home.service.d → 删用户与组 cloudhome
#   → daemon-reload。
#   默认绝不删外接硬盘上的 cloud_home_data（文件、数据库、回收站）：只打印它的位置；在同一块硬盘上重装就会接上。
#   --purge-data 才会删它，且必须先在终端（读 /dev/tty，管道形式也行）输入硬盘卷标或 DELETE；没有终端就拒绝，什么都不删。
#   绝不格式化硬盘。没装、装了一半、已经卸载过，都会成功退出并说明「无事可做」。
# 环境变量（测试用，生产勿设）：
#   UPDATE_ROOT            安装根目录，默认 /opt/cloud_home（与程序的同名配置一致）
#   CLOUD_HOME_BASE_URL    代替 https://github.com/cia1099/cloud_home/releases（其下为 latest/download、download/<tag>）
#   CLOUD_HOME_API_URL     代替 GitHub 的 Release 列表接口（--channel beta 用）
#   CLOUD_HOME_PUBLIC_KEY  覆盖内置公钥
#   INSTALL_AVAHI          设为 1 时，与 --no-system 同用也运行 avahi 步骤（用 PATH 上的 apt-get / systemctl 桩来测试）
#   INSTALL_TTY            代替 /dev/tty 作为交互输入（配合 --no-system 可在测试里触发向导；卸载的确认也读它）
#   FSTAB_FILE             代替 /etc/fstab（卸载用）
#   SYSTEMD_DIR            代替 /etc/systemd/system（卸载用）
#   UNINSTALL_BACKUP_DIR   代替 /root，存放 .env 备份（卸载用）
# --uninstall 与 --no-system 同用时：不检查 root，不调用 systemctl / umount / userdel / groupdel，只处理上面几个路径与安装目录。
set -euo pipefail

main() {
  # 必须与 src/update/mod.rs 的 PUBLIC_KEY 一致（有单元测试守护）。
  PUBLIC_KEY="${CLOUD_HOME_PUBLIC_KEY:-RWR4IcEpkUB52UT0pqy7cHKuT1IKMRljRctf8rcOYT332Z29K23oGbp3}"
  RELEASES_URL="${CLOUD_HOME_BASE_URL:-https://github.com/cia1099/cloud_home/releases}"
  API_URL="${CLOUD_HOME_API_URL:-https://api.github.com/repos/cia1099/cloud_home/releases?per_page=10}"
  ROOT="${UPDATE_ROOT:-/opt/cloud_home}"
  SVC_USER="cloudhome"
  VERSION_RE='^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.]+)?$'

  die() { echo "错误: $*" >&2; exit 1; }
  need() { command -v "$1" >/dev/null 2>&1 || die "缺少命令 $1（$2）"; }
  sha256_of() {
    if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | cut -d' ' -f1
    else shasum -a 256 "$1" | cut -d' ' -f1; fi
  }

  usage() {
    cat <<'USAGE_EOF'
Cloud Home 安装脚本（Linux，需 root）

用法：curl -fsSL https://github.com/cia1099/cloud_home/releases/latest/download/install.sh | sudo bash -s -- [选项]
      或  sudo bash install.sh [选项]

安装选项：
  --channel stable|beta   发布通道，默认 stable；beta = 最新的 Release（含 -rc 预发布）
  --version X.Y.Z[-rc.N]  安装指定版本，与 --channel 互斥
  --no-prompt             全新安装结束后不做交互询问
  --local-only            保持只监听本机（SERVER_HOST=127.0.0.1），不开放局域网访问；默认开放
  --no-system             只布置目录与文件，不建用户、不写 systemd（测试用）

卸载：
  --uninstall             停止并删除服务、/opt/cloud_home、fstab 里标记 "# cloud_home" 的行、用户 cloudhome；
                          .env 先另存为 /root/cloud_home.env.bak-<时间>。默认不删外接硬盘上的 cloud_home_data，
                          在同一块硬盘上重装会接上。可重复运行。
  --purge-data            与 --uninstall 一起用：连 cloud_home_data 一起永久删除；须在终端输入硬盘卷标或 DELETE
                          确认，没有终端就拒绝。绝不格式化硬盘。

  --help                  显示本说明
USAGE_EOF
  }

  local NO_SYSTEM=0 NO_PROMPT=0 LOCAL_ONLY=0 NEW_ENV=0 UNINSTALL=0 PURGE=0 CHANNEL="" WANT_VERSION=""
  while [ $# -gt 0 ]; do
    case "$1" in
      --no-system) NO_SYSTEM=1 ;;
      --no-prompt) NO_PROMPT=1 ;;
      --local-only) LOCAL_ONLY=1 ;;
      --uninstall) UNINSTALL=1 ;;
      --purge-data) PURGE=1 ;;
      --help | -h) usage; exit 0 ;;
      --channel)
        [ $# -ge 2 ] || { echo "--channel 需要参数（stable 或 beta）" >&2; exit 2; }
        CHANNEL="$2"; shift ;;
      --channel=*) CHANNEL="${1#--channel=}" ;;
      --version)
        [ $# -ge 2 ] || { echo "--version 需要参数（如 0.4.0 或 0.4.0-rc.1）" >&2; exit 2; }
        WANT_VERSION="$2"; shift ;;
      --version=*) WANT_VERSION="${1#--version=}" ;;
      *) echo "未知选项: $1（用 --help 查看用法）" >&2; exit 2 ;;
    esac
    shift
  done
  if [ "$PURGE" = 1 ] && [ "$UNINSTALL" = 0 ]; then
    echo "--purge-data 只能与 --uninstall 一起使用" >&2; exit 2
  fi
  if [ "$UNINSTALL" = 1 ] && { [ -n "$CHANNEL" ] || [ -n "$WANT_VERSION" ]; }; then
    echo "--uninstall 不能与 --channel、--version 同时使用" >&2; exit 2
  fi
  if [ -n "$CHANNEL" ] && [ -n "$WANT_VERSION" ]; then
    echo "--channel 与 --version 不能同时使用：--version 已经指定了确切的发布" >&2; exit 2
  fi
  case "$CHANNEL" in
    "") CHANNEL=stable ;;
    stable | beta) ;;
    *) echo "--channel 只能是 stable 或 beta，收到: $CHANNEL" >&2; exit 2 ;;
  esac
  if [ -n "$WANT_VERSION" ]; then
    WANT_VERSION="${WANT_VERSION#v}"
    printf '%s' "$WANT_VERSION" | grep -Eq "$VERSION_RE" \
      || { echo "--version 格式应为 X.Y.Z 或 X.Y.Z-rc.N，收到: $WANT_VERSION" >&2; exit 2; }
    # 带预发布后缀的版本，后续更新也要能收到预发布。
    case "$WANT_VERSION" in *-*) CHANNEL=beta ;; esac
  fi

  # ---- 卸载（--uninstall）。每一步只在确有东西可删时才动手并说明；删不干净就中止、非零退出，再运行一次即可接着做 ----
  do_uninstall() {
    local FSTAB="${FSTAB_FILE:-/etc/fstab}" SYSD="${SYSTEMD_DIR:-/etc/systemd/system}"
    local UNIT=cloud_home.service MARK="# cloud_home" TTY_DEV="${INSTALL_TTY:-/dev/tty}"
    local BACKUP_DIR="${UNINSTALL_BACKUP_DIR:-/root}" DATA_DIR=cloud_home_data
    local DID=0 l mp src label ans v bak ts created
    local MPS=() TARGETS=() KEPT=()

    if [ "$NO_SYSTEM" = 0 ]; then
      [ "$(id -u)" = 0 ] || die "请用 root 运行（curl -fsSL <脚本地址> | sudo bash -s -- --uninstall）"
      [ "$(uname -s)" = Linux ] || die "本脚本只支持 Linux；macOS 见 packaging/macos/"
      need systemctl "需要 systemd"
    fi
    case "$ROOT" in
      / | /bin | /boot | /dev | /etc | /home | /lib | /opt | /proc | /root | /run | /sbin | /sys | /tmp | /usr | /var | "")
        die "安装目录不安全，拒绝删除: ${ROOT:-（空）}" ;;
      /*) ;;
      *) die "安装目录必须是绝对路径: $ROOT" ;;
    esac
    TMP="$(mktemp -d)"
    trap 'rm -rf "$TMP"' EXIT

    # 硬盘上的数据目录名随 .env 的 DRIVE_DATA_DIR（默认 cloud_home_data）。
    if [ -f "$ROOT/.env" ]; then
      v="$(sed -n 's/^DRIVE_DATA_DIR=//p' "$ROOT/.env" | tail -1 | tr -d "'\"")"
      if [ -n "$v" ]; then DATA_DIR="$v"; fi
    fi
    case "$DATA_DIR" in
      */* | . | ..) die "$ROOT/.env 里的 DRIVE_DATA_DIR 不是单层目录名，拒绝继续: $DATA_DIR" ;;
    esac

    # setup-drive.sh 写的 fstab 行（行尾标记 "# cloud_home"）→ 挂载点。
    if [ -f "$FSTAB" ]; then
      while IFS= read -r l; do
        mp="$(printf '%s\n' "$l" | awk '{print $2}')"
        case "$mp" in
          / | "") ;;
          /*) MPS+=("$mp") ;;
        esac
      done < <(grep -E "[[:space:]]$MARK\$" "$FSTAB" || true)
    fi

    # 硬盘上现存的数据目录：只有挂着才看得见。--purge-data 要删的是挂着的那些。
    for mp in ${MPS[@]+"${MPS[@]}"}; do
      src="$(findmnt -rno SOURCE "$mp" 2>/dev/null || true)"
      if [ -n "$src" ] && [ -d "$mp/$DATA_DIR" ]; then
        TARGETS+=("$mp")
      elif [ "$PURGE" = 1 ] && [ -z "$src" ]; then
        echo "硬盘还没挂载在 ${mp}，看不到上面的 ${DATA_DIR}。请接好硬盘、mount $mp 后重试，或去掉 --purge-data（不删数据）。没有改动任何东西。" >&2
        exit 1
      fi
    done

    # --purge-data：先问清楚再动手。读 /dev/tty（管道形式也行）；没有终端就拒绝。
    local CONFIRMED=()
    if [ "$PURGE" = 1 ] && [ ${#TARGETS[@]} -gt 0 ]; then
      if ! { : < "$TTY_DEV"; } 2>/dev/null; then
        echo "--purge-data 要在终端里输入确认，但没有可用的终端（管道里也需要能读 /dev/tty）。已拒绝，什么都没删。" >&2
        echo "不带 --purge-data 可以卸载并保留硬盘上的数据。" >&2
        exit 1
      fi
      exec 3< "$TTY_DEV"
      for mp in "${TARGETS[@]}"; do
        src="$(findmnt -rno SOURCE "$mp" 2>/dev/null || true)"
        label=""
        if command -v lsblk >/dev/null 2>&1; then label="$(lsblk -no LABEL "$src" 2>/dev/null | head -1 || true)"; fi
        echo "即将永久删除 ${mp}/${DATA_DIR}（所有用户的文件、数据库、回收站），无法恢复。" >&2
        if [ -n "$label" ]; then
          printf '确认请输入硬盘卷标 %s 或 DELETE（其它输入一律取消）: ' "$label" >&2
        else
          printf '确认请输入 DELETE（其它输入一律取消）: ' >&2
        fi
        IFS= read -r ans <&3 || ans=""
        if [ "$ans" = DELETE ] || { [ -n "$label" ] && [ "$ans" = "$label" ]; }; then
          CONFIRMED+=("$mp")
        else
          echo "已取消，没有改动任何东西。" >&2
          exit 1
        fi
      done
    fi

    # 1. 服务
    if [ -f "$SYSD/$UNIT" ]; then
      if [ "$NO_SYSTEM" = 0 ]; then
        systemctl disable --now "$UNIT" >/dev/null 2>&1 || true
        if systemctl is-active --quiet "$UNIT" 2>/dev/null; then
          die "无法停止 ${UNIT}。请先 systemctl stop cloud_home 再重试；没有删除任何东西。"
        fi
      fi
      rm -f "$SYSD/$UNIT"
      echo "已停止并停用服务，删除 $SYSD/${UNIT}。"
      DID=1
    fi

    # 2. 配置另存（含 JWT_SECRET 等密钥：只打印路径，权限 600）。
    if [ -f "$ROOT/.env" ]; then
      ts="$(date +%Y%m%d-%H%M%S)"
      bak="$BACKUP_DIR/cloud_home.env.bak-$ts"
      [ ! -e "$bak" ] || bak="$bak-$$"
      mkdir -p "$BACKUP_DIR" && ( umask 077; cp "$ROOT/.env" "$bak" ) \
        || die "无法把 $ROOT/.env 另存到 ${bak}；没有删除安装目录"
      chmod 600 "$bak"
      echo "已把配置另存为 ${bak}（权限 600，含密钥，请妥善保管）。重装后把它复制回 ${ROOT}/.env 即可沿用原来的口令与登录状态。"
      DID=1
    fi

    # 3. 硬盘上的数据：默认不动；--purge-data 且已确认才删。
    for mp in ${TARGETS[@]+"${TARGETS[@]}"}; do
      if [ "$PURGE" = 1 ]; then
        rm -rf "${mp:?}/${DATA_DIR:?}"
        echo "已永久删除 ${mp}/${DATA_DIR}。"
        DID=1
      else
        KEPT+=("$mp/$DATA_DIR")
      fi
    done

    # 4. fstab：先备份，只删带标记的行，findmnt --verify 不通过就还原；再卸载。
    created=""
    if [ -f "$SYSD/$UNIT.d/created-mount-points" ]; then created="$(cat "$SYSD/$UNIT.d/created-mount-points")"; fi
    if [ ${#MPS[@]} -gt 0 ]; then
      bak="$FSTAB.cloud_home.bak.$(date +%Y%m%d-%H%M%S)"
      [ ! -e "$bak" ] || bak="$bak-$$"
      cp -p "$FSTAB" "$bak" || die "无法备份 ${FSTAB}；没有改动它"
      grep -v "[[:space:]]$MARK\$" "$FSTAB" > "$TMP/fstab.new" || true
      cat "$TMP/fstab.new" > "$FSTAB" || { cat "$bak" > "$FSTAB"; die "无法写入 ${FSTAB}，已还原"; }
      if ! findmnt --verify --tab-file "$FSTAB" >"$TMP/verify.out" 2>&1; then
        if findmnt --verify --tab-file "$bak" >/dev/null 2>&1; then
          cat "$bak" > "$FSTAB" || echo "还原 $FSTAB 失败！请手动执行：cp $bak $FSTAB" >&2
          echo "findmnt --verify 对新 fstab 的报告：" >&2
          sed 's/^/  /' "$TMP/verify.out" >&2
          die "删掉 cloud_home 行后的 fstab 没通过 findmnt --verify，已把 $FSTAB 还原为备份 ${bak}。没有继续卸载。"
        fi
        echo "提示：$FSTAB 里本来就有 findmnt --verify 报告的问题（与本脚本无关），无法用它判断结果，继续。"
      fi
      echo "已备份 $FSTAB → ${bak}，并删掉其中标记 \"$MARK\" 的 ${#MPS[@]} 行。"
      DID=1
      for mp in "${MPS[@]}"; do
        if [ "$NO_SYSTEM" = 0 ] && [ -n "$(findmnt -rno SOURCE "$mp" 2>/dev/null || true)" ]; then
          if ! umount "$mp"; then
            cat "$bak" > "$FSTAB" || echo "还原 $FSTAB 失败！请手动执行：cp $bak $FSTAB" >&2
            die "无法卸载 ${mp}：有程序（或文件管理器）在使用。已把 $FSTAB 还原为备份，关掉占用后重新运行本命令。"
          fi
          echo "已卸载 ${mp}。"
        fi
      done
    fi

    # 5. 挂载点目录：只删 setup-drive.sh 当初新建的、且现在是空的（rmdir 本身就不删非空目录）。
    for mp in $created; do
      [ -d "$mp" ] || continue
      if [ "$NO_SYSTEM" = 0 ] && [ -n "$(findmnt -rno SOURCE "$mp" 2>/dev/null || true)" ]; then continue; fi
      if rmdir "$mp" 2>/dev/null; then echo "已删除空的挂载点目录 ${mp}。"; DID=1
      else echo "挂载点目录 $mp 不是空的，保留。"; fi
    done

    # 6. 安装目录。若硬盘还挂在里面，绝不递归删除。
    for mp in ${MPS[@]+"${MPS[@]}"}; do
      case "$mp/" in
        "$ROOT"/*)
          if [ -n "$(findmnt -rno SOURCE "$mp" 2>/dev/null || true)" ]; then
            die "$mp 仍挂载在安装目录 $ROOT 里，拒绝递归删除（会误删硬盘数据）。请先 umount $mp 再重试。"
          fi ;;
      esac
    done
    if [ -e "$ROOT" ] || [ -L "$ROOT" ]; then
      rm -rf "${ROOT:?}"
      echo "已删除 ${ROOT}（versions、update、logs、.env、dev_drive）。"
      DID=1
    fi

    # 7. systemd drop-in 与服务用户
    if [ -d "$SYSD/$UNIT.d" ]; then
      rm -rf "${SYSD:?}/$UNIT.d"
      echo "已删除 $SYSD/$UNIT.d。"
      DID=1
    fi
    if [ "$NO_SYSTEM" = 0 ]; then
      if id "$SVC_USER" >/dev/null 2>&1; then
        userdel "$SVC_USER" || die "无法删除用户 ${SVC_USER}（它名下还有进程？）。处理后重新运行本命令。"
        echo "已删除用户 ${SVC_USER}。"
        DID=1
      fi
      if getent group "$SVC_USER" >/dev/null 2>&1; then
        groupdel "$SVC_USER" || die "无法删除组 ${SVC_USER}。"
        echo "已删除组 ${SVC_USER}。"
        DID=1
      fi
      if [ "$DID" = 1 ]; then systemctl daemon-reload; fi
    fi

    if [ "$DID" = 0 ]; then
      echo "没有需要卸载的东西（Cloud Home 没装，或已经卸载干净），无事可做。"
      return 0
    fi
    echo "卸载完成。"
    if [ "$PURGE" = 1 ] && [ ${#CONFIRMED[@]} -gt 0 ]; then
      echo "外接硬盘上的数据已按你的确认永久删除。"
    elif [ ${#KEPT[@]} -gt 0 ]; then
      for v in "${KEPT[@]}"; do echo "硬盘上的数据原样保留（文件、数据库、回收站）：$v"; done
      echo "在同一块硬盘上重新安装 Cloud Home 并运行 setup-drive.sh，会自动接上这些数据；要彻底删除请用 --uninstall --purge-data。"
    else
      echo "外接硬盘上的 ${DATA_DIR} 文件夹没有被删除（卸载不碰硬盘上的数据）。在同一块硬盘上重新安装并运行 setup-drive.sh 会自动接上。"
    fi
  }

  if [ "$UNINSTALL" = 1 ]; then
    do_uninstall
    return 0
  fi

  if [ "$NO_SYSTEM" = 0 ]; then
    [ "$(id -u)" = 0 ] || die "请用 root 运行（curl -fsSL <脚本地址> | sudo bash）"
    [ "$(uname -s)" = Linux ] || die "本脚本只支持 Linux；macOS 见 packaging/macos/"
    need systemctl "需要 systemd"
  fi
  need curl "apt install curl"
  need minisign "apt install minisign；验签必需，不会跳过"
  need tar "apt install tar"

  local TARGET
  case "$(uname -m)" in
    x86_64 | amd64) TARGET=x86_64-unknown-linux-musl ;;
    aarch64 | arm64) TARGET=aarch64-unknown-linux-musl ;;
    *) die "不支持的架构: $(uname -m)" ;;
  esac

  # trap 在脚本退出时才触发，所以 TMP 用全局变量。
  TMP="$(mktemp -d)"
  trap 'rm -rf "$TMP"' EXIT

  # ---- 交互向导的辅助函数（只在全新安装且有终端时用到；读 /dev/tty，不读 stdin）----
  local TTY_DEV="${INSTALL_TTY:-/dev/tty}" PROMPTS=0 FRESH=0 BASE_URL="" TAG
  # --no-system 是测试模式：只有显式给了 INSTALL_TTY 才询问，免得测试脚本在开发者的终端上弹提示。
  if [ "$NO_PROMPT" = 0 ] && { [ "$NO_SYSTEM" = 0 ] || [ -n "${INSTALL_TTY:-}" ]; } && { : < "$TTY_DEV"; } 2>/dev/null; then
    PROMPTS=1
    exec 3< "$TTY_DEV" # 只打开一次，之后都从 fd 3 读（测试里的答案文件才会逐行前进）
  fi
  ask_yes() { # ask_yes <问题> [y]：直接回车时默认否；第二个参数给 y 则默认是
    local a="" hint="[y/N]"
    if [ "${2:-n}" = y ]; then hint="[Y/n]"; fi
    printf '%s %s ' "$1" "$hint" >&2
    IFS= read -r a <&3 || a=""
    case "$a" in
      y | Y | yes | YES) return 0 ;;
      "") [ "${2:-n}" = y ] ;;
      *) return 1 ;;
    esac
  }
  # set_env_key <键> <值>：替换 .env 里的该键（没有则追加）。值只经环境变量传给 awk，不进命令行参数；
  # 写回用重定向到原文件，保持其属主与 600 权限。
  set_env_key() {
    ENV_KEY="$1" ENV_VAL="$2" awk '
      BEGIN { k = ENVIRON["ENV_KEY"]; v = ENVIRON["ENV_VAL"] }
      index($0, k "=") == 1 { if (!done) { print k "=" v; done = 1 } next }
      { print }
      END { if (!done) print k "=" v }
    ' "$ROOT/.env" > "$TMP/env.new" </dev/null && cat "$TMP/env.new" > "$ROOT/.env"
    local rc=$?
    rm -f "$TMP/env.new"
    return $rc
  }
  prompt_admin_password() {
    local p1="" p2=""
    while :; do
      printf '管理员口令（至少 8 位，不含单引号和反斜杠；直接回车跳过）: ' >&2
      IFS= read -rs p1 <&3 || p1=""
      echo >&2
      if [ -z "$p1" ]; then
        echo "已跳过，未设置管理员口令（之后可在 ${ROOT}/.env 里添加 ADMIN_PASSWORD）。"
        return 0
      fi
      case "$p1" in
        *"'"* | *'\'*) echo "口令不能含单引号或反斜杠，请重输。" >&2; continue ;;
      esac
      if [ "${#p1}" -lt 8 ]; then echo "至少 8 位，请重输。" >&2; continue; fi
      printf '再输一遍确认: ' >&2
      IFS= read -rs p2 <&3 || p2=""
      echo >&2
      if [ "$p1" != "$p2" ]; then echo "两次不一致，请重输。" >&2; continue; fi
      set_env_key ADMIN_PASSWORD "'$p1'" || die "写入 ${ROOT}/.env 失败"
      echo "已设置管理员口令（保存在 ${ROOT}/.env，权限 600）。"
      return 0
    done
  }
  # 下载 setup-drive.sh 与签名（与装包同一个发布），验签通过才运行；失败只提示，不影响已完成的安装。
  run_drive_setup() {
    if curl -fsSL "$BASE_URL/setup-drive.sh" -o "$TMP/setup-drive.sh" </dev/null \
      && curl -fsSL "$BASE_URL/setup-drive.sh.minisig" -o "$TMP/setup-drive.sh.minisig" </dev/null; then
      if minisign -Vm "$TMP/setup-drive.sh" -x "$TMP/setup-drive.sh.minisig" -P "$PUBLIC_KEY" >/dev/null </dev/null; then
        bash "$TMP/setup-drive.sh" </dev/null || echo "硬盘设置没有完成（原因见上）。修好后可再运行：sudo bash setup-drive.sh" >&2
      else
        echo "setup-drive.sh 签名校验失败，已跳过硬盘设置。" >&2
      fi
    else
      echo "无法从 ${BASE_URL} 下载 setup-drive.sh（这个发布可能还没附带它），已跳过硬盘设置。" >&2
    fi
  }

  # 读 .env 里某个键的值（去掉引号）；没有则空。
  env_value() { sed -n "s/^$1=//p" "$ROOT/.env" 2>/dev/null | tail -1 | tr -d "'\""; }
  # 这台机器第一个私网 IPv4（10/8、172.16/12、192.168/16）；找不到则空。
  first_private_ip() {
    local ips=""
    if command -v ip >/dev/null 2>&1; then
      ips="$(ip -4 -o addr show 2>/dev/null | awk '{print $4}' | cut -d/ -f1)"
    elif command -v hostname >/dev/null 2>&1; then
      ips="$(hostname -I 2>/dev/null | tr ' ' '\n')"
    fi
    printf '%s\n' "$ips" | grep -E '^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)' | head -1 || true
  }
  # Debian/Ubuntu 默认没有 mDNS 响应程序：装 avahi-daemon，同一网络里的设备才能用 <主机名>.local 找到这台机器。
  setup_mdns() {
    if command -v avahi-daemon >/dev/null 2>&1; then
      echo "avahi-daemon 已安装，同一网络里的设备可以用 <主机名>.local 找到这台机器。"
      return 0
    fi
    if ! command -v apt-get >/dev/null 2>&1; then
      echo "没有找到 avahi-daemon，也没有 apt-get。用 .local 名字访问需要 avahi（mDNS）：请用你的发行版的包管理器安装 avahi（Fedora: sudo dnf install avahi nss-mdns；Arch: sudo pacman -S avahi nss-mdns），再运行 sudo systemctl enable --now avahi-daemon。不装也行：用下面的 IP 地址访问。"
      return 0
    fi
    if [ "$PROMPTS" = 1 ]; then
      if ! ask_yes "安装 avahi-daemon（apt），让家里的设备能用 <主机名>.local 找到这台机器？" y; then
        echo "已跳过 avahi。需要时运行：sudo apt-get install avahi-daemon && sudo systemctl enable --now avahi-daemon。现在可以用下面的 IP 地址访问。"
        return 0
      fi
    else
      echo "没有终端可询问：为了让家里的设备能用 <主机名>.local 找到这台机器，现在用 apt 安装 avahi-daemon 并启用它（只做局域网名字广播；不想要就卸载它）。"
    fi
    if DEBIAN_FRONTEND=noninteractive apt-get install -y avahi-daemon </dev/null; then
      systemctl enable --now avahi-daemon </dev/null \
        || echo "avahi-daemon 已安装，但没能启用；请运行 sudo systemctl enable --now avahi-daemon。" >&2
    else
      echo "avahi-daemon 安装失败（原因见上）；用下面的 IP 地址访问即可，或之后手动 sudo apt-get install avahi-daemon。" >&2
    fi
  }
  # 结束时告诉用户怎么打开这台机器：.local 名字与 IP 备用地址（明文 HTTP，只在家庭网络里用）。
  print_addresses() {
    local host port name ip
    host="$(env_value SERVER_HOST)"
    port="$(env_value SERVER_PORT)"
    if [ -z "$port" ]; then port=8080; fi
    echo
    case "${host:-127.0.0.1}" in
      127.0.0.1 | localhost)
        echo "现在只监听本机：在这台机器上打开 http://127.0.0.1:${port}"
        echo "要让家里的其它设备访问，把 ${ROOT}/.env 里的 SERVER_HOST 改成 0.0.0.0 并重启服务。"
        return 0 ;;
    esac
    name="$( (hostname -s 2>/dev/null || hostname 2>/dev/null) | head -1 | cut -d. -f1)"
    ip="$(first_private_ip)"
    echo "在家里的任何设备上打开这台机器："
    if [ -n "$name" ]; then echo "  http://${name}.local:${port}"; fi
    if [ -n "$ip" ]; then echo "  http://${ip}:${port}   （备用：直接用 IP）"; fi
    if [ -z "$name" ] && [ -z "$ip" ]; then echo "  http://<这台机器的 IP>:${port}"; fi
    echo "这是明文 HTTP，只在家庭网络里使用；从外面访问要走反向代理 + HTTPS，管理操作只能在家里做。"
  }

  if [ -L "$ROOT/current" ]; then
    echo "已安装（current -> $(readlink "$ROOT/current")），升级请用在线更新；不覆盖。"
  else
    # 1. 定位发布：指定版本 → 该 tag；beta → 最新 Release 的 tag；stable → GitHub 的 latest（不含预发布）。
    if [ -n "$WANT_VERSION" ]; then
      BASE_URL="$RELEASES_URL/download/v$WANT_VERSION"
    elif [ "$CHANNEL" = beta ]; then
      curl -fsSL "$API_URL" -o "$TMP/releases.json" </dev/null || die "取不到 Release 列表（${API_URL}）"
      # 列表按时间新到旧；不依赖 jq：取第一个 tag_name（与在线更新器的选法一致）。
      TAG="$(grep -o '"tag_name": *"[^"]*"' "$TMP/releases.json" | head -1 | sed 's/.*: *"\(.*\)"/\1/')"
      printf '%s' "${TAG#v}" | grep -Eq "$VERSION_RE" || die "Release 列表里没有可用的版本标签: $TAG"
      WANT_VERSION="${TAG#v}"
      BASE_URL="$RELEASES_URL/download/$TAG"
    else
      BASE_URL="$RELEASES_URL/latest/download"
    fi

    # 2. 先验签再解析：清单与签名来自同一个发布。
    curl -fsSL "$BASE_URL/manifest.json" -o "$TMP/manifest.json" </dev/null \
      || die "下载清单失败（$BASE_URL/manifest.json）；稳定版尚未发布时请用 --channel beta 或 --version"
    curl -fsSL "$BASE_URL/manifest.json.minisig" -o "$TMP/manifest.json.minisig" </dev/null \
      || die "下载清单签名失败（$BASE_URL/manifest.json.minisig）"
    minisign -Vm "$TMP/manifest.json" -x "$TMP/manifest.json.minisig" -P "$PUBLIC_KEY" >/dev/null </dev/null \
      || die "清单签名校验失败，已中止"

    # 3. 解析（格式由 scripts/make_manifest.py 的 json.dumps(indent=2) 固定；签名已保证内容可信）。
    local VERSION WANT_SHA PKG
    VERSION="$(sed -n 's/^  "version": "\([^"]*\)",$/\1/p' "$TMP/manifest.json" | head -1)"
    printf '%s' "$VERSION" | grep -Eq "$VERSION_RE" || die "清单版本无效: $VERSION"
    if [ -n "$WANT_VERSION" ] && [ "$VERSION" != "$WANT_VERSION" ]; then
      die "清单版本 $VERSION 与要求的 $WANT_VERSION 不符，已中止"
    fi
    WANT_SHA="$(awk -v t="\"$TARGET\": {" 'index($0, t) {f=1} f && /"sha256":/ {gsub(/[",]/, "", $2); print $2; exit}' "$TMP/manifest.json")"
    printf '%s' "$WANT_SHA" | grep -Eq '^[0-9a-fA-F]{64}$' || die "清单里没有 $TARGET 的安装包"

    # 4. 下载、校验 sha256，只解出 cloud_home 一个文件并自检。
    PKG="cloud_home-$VERSION-$TARGET"
    curl -fSL "$BASE_URL/$PKG.tar.gz" -o "$TMP/$PKG.tar.gz" </dev/null
    [ "$(sha256_of "$TMP/$PKG.tar.gz" | tr 'A-F' 'a-f')" = "$(printf '%s' "$WANT_SHA" | tr 'A-F' 'a-f')" ] \
      || die "安装包 sha256 不符，已中止"
    mkdir "$TMP/x"
    tar -xzf "$TMP/$PKG.tar.gz" -C "$TMP/x" "$PKG/cloud_home" </dev/null
    chmod 755 "$TMP/x/$PKG/cloud_home"
    "$TMP/x/$PKG/cloud_home" --self-test </dev/null | grep -q "^ok $VERSION " || die "新二进制自检失败"

    # 5. 布局：versions/<ver>/cloud_home + current 链接（更新器仅在 current 为符号链接时启用）。
    mkdir -p "$ROOT/versions/$VERSION" "$ROOT/update" "$ROOT/logs"
    mv "$TMP/x/$PKG/cloud_home" "$ROOT/versions/$VERSION/cloud_home"
    ln -sfn "versions/$VERSION" "$ROOT/current"

    # 6. 配置：首次生成 .env（JWT_SECRET 随机，绝不打印）；已有则保留。
    if [ ! -e "$ROOT/.env" ]; then
      (
        umask 077
        {
          echo "# 由 install.sh 生成；完整配置项见仓库 .env.example"
          echo "JWT_SECRET=$(head -c 48 /dev/urandom | base64 | tr -d '\n')"
          echo "# 监听地址：0.0.0.0 = 家里的其它设备也能访问；127.0.0.1 = 只有本机（install.sh 按安装时的选择写入）"
          echo "SERVER_HOST=127.0.0.1"
          echo "LOG_DIR=$ROOT/logs"
          echo "# 在线更新通道：stable 或 beta（beta 同时接收 -rc 预发布）；改后重启服务生效"
          echo "UPDATE_CHANNEL=$CHANNEL"
          echo "# 注册模式：首次安装用 open（注册即可用，家人先各自注册）；注册完后改成 approval 再重启服务，新账户就要管理员批准"
          echo "REGISTRATION_MODE=open"
          echo "# 照片地图（可选）：填入浏览器 Key 后重启服务；高德安全密钥只留在服务端"
          echo "# MAPS_GOOGLE_API_KEY="
          echo "# MAPS_GOOGLE_MAP_ID="
          echo "# MAPS_AMAP_KEY="
          echo "# MAPS_AMAP_SECURITY_CODE="
        } > "$ROOT/.env"
      )
      NEW_ENV=1
      echo "已写入 REGISTRATION_MODE=open：家人注册后即可使用；都注册完后把 ${ROOT}/.env 里的 REGISTRATION_MODE 改成 approval 并重启服务，之后新账户需管理员批准。"
    fi
    FRESH=1

    # 7. 交互向导（口令、局域网）：在服务启动前写进 .env。局域网只改这次新建的 .env，已有的 .env 不动。
    if [ "$PROMPTS" = 1 ]; then
      echo
      if ask_yes "现在设置管理员口令 ADMIN_PASSWORD（用于在线更新等运维操作）？"; then prompt_admin_password; fi
    fi
    if [ "$NEW_ENV" = 1 ]; then
      if [ "$LOCAL_ONLY" = 1 ]; then
        echo "按 --local-only：保持只监听本机（SERVER_HOST=127.0.0.1）。"
      elif [ "$PROMPTS" = 1 ]; then
        if ask_yes "允许家里的其它设备访问（SERVER_HOST=0.0.0.0）？只在家庭网络里用，明文 HTTP" y; then
          set_env_key SERVER_HOST 0.0.0.0 || die "写入 ${ROOT}/.env 失败"
          echo "已设置 SERVER_HOST=0.0.0.0。"
        fi
      else
        set_env_key SERVER_HOST 0.0.0.0 || die "写入 ${ROOT}/.env 失败"
        echo "没有终端可询问：已开放家庭网络访问（SERVER_HOST=0.0.0.0）。只想本机用？加 --local-only 重装，或把 ${ROOT}/.env 里的 SERVER_HOST 改回 127.0.0.1。"
      fi
    fi
  fi

  if [ "$NO_SYSTEM" = 1 ]; then
    echo "完成（--no-system）：已布置 ${ROOT}，未建用户、未写服务。"
    if [ "$FRESH" = 1 ] && [ "${INSTALL_AVAHI:-}" = 1 ] && [ "$(env_value SERVER_HOST)" = 0.0.0.0 ]; then setup_mdns; fi
    if [ "$FRESH" = 1 ] && [ "$PROMPTS" = 1 ] && ask_yes "现在设置外接硬盘？"; then run_drive_setup; fi
    if [ "$FRESH" = 1 ]; then print_addresses; fi
    return 0
  fi

  # 8. 系统用户、属主、服务。更新器要在安装目录里写 versions/ 与 update/，所以整个目录归 cloudhome。
  id "$SVC_USER" >/dev/null 2>&1 \
    || useradd --system --home-dir "$ROOT" --shell /usr/sbin/nologin "$SVC_USER"
  chown -R "$SVC_USER:$SVC_USER" "$ROOT"
  chmod 600 "$ROOT/.env"

  cat > /etc/systemd/system/cloud_home.service <<UNIT_EOF
[Unit]
Description=Cloud Home
After=network-online.target local-fs.target
Wants=network-online.target

[Service]
User=$SVC_USER
WorkingDirectory=$ROOT
ExecStart=$ROOT/current/cloud_home
# 在线更新靠「进程退出后总是被拉起」切换版本，必须 always（含退出码 0）。
Restart=always
RestartSec=2

[Install]
WantedBy=multi-user.target
UNIT_EOF

  systemctl daemon-reload
  systemctl enable --now cloud_home.service
  echo "完成：cloud_home 已安装并启动（systemctl status cloud_home），配置在 $ROOT/.env。"
  echo "提示：服务以 ${SVC_USER} 运行，外接硬盘的挂载点须对该用户可写。"
  if [ "$FRESH" = 1 ] && [ "$(env_value SERVER_HOST)" = 0.0.0.0 ]; then setup_mdns; fi
  if [ "$FRESH" = 1 ] && [ "$PROMPTS" = 1 ]; then
    echo
    if ask_yes "现在设置外接硬盘（引导式，不会格式化硬盘）？"; then
      run_drive_setup
    else
      echo "以后随时可运行：curl -fsSL $RELEASES_URL/latest/download/setup-drive.sh | sudo bash"
    fi
  else
    echo "外接硬盘设置：curl -fsSL $RELEASES_URL/latest/download/setup-drive.sh | sudo bash"
  fi
  if [ "$FRESH" = 1 ]; then print_addresses; fi
}

main "$@"
