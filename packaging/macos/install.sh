#!/usr/bin/env bash
# Cloud Home 一体机安装脚本（macOS，Apple 芯片）。一行命令安装（稳定版）：
#   curl -fsSL https://github.com/cia1099/cloud_home/releases/latest/download/install-macos.sh | sudo bash
# 选项写在 bash -s -- 之后（管道）或脚本名之后（先下载再运行）：
#   curl -fsSL <脚本地址> | sudo bash -s -- --channel beta
#   curl -fsSL <脚本地址> | sudo bash -s -- --version 0.4.0-rc.1
#
# 流程与 packaging/linux/install.sh 相同（minisign 验签 → sha256 → 布置 /opt/cloud_home 与 current 链接），
# 服务用 launchd LaunchDaemon（KeepAlive），以执行 sudo 的登录用户运行（不另建系统用户）。
# 需要 minisign：brew install minisign。已安装（current 存在）则不覆盖。
# 整个脚本体都在 main 函数里、最后一行才调用：下载被截断时只会语法错误，什么都不执行；脚本不读 stdin。
#
# 外接硬盘与权限（R-108 调研结论，未在带外接盘的真机上逐项验证，如与实测不符请以实测为准）：
#   - 不存在 Linux 那种「桌面自动挂载给了别的用户」的问题：服务以 sudo 的调用用户（通常就是登录用户）运行，
#     macOS 把外接盘挂在 /Volumes/<卷名>，exFAT/FAT/NTFS 等无 Unix 属主的卷对登录用户本来就可读写，
#     APFS/HFS+ 外接卷默认「忽略属主」。所以不需要 fstab、也没有等价的 setup-drive 脚本。
#   - 真正可能挡住的是 TCC（隐私保护）：访问「可移除卷宗」受系统隐私控制。LaunchDaemon 没有图形会话，
#     不会弹出授权询问（旧提示里说的「弹窗允许」对守护进程并不成立），无授权时表现为读写外接盘报
#     「Operation not permitted」。解法：系统设置 → 隐私与安全性 → 完全磁盘访问权限，把 /opt/cloud_home/current/cloud_home
#     加进去（点 + 后用 Cmd+Shift+G 输入路径），再 sudo launchctl kickstart -k system/com.cloudhome.server。
#   - 在线更新会换 versions/<ver>/ 下的二进制；授权是否跨版本保留取决于 macOS 对该路径/签名的记录，更新后若
#     又读不了外接盘，需重新授权一次。文档页应写明这一点。
#
# 选项：
#   --channel stable|beta   发布通道，默认 stable；beta = 最新的 Release（含 -rc 预发布）。写入 .env 的 UPDATE_CHANNEL
#   --version X.Y.Z[-rc.N]  安装指定版本（可带前缀 v），与 --channel 互斥；带预发布后缀的版本把 UPDATE_CHANNEL 写成 beta，否则 stable
#   --local-only            新建 .env 时保持只监听本机（SERVER_HOST=127.0.0.1）。默认开放局域网（SERVER_HOST=0.0.0.0），
#                           让家里的其它设备能打开；结束时打印 http://<电脑名>.local:<端口>（macOS 原生解析 .local，
#                           名字来自 scutil --get LocalHostName）与备用的 http://<局域网 IP>:<端口>。已有的 .env 不改。
#                           明文 HTTP，只在家庭网络里用；从外面访问要走反向代理 + HTTPS，管理操作只能在家里做
#   --no-system             只布置目录与文件，不写 launchd（测试用，可非 root）
#   --uninstall             卸载（见下文「卸载」），不能与 --channel/--version 同用；可重复运行
#   --purge-data            只与 --uninstall 一起用：连外接硬盘上的 cloud_home_data 一起永久删除（须在终端里确认）
#   --help                  显示用法
#
# 卸载（--uninstall，需 root；管道形式：curl -fsSL <脚本地址> | sudo bash -s -- --uninstall）：
#   bootout 并删除 LaunchDaemon plist → 把 .env 另存为服务用户主目录下的 cloud_home.env.bak-<时间>（权限 600，含密钥；
#   只打印路径，不打印内容）→ 删除 /opt/cloud_home（versions/ update/ logs/ .env dev_drive）。本安装器只建这两样东西：
#   macOS 上没有 fstab、没有专用用户，所以没有别的要清理。
#   默认绝不删外接硬盘上的 cloud_home_data（文件、数据库、回收站）：只打印它的位置；在同一块硬盘上重装就会接上。
#   --purge-data 才会删它，且必须先在终端（读 /dev/tty，管道形式也行）输入卷名或 DELETE；没有终端就拒绝，什么都不删。
#   绝不格式化硬盘。没装、装了一半、已经卸载过，都会成功退出并说明「无事可做」。
# 环境变量（测试用，生产勿设）：UPDATE_ROOT、CLOUD_HOME_BASE_URL、CLOUD_HOME_API_URL、CLOUD_HOME_PUBLIC_KEY（含义同 Linux 版）；
# 卸载另有：INSTALL_TTY（代替 /dev/tty）、LAUNCHD_DIR（代替 /Library/LaunchDaemons）、VOLUMES_DIR（代替 /Volumes）、
# UNINSTALL_BACKUP_DIR（代替服务用户主目录，存放 .env 备份）。--uninstall 与 --no-system 同用时不检查 root、不调用 launchctl。
set -euo pipefail

main() {
  # 必须与 src/update/mod.rs 的 PUBLIC_KEY 一致（有单元测试守护）。
  PUBLIC_KEY="${CLOUD_HOME_PUBLIC_KEY:-RWR4IcEpkUB52UT0pqy7cHKuT1IKMRljRctf8rcOYT332Z29K23oGbp3}"
  RELEASES_URL="${CLOUD_HOME_BASE_URL:-https://github.com/cia1099/cloud_home/releases}"
  API_URL="${CLOUD_HOME_API_URL:-https://api.github.com/repos/cia1099/cloud_home/releases?per_page=10}"
  ROOT="${UPDATE_ROOT:-/opt/cloud_home}"
  LABEL="com.cloudhome.server"
  PLIST="${LAUNCHD_DIR:-/Library/LaunchDaemons}/$LABEL.plist"
  TARGET=aarch64-apple-darwin
  VERSION_RE='^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.]+)?$'

  die() { echo "错误: $*" >&2; exit 1; }
  need() { command -v "$1" >/dev/null 2>&1 || die "缺少命令 $1（$2）"; }

  usage() {
    cat <<'USAGE_EOF'
Cloud Home 安装脚本（macOS，Apple 芯片，需 root）

用法：curl -fsSL https://github.com/cia1099/cloud_home/releases/latest/download/install-macos.sh | sudo bash -s -- [选项]
      或  sudo bash install.sh [选项]

安装选项：
  --channel stable|beta   发布通道，默认 stable；beta = 最新的 Release（含 -rc 预发布）
  --version X.Y.Z[-rc.N]  安装指定版本，与 --channel 互斥
  --local-only            保持只监听本机（SERVER_HOST=127.0.0.1），不开放局域网访问；默认开放
  --no-system             只布置目录与文件，不写 launchd（测试用）

卸载：
  --uninstall             停止并删除 LaunchDaemon 与 /opt/cloud_home；.env 先另存为服务用户主目录下的
                          cloud_home.env.bak-<时间>。默认不删外接硬盘上的 cloud_home_data，在同一块硬盘上重装会接上。
                          可重复运行。
  --purge-data            与 --uninstall 一起用：连 cloud_home_data 一起永久删除；须在终端输入卷名或 DELETE
                          确认，没有终端就拒绝。绝不格式化硬盘。

  --help                  显示本说明
USAGE_EOF
  }

  local NO_SYSTEM=0 LOCAL_ONLY=0 FRESH=0 UNINSTALL=0 PURGE=0 CHANNEL="" WANT_VERSION=""
  while [ $# -gt 0 ]; do
    case "$1" in
      --no-system) NO_SYSTEM=1 ;;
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

  local SVC_USER="${SUDO_USER:-$(id -un)}"

  # 读 .env 里某个键的值（去掉引号）；没有则空。
  env_value() { sed -n "s/^$1=//p" "$ROOT/.env" 2>/dev/null | tail -1 | tr -d "'\""; }
  # 结束时告诉用户怎么打开这台电脑：.local 名字（macOS 原生解析）与 IP 备用地址（明文 HTTP，只在家庭网络里用）。
  print_addresses() {
    local host port name ip i
    host="$(env_value SERVER_HOST)"
    port="$(env_value SERVER_PORT)"
    if [ -z "$port" ]; then port=8080; fi
    echo
    case "${host:-127.0.0.1}" in
      127.0.0.1 | localhost)
        echo "现在只监听本机：在这台电脑上打开 http://127.0.0.1:${port}"
        echo "要让家里的其它设备访问，把 ${ROOT}/.env 里的 SERVER_HOST 改成 0.0.0.0 并重启服务。"
        return 0 ;;
    esac
    name="$(scutil --get LocalHostName 2>/dev/null || hostname -s 2>/dev/null || true)"
    ip=""
    for i in en0 en1 en2; do
      ip="$(ipconfig getifaddr "$i" 2>/dev/null || true)"
      case "$ip" in 10.* | 192.168.* | 172.1[6-9].* | 172.2[0-9].* | 172.3[01].*) break ;; *) ip="" ;; esac
    done
    echo "在家里的任何设备上打开这台电脑："
    if [ -n "$name" ]; then echo "  http://${name}.local:${port}"; fi
    if [ -n "$ip" ]; then echo "  http://${ip}:${port}   （备用：直接用 IP）"; fi
    if [ -z "$name" ] && [ -z "$ip" ]; then echo "  http://<这台电脑的 IP>:${port}"; fi
    echo "这是明文 HTTP，只在家庭网络里使用；从外面访问要走反向代理 + HTTPS，管理操作只能在家里做。"
  }

  # ---- 卸载（--uninstall）。每一步只在确有东西可删时才动手并说明；删不干净就中止、非零退出，再运行一次即可接着做 ----
  do_uninstall() {
    local TTY_DEV="${INSTALL_TTY:-/dev/tty}" VOLS="${VOLUMES_DIR:-/Volumes}" DATA_DIR=cloud_home_data
    local DID=0 d v ans bak home
    local TARGETS=() KEPT=() CONFIRMED=()

    if [ "$NO_SYSTEM" = 0 ]; then
      [ "$(id -u)" = 0 ] || die "请用 root 运行（curl -fsSL <脚本地址> | sudo bash -s -- --uninstall）"
      [ "$(uname -s)" = Darwin ] || die "本脚本只支持 macOS；Linux 见 packaging/linux/"
    fi
    case "$ROOT" in
      / | /Applications | /Library | /System | /Users | /Volumes | /bin | /etc | /opt | /private | /sbin | /tmp | /usr | /var | "")
        die "安装目录不安全，拒绝删除: ${ROOT:-（空）}" ;;
      /*) ;;
      *) die "安装目录必须是绝对路径: $ROOT" ;;
    esac

    # 硬盘上的数据目录名随 .env 的 DRIVE_DATA_DIR（默认 cloud_home_data）。
    if [ -f "$ROOT/.env" ]; then
      v="$(sed -n 's/^DRIVE_DATA_DIR=//p' "$ROOT/.env" | tail -1 | tr -d "'\"")"
      if [ -n "$v" ]; then DATA_DIR="$v"; fi
    fi
    case "$DATA_DIR" in
      */* | . | ..) die "$ROOT/.env 里的 DRIVE_DATA_DIR 不是单层目录名，拒绝继续: $DATA_DIR" ;;
    esac

    # 外接卷在 /Volumes/<卷名>；/Volumes 里指向启动盘的符号链接不算。
    for d in "$VOLS"/*; do
      if [ -d "$d" ] && [ ! -L "$d" ] && [ -d "$d/$DATA_DIR" ]; then TARGETS+=("$d"); fi
    done

    # --purge-data：先问清楚再动手。读 /dev/tty（管道形式也行）；没有终端就拒绝。
    if [ "$PURGE" = 1 ] && [ ${#TARGETS[@]} -gt 0 ]; then
      if ! { : < "$TTY_DEV"; } 2>/dev/null; then
        echo "--purge-data 要在终端里输入确认，但没有可用的终端（管道里也需要能读 /dev/tty）。已拒绝，什么都没删。" >&2
        echo "不带 --purge-data 可以卸载并保留硬盘上的数据。" >&2
        exit 1
      fi
      exec 3< "$TTY_DEV"
      for d in "${TARGETS[@]}"; do
        echo "即将永久删除 ${d}/${DATA_DIR}（所有用户的文件、数据库、回收站），无法恢复。" >&2
        printf '确认请输入卷名 %s 或 DELETE（其它输入一律取消）: ' "$(basename "$d")" >&2
        IFS= read -r ans <&3 || ans=""
        if [ "$ans" = DELETE ] || [ "$ans" = "$(basename "$d")" ]; then
          CONFIRMED+=("$d")
        else
          echo "已取消，没有改动任何东西。" >&2
          exit 1
        fi
      done
    fi

    # 1. 服务
    if [ -f "$PLIST" ]; then
      if [ "$NO_SYSTEM" = 0 ]; then
        launchctl bootout "system/$LABEL" >/dev/null 2>&1 || true
        if launchctl print "system/$LABEL" >/dev/null 2>&1; then
          die "无法停止 ${LABEL}。请先 sudo launchctl bootout system/$LABEL 再重试；没有删除任何东西。"
        fi
      fi
      rm -f "$PLIST"
      echo "已停止服务并删除 ${PLIST}。"
      DID=1
    fi

    # 2. 配置另存（含 JWT_SECRET 等密钥：只打印路径，权限 600；属主给服务用户，好让他自己读到）。
    if [ -f "$ROOT/.env" ]; then
      home="${UNINSTALL_BACKUP_DIR:-}"
      if [ -z "$home" ]; then
        home="$(dscl . -read "/Users/$SVC_USER" NFSHomeDirectory 2>/dev/null | awk '{print $2}')"
        [ -n "$home" ] || home="/var/root"
      fi
      bak="$home/cloud_home.env.bak-$(date +%Y%m%d-%H%M%S)"
      [ ! -e "$bak" ] || bak="$bak-$$"
      mkdir -p "$home" && ( umask 077; cp "$ROOT/.env" "$bak" ) \
        || die "无法把 $ROOT/.env 另存到 ${bak}；没有删除安装目录"
      chmod 600 "$bak"
      if [ "$(id -u)" = 0 ] && [ "$SVC_USER" != root ]; then chown "$SVC_USER" "$bak"; fi
      echo "已把配置另存为 ${bak}（权限 600，含密钥，请妥善保管）。重装后把它复制回 ${ROOT}/.env 即可沿用原来的口令与登录状态。"
      DID=1
    fi

    # 3. 硬盘上的数据：默认不动；--purge-data 且已确认才删。
    for d in ${TARGETS[@]+"${TARGETS[@]}"}; do
      if [ "$PURGE" = 1 ]; then
        rm -rf "${d:?}/${DATA_DIR:?}"
        echo "已永久删除 ${d}/${DATA_DIR}。"
        DID=1
      else
        KEPT+=("$d/$DATA_DIR")
      fi
    done

    # 4. 安装目录（外接盘在 /Volumes 下，不在这里面）。
    if [ -e "$ROOT" ] || [ -L "$ROOT" ]; then
      rm -rf "${ROOT:?}"
      echo "已删除 ${ROOT}（versions、update、logs、.env、dev_drive）。"
      DID=1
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
      echo "在同一块硬盘上重新安装 Cloud Home，会自动接上这些数据；要彻底删除请用 --uninstall --purge-data。"
    else
      echo "外接硬盘上的 ${DATA_DIR} 文件夹没有被删除（卸载不碰硬盘上的数据）。在同一块硬盘上重新安装会自动接上。"
    fi
  }

  if [ "$UNINSTALL" = 1 ]; then
    do_uninstall
    return 0
  fi

  if [ "$NO_SYSTEM" = 0 ]; then
    [ "$(id -u)" = 0 ] || die "请用 root 运行（curl -fsSL <脚本地址> | sudo bash）"
    [ "$(uname -s)" = Darwin ] || die "本脚本只支持 macOS；Linux 见 packaging/linux/"
    [ "$SVC_USER" != root ] || die "请用 sudo 从普通用户运行，服务不以 root 身份运行"
  fi
  need curl "系统自带"
  need minisign "brew install minisign；验签必需，不会跳过"
  [ "$(uname -m)" = arm64 ] || die "只发布 Apple 芯片（arm64）安装包，本机是 $(uname -m)"

  # trap 在脚本退出时才触发，所以 TMP 用全局变量。
  TMP="$(mktemp -d)"
  trap 'rm -rf "$TMP"' EXIT

  if [ -L "$ROOT/current" ]; then
    echo "已安装（current -> $(readlink "$ROOT/current")），升级请用在线更新；不覆盖。"
  else
    # 1. 定位发布：指定版本 → 该 tag；beta → 最新 Release 的 tag；stable → GitHub 的 latest（不含预发布）。
    local BASE_URL TAG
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

    # 2. 先验签再解析。
    curl -fsSL "$BASE_URL/manifest.json" -o "$TMP/manifest.json" </dev/null \
      || die "下载清单失败（$BASE_URL/manifest.json）；稳定版尚未发布时请用 --channel beta 或 --version"
    curl -fsSL "$BASE_URL/manifest.json.minisig" -o "$TMP/manifest.json.minisig" </dev/null \
      || die "下载清单签名失败（$BASE_URL/manifest.json.minisig）"
    minisign -Vm "$TMP/manifest.json" -x "$TMP/manifest.json.minisig" -P "$PUBLIC_KEY" >/dev/null </dev/null \
      || die "清单签名校验失败，已中止"

    local VERSION WANT_SHA PKG GOT_SHA
    VERSION="$(sed -n 's/^  "version": "\([^"]*\)",$/\1/p' "$TMP/manifest.json" | head -1)"
    printf '%s' "$VERSION" | grep -Eq "$VERSION_RE" || die "清单版本无效: $VERSION"
    if [ -n "$WANT_VERSION" ] && [ "$VERSION" != "$WANT_VERSION" ]; then
      die "清单版本 $VERSION 与要求的 $WANT_VERSION 不符，已中止"
    fi
    WANT_SHA="$(awk -v t="\"$TARGET\": {" 'index($0, t) {f=1} f && /"sha256":/ {gsub(/[",]/, "", $2); print $2; exit}' "$TMP/manifest.json")"
    printf '%s' "$WANT_SHA" | grep -Eq '^[0-9a-fA-F]{64}$' || die "清单里没有 $TARGET 的安装包"

    # 3. 下载、校验 sha256，只解出 cloud_home 一个文件并自检。
    PKG="cloud_home-$VERSION-$TARGET"
    curl -fSL "$BASE_URL/$PKG.tar.gz" -o "$TMP/$PKG.tar.gz" </dev/null
    GOT_SHA="$(shasum -a 256 "$TMP/$PKG.tar.gz" | cut -d' ' -f1)"
    [ "$(printf '%s' "$GOT_SHA" | tr 'A-F' 'a-f')" = "$(printf '%s' "$WANT_SHA" | tr 'A-F' 'a-f')" ] \
      || die "安装包 sha256 不符，已中止"
    mkdir "$TMP/x"
    tar -xzf "$TMP/$PKG.tar.gz" -C "$TMP/x" "$PKG/cloud_home" </dev/null
    chmod 755 "$TMP/x/$PKG/cloud_home"
    "$TMP/x/$PKG/cloud_home" --self-test </dev/null | grep -q "^ok $VERSION " || die "新二进制自检失败"

    # 4. 布局（与更新器一致）。
    mkdir -p "$ROOT/versions/$VERSION" "$ROOT/update" "$ROOT/logs"
    mv "$TMP/x/$PKG/cloud_home" "$ROOT/versions/$VERSION/cloud_home"
    ln -sfn "versions/$VERSION" "$ROOT/current"

    FRESH=1

    # 5. 首次生成 .env（JWT_SECRET 随机，绝不打印）；已有则保留（局域网设置也不动已有的 .env）。
    if [ ! -e "$ROOT/.env" ]; then
      local HOST_VALUE=0.0.0.0
      if [ "$LOCAL_ONLY" = 1 ]; then
        HOST_VALUE=127.0.0.1
        echo "按 --local-only：保持只监听本机（SERVER_HOST=127.0.0.1）。"
      else
        echo "已开放家庭网络访问（SERVER_HOST=0.0.0.0）。只想本机用？加 --local-only 重装，或把 ${ROOT}/.env 里的 SERVER_HOST 改回 127.0.0.1。"
      fi
      (
        umask 077
        {
          echo "# 由 install.sh 生成；完整配置项见仓库 .env.example"
          echo "JWT_SECRET=$(head -c 48 /dev/urandom | base64 | tr -d '\n')"
          echo "# 监听地址：0.0.0.0 = 家里的其它设备也能访问；127.0.0.1 = 只有本机（install.sh 按 --local-only 写入）"
          echo "SERVER_HOST=$HOST_VALUE"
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
      echo "已写入 REGISTRATION_MODE=open：家人注册后即可使用；都注册完后把 ${ROOT}/.env 里的 REGISTRATION_MODE 改成 approval 并重启服务，之后新账户需管理员批准。"
    fi
  fi

  if [ "$NO_SYSTEM" = 1 ]; then
    echo "完成（--no-system）：已布置 ${ROOT}，未写 launchd。"
    if [ "$FRESH" = 1 ]; then print_addresses; fi
    return 0
  fi

  # 6. 属主与 LaunchDaemon。更新器要在安装目录里写 versions/ 与 update/，所以整个目录归服务用户。
  chown -R "$SVC_USER" "$ROOT"
  chmod 600 "$ROOT/.env"

  cat > "$PLIST" <<PLIST_EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>UserName</key><string>${SVC_USER}</string>
  <key>WorkingDirectory</key><string>${ROOT}</string>
  <key>ProgramArguments</key>
  <array><string>$ROOT/current/cloud_home</string></array>
  <key>RunAtLoad</key><true/>
  <!-- 在线更新靠「进程退出后总是被拉起」切换版本；KeepAlive=true 含退出码 0。 -->
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>2</integer>
  <key>StandardOutPath</key><string>$ROOT/logs/launchd.out.log</string>
  <key>StandardErrorPath</key><string>$ROOT/logs/launchd.err.log</string>
</dict>
</plist>
PLIST_EOF
  chown root:wheel "$PLIST"
  chmod 644 "$PLIST"

  launchctl bootout "system/$LABEL" >/dev/null 2>&1 || true
  launchctl bootstrap system "$PLIST"
  echo "完成：cloud_home 已安装并启动（launchctl print system/${LABEL}），配置在 $ROOT/.env。"
  echo "提示：若服务读不了外接硬盘（日志里出现 Operation not permitted），到 系统设置 → 隐私与安全性 → 完全磁盘访问权限，"
  echo "      添加 ${ROOT}/current/cloud_home，然后运行：sudo launchctl kickstart -k system/${LABEL}"
  if [ "$FRESH" = 1 ]; then print_addresses; fi
}

main "$@"
