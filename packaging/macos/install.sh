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
#   --no-system             只布置目录与文件，不写 launchd（测试用，可非 root）
# 环境变量（测试用，生产勿设）：UPDATE_ROOT、CLOUD_HOME_BASE_URL、CLOUD_HOME_API_URL、CLOUD_HOME_PUBLIC_KEY（含义同 Linux 版）
set -euo pipefail

main() {
  # 必须与 src/update/mod.rs 的 PUBLIC_KEY 一致（有单元测试守护）。
  PUBLIC_KEY="${CLOUD_HOME_PUBLIC_KEY:-RWR4IcEpkUB52UT0pqy7cHKuT1IKMRljRctf8rcOYT332Z29K23oGbp3}"
  RELEASES_URL="${CLOUD_HOME_BASE_URL:-https://github.com/cia1099/cloud_home/releases}"
  API_URL="${CLOUD_HOME_API_URL:-https://api.github.com/repos/cia1099/cloud_home/releases?per_page=10}"
  ROOT="${UPDATE_ROOT:-/opt/cloud_home}"
  LABEL="com.cloudhome.server"
  PLIST="/Library/LaunchDaemons/$LABEL.plist"
  TARGET=aarch64-apple-darwin
  VERSION_RE='^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.]+)?$'

  die() { echo "错误: $*" >&2; exit 1; }
  need() { command -v "$1" >/dev/null 2>&1 || die "缺少命令 $1（$2）"; }

  local NO_SYSTEM=0 CHANNEL="" WANT_VERSION=""
  while [ $# -gt 0 ]; do
    case "$1" in
      --no-system) NO_SYSTEM=1 ;;
      --channel)
        [ $# -ge 2 ] || { echo "--channel 需要参数（stable 或 beta）" >&2; exit 2; }
        CHANNEL="$2"; shift ;;
      --channel=*) CHANNEL="${1#--channel=}" ;;
      --version)
        [ $# -ge 2 ] || { echo "--version 需要参数（如 0.4.0 或 0.4.0-rc.1）" >&2; exit 2; }
        WANT_VERSION="$2"; shift ;;
      --version=*) WANT_VERSION="${1#--version=}" ;;
      *) echo "未知选项: $1（可用：--channel stable|beta、--version X.Y.Z[-rc.N]、--no-system）" >&2; exit 2 ;;
    esac
    shift
  done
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

    # 5. 首次生成 .env（JWT_SECRET 随机，绝不打印）；已有则保留。
    if [ ! -e "$ROOT/.env" ]; then
      (
        umask 077
        {
          echo "# 由 install.sh 生成；完整配置项见仓库 .env.example"
          echo "JWT_SECRET=$(head -c 48 /dev/urandom | base64 | tr -d '\n')"
          echo "# 局域网访问请改为 SERVER_HOST=0.0.0.0（默认只监听本机，建议放在反向代理之后）"
          echo "SERVER_HOST=127.0.0.1"
          echo "LOG_DIR=$ROOT/logs"
          echo "# 在线更新通道：stable 或 beta（beta 同时接收 -rc 预发布）；改后重启服务生效"
          echo "UPDATE_CHANNEL=$CHANNEL"
        } > "$ROOT/.env"
      )
    fi
  fi

  if [ "$NO_SYSTEM" = 1 ]; then
    echo "完成（--no-system）：已布置 ${ROOT}，未写 launchd。"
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
  echo "完成：cloud_home 已安装并启动（launchctl print system/$LABEL），配置在 $ROOT/.env。"
  echo "提示：若服务读不了外接硬盘（日志里出现 Operation not permitted），到 系统设置 → 隐私与安全性 → 完全磁盘访问权限，"
  echo "      添加 ${ROOT}/current/cloud_home，然后运行：sudo launchctl kickstart -k system/${LABEL}"
}

main "$@"
