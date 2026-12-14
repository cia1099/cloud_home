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
#
# 交互向导（仅全新安装、且有终端时；读 /dev/tty 而不是 stdin，所以 curl ... | sudo bash 也能用；每项默认「否」）：
#   1. 设置管理员口令 ADMIN_PASSWORD（read -s 输入两遍，不回显、不进命令行参数、不打印；.env 保持 600）
#   2. 允许局域网访问：SERVER_HOST=0.0.0.0（默认只监听本机）
#   3. 设置外接硬盘：从装包用的同一个发布下载 setup-drive.sh 与 setup-drive.sh.minisig，用与清单相同的公钥
#      验签通过才运行（等价于 sudo bash setup-drive.sh，不带参数）。1、2 在服务启动前写进 .env；
#      3 在服务启动后运行（它会重启服务）。以后随时可单独运行 setup-drive.sh。
# .env 里已有的键会被替换，不会重复。
# 环境变量（测试用，生产勿设）：
#   UPDATE_ROOT            安装根目录，默认 /opt/cloud_home（与程序的同名配置一致）
#   CLOUD_HOME_BASE_URL    代替 https://github.com/cia1099/cloud_home/releases（其下为 latest/download、download/<tag>）
#   CLOUD_HOME_API_URL     代替 GitHub 的 Release 列表接口（--channel beta 用）
#   CLOUD_HOME_PUBLIC_KEY  覆盖内置公钥
#   INSTALL_TTY            代替 /dev/tty 作为交互输入（配合 --no-system 可在测试里触发向导）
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

  local NO_SYSTEM=0 NO_PROMPT=0 CHANNEL="" WANT_VERSION=""
  while [ $# -gt 0 ]; do
    case "$1" in
      --no-system) NO_SYSTEM=1 ;;
      --no-prompt) NO_PROMPT=1 ;;
      --channel)
        [ $# -ge 2 ] || { echo "--channel 需要参数（stable 或 beta）" >&2; exit 2; }
        CHANNEL="$2"; shift ;;
      --channel=*) CHANNEL="${1#--channel=}" ;;
      --version)
        [ $# -ge 2 ] || { echo "--version 需要参数（如 0.4.0 或 0.4.0-rc.1）" >&2; exit 2; }
        WANT_VERSION="$2"; shift ;;
      --version=*) WANT_VERSION="${1#--version=}" ;;
      *) echo "未知选项: $1（可用：--channel stable|beta、--version X.Y.Z[-rc.N]、--no-prompt、--no-system）" >&2; exit 2 ;;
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

  # ---- 交互向导的辅助函数（只在全新安装且有终端时用到；读 /dev/tty，不读 stdin）----
  local TTY_DEV="${INSTALL_TTY:-/dev/tty}" PROMPTS=0 FRESH=0 BASE_URL="" TAG
  # --no-system 是测试模式：只有显式给了 INSTALL_TTY 才询问，免得测试脚本在开发者的终端上弹提示。
  if [ "$NO_PROMPT" = 0 ] && { [ "$NO_SYSTEM" = 0 ] || [ -n "${INSTALL_TTY:-}" ]; } && { : < "$TTY_DEV"; } 2>/dev/null; then
    PROMPTS=1
    exec 3< "$TTY_DEV" # 只打开一次，之后都从 fd 3 读（测试里的答案文件才会逐行前进）
  fi
  ask_yes() { # ask_yes <问题>：默认否
    local a=""
    printf '%s [y/N] ' "$1" >&2
    IFS= read -r a <&3 || a=""
    case "$a" in y | Y | yes | YES) return 0 ;; *) return 1 ;; esac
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
          echo "# 局域网访问请改为 SERVER_HOST=0.0.0.0（默认只监听本机，建议放在反向代理之后）"
          echo "SERVER_HOST=127.0.0.1"
          echo "LOG_DIR=$ROOT/logs"
          echo "# 在线更新通道：stable 或 beta（beta 同时接收 -rc 预发布）；改后重启服务生效"
          echo "UPDATE_CHANNEL=$CHANNEL"
        } > "$ROOT/.env"
      )
    fi
    FRESH=1

    # 7. 交互向导（口令、局域网）：在服务启动前写进 .env。
    if [ "$PROMPTS" = 1 ]; then
      echo
      if ask_yes "现在设置管理员口令 ADMIN_PASSWORD（用于在线更新等运维操作）？"; then prompt_admin_password; fi
      if ask_yes "允许局域网内的其它设备访问（SERVER_HOST=0.0.0.0）？默认只监听本机"; then
        set_env_key SERVER_HOST 0.0.0.0 || die "写入 ${ROOT}/.env 失败"
        echo "已设置 SERVER_HOST=0.0.0.0。"
      fi
    fi
  fi

  if [ "$NO_SYSTEM" = 1 ]; then
    echo "完成（--no-system）：已布置 ${ROOT}，未建用户、未写服务。"
    if [ "$FRESH" = 1 ] && [ "$PROMPTS" = 1 ] && ask_yes "现在设置外接硬盘？"; then run_drive_setup; fi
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
}

main "$@"
