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
# 环境变量（测试用，生产勿设）：
#   UPDATE_ROOT            安装根目录，默认 /opt/cloud_home（与程序的同名配置一致）
#   CLOUD_HOME_BASE_URL    代替 https://github.com/cia1099/cloud_home/releases（其下为 latest/download、download/<tag>）
#   CLOUD_HOME_API_URL     代替 GitHub 的 Release 列表接口（--channel beta 用）
#   CLOUD_HOME_PUBLIC_KEY  覆盖内置公钥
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
    echo "完成（--no-system）：已布置 ${ROOT}，未建用户、未写服务。"
    return 0
  fi

  # 7. 系统用户、属主、服务。更新器要在安装目录里写 versions/ 与 update/，所以整个目录归 cloudhome。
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
  echo "提示：服务以 $SVC_USER 运行，外接硬盘的挂载点须对该用户可写（如 exFAT 用 uid= 挂载选项）。"
}

main "$@"
