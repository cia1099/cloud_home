# Cloud Home — 在线更新（OTA）

设备自己检查 GitHub Release、验签下载、自检、切换版本并重启；新版本起不来则自动回滚二进制与数据库。

## 流程

```
git tag vX.Y.Z ─► GitHub Actions (.github/workflows/release.yml)
                  ├─ 构建 3 个目标：aarch64/x86_64 Linux(musl)、aarch64 macOS
                  ├─ 生成 manifest.json（每目标 url + sha256 + size；另带 `ffmpeg_pins`，即 packaging/ffmpeg-pins.json 的副本，随签名一起受保护，R-076d）
                  └─ 用 minisign 私钥签名 → manifest.json.minisig → 发布 Release

设备：update::checker（每 UPDATE_CHECK_INTERVAL_HOURS 小时）
  拉 manifest.json + .minisig → 用内置公钥验签（先验再解析）→ semver 比较
  → 发现新版本：写入状态 + SSE `update` 事件
  → manual：等人安装；auto：时间窗内且无在途传输时自动安装
安装：下载(流式 sha256) → 只解出 cloud_home 一个文件 → --self-test
     → VACUUM INTO 备份数据库 → 写 pending 状态 → 原子切换 previous/current 链接
     → 触发优雅关停 → systemd/launchd 拉起 current/cloud_home
启动守卫（迁移之前）：pending==本版本则 attempts+1；>3 次未提交 → 回滚
提交：服务稳定运行 2 分钟后清除 pending
```

运行时任何已批准成员可查看 / 检查 / 触发安装；改设置与强制安装要运维口令，见 `spec/backend.md`「在线更新端点」（`/update*`）。

## 安装目录

```
$UPDATE_ROOT (默认 /opt/cloud_home)
  versions/<ver>/cloud_home       只保留 current 与 previous 两个
  current  -> versions/<ver>      守护进程运行 current/cloud_home
  previous -> versions/<ver>
  update/state.json               pending / attempts / backup / last_failed / pending_record / last_installed
  update/settings.json            运行时覆盖 .env 的更新设置
  update/staging/                 下载中的安装包
```

**更新器仅在 `current` 是符号链接时启用**，所以开发机 `cargo run` 不会自更新。

首次安装由 `packaging/linux/install.sh`（systemd，`Restart=always`，用户 `cloudhome`）与
`packaging/macos/install.sh`（launchd LaunchDaemon，`KeepAlive`，以 `sudo` 的调用用户运行）完成：
先用脚本内嵌的公钥（须与 `update::PUBLIC_KEY` 一致，有单元测试守护）验 `manifest.json` 签名，再按清单里本机
目标的 sha256 校验 `cloud_home-<ver>-<target>.tar.gz`，只解出 `cloud_home`、跑 `--self-test`，然后布置上述目录并
生成 `.env`（随机 `JWT_SECRET`）。整个安装目录归服务用户所有，因为更新器要在其中写 `versions/` 与 `update/`。
脚本解析清单依赖 `scripts/make_manifest.py` 的 `json.dumps(indent=2)` 输出格式。已有 `current` 时脚本不覆盖。
一行命令安装：`curl -fsSL …/releases/latest/download/install.sh | sudo bash`（macOS 为 `install-macos.sh`，两个脚本由
release 工作流作为资产附在每个 Release 上；`latest/download` 不含预发布，稳定版发布前用下面的选项）。脚本体全部在 `main`
函数里、最后一行才调用，下载被截断时什么都不执行；脚本不读 stdin。选项写在 `bash -s --` 之后：
- `--channel stable|beta`（默认 stable）：beta 取 GitHub Release 列表（`api.github.com/repos/<repo>/releases`，不依赖 jq）里的
  第一个 tag（与更新器的选法一致，含 `-rc`）。选择写入 `.env` 的 `UPDATE_CHANNEL`。
- `--version X.Y.Z[-rc.N]`：装 `releases/download/vX.Y.Z[-rc.N]` 的那一个发布；清单（已验签）里的版本必须与之相符。与 `--channel` 互斥；
  带预发布后缀时 `UPDATE_CHANNEL` 写 `beta`，否则 `stable`。
- 验签始终强制，任何选项都不能跳过。
测试用钩子：`--no-system`、`UPDATE_ROOT`、`CLOUD_HOME_BASE_URL`（代替 `https://github.com/<repo>/releases`）、
`CLOUD_HOME_API_URL`（代替 Release 列表接口）、`CLOUD_HOME_PUBLIC_KEY`、`INSTALL_TTY`（代替 `/dev/tty`，让测试驱动向导），生产勿设。
`scripts/e2e_install.sh` 覆盖这些路径。

Linux 脚本在全新安装且有终端时（读 `/dev/tty`，管道安装也行；`--no-prompt` 可关）还会询问：管理员口令（`ADMIN_PASSWORD`）、
局域网访问（`SERVER_HOST=0.0.0.0`，默认「是」）、外接硬盘设置。

局域网访问（R-118）：只写进**这次新建的** `.env`，已有的 `.env` 不动。新建时默认开放（`SERVER_HOST=0.0.0.0`）：有终端就问
（默认是），没有终端或 `--no-prompt` 时直接开放并说明；`--local-only`（两个脚本都有）保持 `127.0.0.1`，不问、不装 avahi。
开放时 Linux 脚本在有 `apt-get` 的系统（Debian/Ubuntu）上若没有 `avahi-daemon` 就装并 `systemctl enable --now`（有终端先问，
默认是；没有终端先说明再装；没有 `apt-get` 只打印安装方法）；macOS 原生解析 `.local`，不用装。结束时两个脚本都打印
`http://<主机名>.local:<端口>`（macOS 的主机名取 `scutil --get LocalHostName`）与备用的 `http://<第一个私网 IPv4>:<端口>`，
端口读 `.env` 的 `SERVER_PORT`（默认 8080）；监听本机时只打印 `http://127.0.0.1:<端口>`。这是明文 HTTP，只在家庭网络里用；
从外面访问走反向代理 + HTTPS，管理操作只能在家里做（见 `spec/backend.md` 的 `AdminGuard`）。测试钩子 `INSTALL_AVAHI=1`
让 `--no-system` 也运行 avahi 步骤（用 PATH 上的 `apt-get` / `systemctl` 桩），`scripts/e2e_install.sh` 覆盖。

发布资产还有 `setup-drive.sh` 与 `setup-drive.sh.minisig`（release 工作流用签清单的同一把密钥签名）：Linux 外接硬盘向导
（`packaging/linux/setup-drive.sh`，写 `/etc/fstab` 一行与 `cloud_home.service.d/drive.conf` 的 `RequiresMountsFor`，
让 `cloudhome` 用户可读写）。`install.sh` 的向导会下载它并**验签通过才运行**；也可单独
`curl -fsSL <release>/setup-drive.sh | sudo bash -s -- --drive /dev/sdb2`。它不属于 OTA 更新内容，更新器不碰它。
测试：`scripts/e2e_drive_setup.sh`（桩）与 `scripts/e2e_install.sh`。
setup-drive.sh 新建挂载点目录时，把路径记进 `cloud_home.service.d/created-mount-points`（一行一个），卸载据此判断哪些空目录可删。

卸载：两个安装脚本都支持 `--uninstall`（管道：`curl -fsSL <脚本地址> | sudo bash -s -- --uninstall`），可重复运行。
Linux：停用并删除服务与 drop-in 目录 → `.env` 另存为 `/root/cloud_home.env.bak-<时间>`（600，只打印路径）→ 备份 `/etc/fstab`
（`/etc/fstab.cloud_home.bak.<时间>`），只删行尾 `# cloud_home` 的行，`findmnt --verify` 不通过就还原 → 卸载该挂载点；挂载点目录仅当
`created-mount-points` 里有它且为空才删 → 删 `/opt/cloud_home` → 删用户与组 `cloudhome` → daemon-reload。macOS：bootout 并删 plist →
`.env` 另存到服务用户主目录的 `cloud_home.env.bak-<时间>` → 删 `/opt/cloud_home`（没有 fstab、没有专用用户）。
默认不碰外接硬盘上的 `cloud_home_data`，只打印位置；`--purge-data` 才删，且须在终端输入硬盘卷标（macOS：卷名）或 `DELETE`，
没有终端就拒绝，什么都不删。绝不格式化硬盘。测试钩子：`FSTAB_FILE`、`SYSTEMD_DIR`、`UNINSTALL_BACKUP_DIR`、`INSTALL_TTY`、
macOS 另有 `LAUNCHD_DIR`、`VOLUMES_DIR`；`--no-system` 下不调用 systemctl/umount/userdel/launchctl。
数据库备份在数据盘 `backups/`（保留最近 2 份）。

## 配置（.env）

| 变量 | 默认 | 说明 |
|------|------|------|
| `UPDATE_MODE` | `manual` | `manual` 仅提示；`auto` 在时间窗内空闲时自动安装 |
| `UPDATE_WINDOW` | `03:00-05:00` | 自动安装时间窗（本地时间，可跨午夜） |
| `UPDATE_CHANNEL` | `stable` | `beta` 同时接收 `-rc` 预发布 |
| `UPDATE_CHECK_INTERVAL_HOURS` | `6` | 检查间隔（1..=720 小时，另加 0~10% 抖动） |
| `UPDATE_ROOT` | `/opt/cloud_home` | 安装根目录 |
| `UPDATE_BASE_URL` | 空 | 仅测试：用本地镜像代替 GitHub，生产勿设 |

## 安全

- 设备只信任**编进二进制的 minisign 公钥**（`update::PUBLIC_KEY`）。GitHub 账号或 CI 被攻破
  但私钥未泄露，则无法给设备推恶意版本。
- 先验签再解析清单；安装包还要匹配清单里的 sha256 与大小；解包只取一个固定路径的文件，
  不做通用解压（无路径穿越面）。
- 只升级、不降级：清单版本 `<=` 当前版本一律忽略（防回放旧版本）。
- 回滚过的版本记入 `last_failed`，检查器不再重复安装它（防「装→崩→回滚」死循环）。
- **更换签名密钥**：必须先发一个同时信任新旧两把公钥的过渡版本，否则已部署设备再也收不到更新。

## 界面（UI）随二进制更新

产品是一体机：`ui/` 的构建产物编译进 `cloud_home` 二进制（需求 R-026），与 API 同源提供。安装包里只有这一个
二进制，所以**更新二进制就是同时更新后端与 UI**——没有独立的 UI 制品，也就不会出现版本错位，回滚时两者一起回退。

- 发布构建必须先构建 `ui/`，且 UI 内置的版本号等于 `CARGO_PKG_VERSION`，否则编译失败（不可能发出过期或缺失的 UI）。
- `--self-test`（更新器在切换前对新二进制运行）同时校验内嵌 UI：`index.html`、其引用的 `/assets/*` 齐全，`version.json` 版本等于二进制版本；任一不满足即非零退出，更新器拒绝安装。实现见 `src/ui.rs`，路由与缓存规则见 `spec/backend.md`「Web UI 的提供」。
- 已打开的浏览器标签页持有旧 UI：更新重启后，页面通过 `/health` 的版本号发现变化并提示/自动重新加载（R-027），
  上传/下载进行中绝不强制刷新。
- 端到端脚本（R-031）要证明：更新后 `GET /` 返回的是新 UI，回滚后是旧 UI。

## 发布规则

1. **迁移只增不改不删**（加表/加列）。数据库备份是安全网，不是计划。例外：需求明确要求删掉的列/表用一个新迁移删除
   （`..029` 删 `shares.can_download`，R-123）；这种版本提交前回滚只能靠还原更新前的备份（启动守卫做的就是这个），
   备份丢失时旧版本无法在新库上启动。
2. 先打 `vX.Y.Z-rc.N` 标签，用 `UPDATE_CHANNEL=beta` 的自己的设备验证，再打正式标签。
3. 标签必须与 `Cargo.toml` 的 `version` 一致，否则工作流失败。
4. 签名私钥存在 GitHub Secret `MINISIGN_SECRET_KEY`（无口令密钥）并离线备份一份。

## 已知限制

- 回滚会还原更新前的数据库备份：新版本在被提交之前（2 分钟内）写入的数据会丢失。
  这只发生在新版本反复崩溃、无法稳定运行的情形。
- 需要守护进程在进程退出（含退出码 0）后总是重启：systemd `Restart=always` / launchd `KeepAlive`。
- 仅 Unix（符号链接切换）。
