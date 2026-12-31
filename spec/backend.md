# Cloud Home — 后端实现规范

## Context

这是一个替代 Google Drive 的家庭云端存储服务，后端完全用 Rust 实现。目标：通过 RESTful API 管理外接硬盘上的文件，支持多账户隔离、回收站保留 7 天、分享链接访问。

**关键决策：**
- SQLite 数据库文件存放在外接硬盘上（随盘携带，易于迁移）
- 账户注册经 API 进行，能否直接登录取决于注册模式（见「账户审批」）
- JWT 存放在 HttpOnly Cookie 中（浏览器自动携带，重开页面保持登录，防 XSS）；同时支持 `Authorization: Bearer` header 供 API 客户端使用

---

## 技术栈（Cargo.toml 依赖）

```toml
[dependencies]
# Web 框架
axum = { version = "0.8", features = ["multipart"] }
tower = { version = "0.5", features = ["util"] }
tower-http = { version = "0.7", features = ["cors", "trace", "limit", "request-id", "catch-panic", "map-response-body"] }

# 异步运行时
tokio = { version = "1", features = ["full"] }
tokio-util = { version = "0.7", features = ["io", "io-util", "compat"] }

# 序列化
serde = { version = "1", features = ["derive"] }
serde_json = "1"

# 数据库
sqlx = { version = "0.9", features = ["sqlite", "runtime-tokio", "migrate"] }

# 认证
jsonwebtoken = { version = "10", default-features = false, features = ["rust_crypto"] }
argon2 = "0.5"

# UUID / 时间 / 随机数
uuid = { version = "1", features = ["v4"] }
chrono = "0.4"
rand = "0.10"
base64 = "0.22"

# 错误处理
thiserror = "2"
anyhow = "1"

# 环境变量
dotenvy = "0.15"

# 文件系统监控（跨平台：macOS FSEvents / Linux inotify，notify 自动选择后端）
notify = "8"
libc = "0.2"

# MIME 类型检测
mime_guess = "2"

# 日志
tracing = "0.1"
tracing-subscriber = { version = "0.3", features = ["env-filter", "json"] }
tracing-appender = "0.2"
# 按大小滚动日志文件（tracing-appender 内建滚动仅支持按时间）
file-rotate = "0.8"

# OpenAPI 文档 + Scalar 交互式 UI
utoipa = { version = "5.5.0", features = ["axum_extras"] }
utoipa-axum = "0.2.0"
utoipa-scalar = { version = "0.3.0", features = ["axum"] }

# 图片缩略图（image/预览）
image = { version = "0.25.10", default-features = false, features = ["jpeg", "png", "gif", "webp"] }

# 照片 EXIF 拍摄时间读取（只在上传 / 回填时读一次）
kamadak-exif = "0.6.2"

# 批量下载打包（流式 ZIP / tar.gz）
async_zip = { version = "0.0.19", features = ["tokio", "deflate"] }
futures-lite = "2.6.1"
tar = { version = "0.4.46", default-features = false }
flate2 = "1.1.10"
# 解 ffmpeg 静态构建的 .tar.xz（只在所有者点「安装 ffmpeg」时用；C 源码随 crate 编译，无系统依赖）
liblzma = "0.4"

# 实时事件推送（SSE）
async-stream = "0.3"
reqwest = { version = "0.13", default-features = false, features = ["rustls-no-provider", "stream"] }
# TLS 加密后端用 ring：交叉编译 musl 目标时比 aws-lc 省心（只需 C 编译器）
rustls = { version = "0.23", default-features = false, features = ["ring", "std", "tls12"] }
minisign-verify = "0.3"
semver = "1"
sha2 = "0.11"
hex = "0.4"
zune-heic = "0.5.1"
avif-rust = "0.3.0"
lofty = "0.25.5"
```

---

## 项目目录结构

```
cloud_home/
├── Cargo.toml
├── .env                              # 本地环境变量（git ignore）
├── .env.example                      # 模板（纳入 git）
├── migrations/
│   ├── 20240101000001_create_users.sql   # users + user_identities + otp_codes
│   ├── 20240101000002_create_drives.sql
│   ├── 20240101000003_create_files.sql
│   ├── 20240101000004_create_trash.sql
│   ├── 20240101000005_create_shares.sql
│   ├── …                                 # 0006–0008（索引、媒体 MIME、账户审批）
│   ├── 20240101000009_add_admin_chat.sql # 管理员聊天：身份 / 配对码 / 按钮令牌 / 发送队列
│   └── 20240101000010_add_share_recipients.sql # 站内定向分享的收件人
└── src/
    ├── main.rs           # 入口：组装 AppState、启动服务和 trash_cleaner 任务
    ├── config.rs         # 从 .env 加载的配置结构体
    ├── maps.rs           # MAPS_* 地图服务商配置（读进程环境 / .env，R-099、R-115，可选）
    ├── error.rs          # AppError 枚举，实现 IntoResponse
    ├── logging.rs        # 日志初始化（双路输出）、audit! 宏、git 风格改名记法
    ├── state.rs          # AppState { db, config, drive_manager }
    ├── ui.rs             # 内嵌 Web UI：静态文件 + SPA 回退、缓存头、noindex、--self-test 的 UI 校验
    ├── db/
    │   └── mod.rs        # SqlitePool 初始化，运行 sqlx migrate
    ├── models/
    │   ├── user.rs       # User, UserIdentity, 各类 DTO 与 UserResponse
    │   ├── file.rs       # FileEntry, FileType enum
    │   ├── share.rs      # ShareLink
    │   └── trash.rs      # TrashEntry
    ├── auth/
    │   ├── jwt.rs        # JWT 签发与验证，Claims 结构体
    │   ├── password.rs   # Argon2id 哈希与验证
    │   └── extractor.rs  # axum AuthUser extractor（Cookie 优先，fallback Bearer header）
    ├── drive/
    │   ├── detector.rs   # 跨平台硬盘扫描（#[cfg(target_os)] macOS + Linux）
    │   ├── manager.rs    # DriveManager：Arc<RwLock<Option<PathBuf>>>
    │   └── path_resolver.rs  # 逻辑 file_id → 硬盘物理路径
    ├── handlers/
    │   ├── mod.rs        # Router 组装，中间件注册
    │   ├── auth.rs       # /auth/*
    │   ├── me.rs         # /me/*（显示名、密码、标识增改删与验证）
    │   ├── admin.rs      # /admin/users*（共享口令 + 内网限制，AdminGuard 提取器）
│   ├── update.rs     # /update*（成员会话；改设置与 force 要 AdminGuard）
    │   ├── admin_chat.rs # /admin/chat*（配对码、状态、取消配对）
    │   ├── me_chat.rs    # /me/chat*（成员聊天绑定：签发码、状态、解除）
    │   ├── sessions.rs   # /me/sessions*、PUT /me/settings、/auth/approval/*（设备、会话、新设备审批与数字码，R-094 / R-103）
│   ├── methods.rs    # DELETE /me/identities/{provider}、unlink-requests、/me/reauth（登录方式解除，R-103）
    │   ├── files.rs      # /files/*
    │   ├── folders.rs    # /folders、/folders/:id/color
    │   ├── search.rs     # /search
    │   ├── photos.rs     # /photos（照片流、时间线、探索、重复、最大）
    │   ├── maps.rs       # /maps/config、/maps/amap/service/*（地图配置与高德安全代理，R-099）
    │   ├── albums.rs     # /photos/albums*、/photos/favorites、/photos/hidden、/folders/:id/hide-from-photos
    │   ├── subtitles.rs  # /files/:id/subtitles*（字幕；收件人与公开分享的同名端点复用其响应函数）
    │   ├── media.rs      # /media/capabilities、/files/:id/media、/files/:id/poster（封面、标签、能力报告）、/files/:id/transcode*、/admin/media/ffmpeg/install
    │   ├── trash.rs      # /trash/*
    │   ├── shares.rs     # /shares/*
    │   ├── public.rs     # /public/shares/:token（无 auth）
    │   ├── system.rs     # /system/address（本机在家庭网络里的地址，成员可见，R-118）
    │   └── drives.rs     # /drives
    ├── chat/             # 管理员聊天集成：provider(trait+Fake)、telegram、line、pairing、member_link、devices、methods、reset、outbox、dispatch、admin_ops、text
    ├── services/
    │   ├── file_service.rs   # 文件业务逻辑（上传/下载/移动）
    │   ├── upload_service.rs # 上传中的物理文件与标记；启动时清掉传到一半的文件
    │   ├── user_service.rs   # 用户与身份（凭证/标识）、账户软删除与还原
    │   ├── otp_service.rs    # 验证码签发/投递/校验（投递目前为日志占位）
    │   ├── ffmpeg_service.rs # 侦测与探测外部 ffmpeg（system / downloaded 两份，子进程，不链接）、按文件挑选、能力报告
    │   ├── ffmpeg_install.rs # 所有者触发的 ffmpeg 安装：固定构建下载、sha256 校验、解包、自检
    │   ├── transcode_service.rs # 按需转码为 H.264/AAC 分段 MP4：任务表、并发上限、缓存
    │   ├── media_service.rs  # 视频封面与时长（ffmpeg）、音频标签与封面（lofty），惰性生成并缓存
    │   ├── trash_service.rs  # 软删除、恢复、清理
    │   └── share_service.rs  # token 生成与验证
    └── tasks/
        └── trash_cleaner.rs  # tokio::spawn 定时任务，每小时清理过期文件
```

### Web UI 的提供（R-026）

`ui/dist`（Vite 构建产物）在发布构建时由 `build.rs` 生成 `include_bytes!` 表编进二进制；调试构建（`debug_assertions`）
运行时直接读磁盘上的 `ui/dist`，`cargo build` 不要求它存在。取字节之外的逻辑（`src/ui.rs`）两种构建完全共用。

- 路由：`/api/v1/*`、`/docs`、`/openapi.json` 先匹配；其余请求进入 router 的 fallback。
  `/api` 与 `/api/*` 未匹配时返回 JSON 404（`{"error":{"code":"NOT_FOUND",...}}`），绝不回退为 `index.html`。
- 文件命中则返回；未命中且路径在 `/assets/` 下或末段带扩展名（如 `/favicon.ico`）→ 404（缺失资源不会被 `index.html` 掩盖）；
  其余（前端路由如 `/files/photos`）→ `index.html`。仅 GET/HEAD，其他方法 405；含 `..` 的路径 404。
- 缓存：`assets/*`（文件名带内容哈希）`public, max-age=31536000, immutable`；`index.html` 与其他根文件 `no-cache`。
- 所有响应（含 API、文档）带 `X-Robots-Tag: noindex, nofollow`。
- 发布构建守卫：`ui/dist/index.html` 缺失，或 `ui/dist/version.json`（UI 构建时写入 `Cargo.toml` 版本）与 `CARGO_PKG_VERSION`
  不一致，则 `cargo build --release` 失败。
- `cloud_home --self-test` 额外校验 UI：`index.html` 存在、其引用的 `/assets/*` 都存在、`version.json` 版本等于二进制版本；
  任一不满足则非零退出，更新器据此拒绝安装（见 `spec/update.md`）。
- 发布流水线先构建 UI（`bun install --frozen-lockfile && bun run build`）再构建 Rust 二进制。

---

## 数据库 Schema

### migrations/20240101000001_create_users.sql

账户基础三张表。`users` 只存个人资料，凭证与标识都在 `user_identities`：

```sql
CREATE TABLE users (
    id         TEXT PRIMARY KEY,
    username   TEXT NOT NULL,           -- 显示名：可变、不唯一
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    is_active  INTEGER NOT NULL DEFAULT 1,
    deleted_at TEXT                     -- 账户被运维删除的时刻，同时是回收站批次标记
);
CREATE INDEX idx_users_username ON users(username);

CREATE TABLE user_identities (
    id          TEXT PRIMARY KEY,
    user_id     TEXT NOT NULL,
    provider    TEXT NOT NULL,          -- 'password' | 'email' | 'phone' | 'google' | 'apple'
    identifier  TEXT NOT NULL,          -- email | E.164 手机号 | 第三方 subject
    secret      TEXT,                   -- 仅 'password' 存 argon2 哈希
    verified_at TEXT,                   -- 经 OTP 或第三方确认后写入
    managed_by  TEXT,                   -- NULL = 用户自有可编辑；'google'|'apple' = 第三方托管只读
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL,
    UNIQUE (provider, identifier),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE otp_codes (
    id          TEXT PRIMARY KEY,
    user_id     TEXT,                   -- 可空：为将来手机注册 / 登录预留
    purpose     TEXT NOT NULL,          -- 'identifier_old' | 'identifier_verify'
    destination TEXT NOT NULL,
    code_hash   TEXT NOT NULL,          -- argon2 哈希，绝不明文存储
    attempts    INTEGER NOT NULL DEFAULT 0,
    expires_at  TEXT NOT NULL,
    consumed_at TEXT,
    created_at  TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
```

几个必须记住的取舍：

- **`username` 刻意没有 `UNIQUE`**：它只是显示名，随时可改。顺带一提，
  SQLite 的列级 `UNIQUE` 由隐式索引支撑、无法单独 DROP——一旦加上，日后想去掉
  就只能整表重建。这里从一开始就不加。
- **`password` 与 `email` 是两行**：密码属于账户，邮箱是可更换的标识。拆开之后
  换邮箱不会碰到密码哈希。`password` 行的 `identifier` 只作留痕，查找一律走
  `email` / `phone` 行。
- **`managed_by` 按「每条标识」记录归属，而非按账户**。同一账户可两者兼有：
  先用邮箱注册、之后绑定 Google 的用户，其邮箱仍归自己编辑。若按账户判定
  「有 google 标识就全部只读」，会把用户自己建的标识错误冻结。
- **`users.deleted_at` 是回收站批次标记**：运维删除账户时，该时刻同时写入
  `users.deleted_at` 与本次产生的每一条 `trash.deleted_at`。还原时据此只还原
  「随删除一起进来的」项目，用户先前自己删掉的东西保持在回收站里。

### migrations/20240101000002_create_drives.sql
```sql
CREATE TABLE drives (
    id           TEXT PRIMARY KEY,
    mount_path   TEXT NOT NULL UNIQUE,
    label        TEXT,
    is_active    INTEGER NOT NULL DEFAULT 1,
    detected_at  TEXT NOT NULL,
    last_seen_at TEXT NOT NULL
);
```

### migrations/20240101000003_create_files.sql
```sql
CREATE TABLE files (
    id              TEXT PRIMARY KEY,
    owner_id        TEXT NOT NULL,
    parent_id       TEXT,
    drive_id        TEXT NOT NULL,
    name            TEXT NOT NULL,
    file_type       TEXT NOT NULL,       -- 'file' | 'folder'
    size_bytes      INTEGER NOT NULL DEFAULT 0,
    mime_type       TEXT,
    physical_path   TEXT,                -- 仅 file 有值；资料夹为 NULL
    created_at      TEXT NOT NULL,
    updated_at      TEXT NOT NULL,
    is_deleted      INTEGER NOT NULL DEFAULT 0,

    FOREIGN KEY (owner_id)  REFERENCES users(id)  ON DELETE CASCADE,
    FOREIGN KEY (parent_id) REFERENCES files(id)  ON DELETE SET NULL,
    FOREIGN KEY (drive_id)  REFERENCES drives(id)
);
CREATE UNIQUE INDEX idx_files_unique_name
    ON files(owner_id, parent_id, name) WHERE is_deleted = 0;
CREATE INDEX idx_files_owner   ON files(owner_id);
CREATE INDEX idx_files_parent  ON files(parent_id);
CREATE INDEX idx_files_deleted ON files(is_deleted);
```

### migrations/20240101000004_create_trash.sql
```sql
CREATE TABLE trash (
    id                 TEXT PRIMARY KEY,
    file_id            TEXT NOT NULL UNIQUE,
    owner_id           TEXT NOT NULL,
    original_parent_id TEXT,
    original_name      TEXT NOT NULL,
    deleted_at         TEXT NOT NULL,
    expires_at         TEXT NOT NULL,    -- deleted_at + 7 天

    FOREIGN KEY (file_id)  REFERENCES files(id) ON DELETE CASCADE,
    FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX idx_trash_owner      ON trash(owner_id);
CREATE INDEX idx_trash_expires_at ON trash(expires_at);
```

### migrations/20240101000005_create_shares.sql
```sql
CREATE TABLE shares (
    id           TEXT PRIMARY KEY,
    file_id      TEXT NOT NULL,
    owner_id     TEXT NOT NULL,
    token        TEXT NOT NULL UNIQUE,
    expires_at   TEXT,
    access_count INTEGER NOT NULL DEFAULT 0,
    created_at   TEXT NOT NULL,
    is_active    INTEGER NOT NULL DEFAULT 1,

    FOREIGN KEY (file_id)  REFERENCES files(id) ON DELETE CASCADE,
    FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX idx_shares_token ON shares(token);
CREATE INDEX idx_shares_owner ON shares(owner_id);
```

迁移 `..029`（R-123）先把原先「禁止下载」的分享停止（`is_active = 0`），
再删掉那一列：有效的分享一律可下载，结束访问的办法是撤销分享。上面的建表语句已按删列后的样子写。

---

## API 接口（完整列表）

Base URL: `http://localhost:8080/api/v1`

**认证方式（双模式，服务端同时支持）：**
- **Cookie 模式（前端用）**：登录后服务端 `Set-Cookie: auth_token=<jwt>; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800`（**这次请求本身是 HTTPS 时才加 `; Secure`**：见下），浏览器自动携带，重开页面保持登录状态。另有长期 Cookie `device_token`（随机值，HttpOnly，约 400 天，用来认设备，见下「设备与会话」）
- JWT 的 Claims 是 `{sub, sid, exp}`：`sid` 指向服务端会话，每个请求都要查会话仍有效（见下「设备与会话」）
- **Bearer 模式（API 客户端用）**：`Authorization: Bearer <jwt_token>`

`auth/extractor.rs` 读取优先级：先找 Cookie `auth_token`，找不到再找 `Authorization` header。

**账户核对头（可选）`X-Account-Id: <用户 id>`（B-018）：** 同一浏览器的标签页共用 Cookie，别的标签页换了账户后，旧页面的请求会落到新账户上。需认证的请求可带此头声明「我以为自己是谁」：与认证出的用户 id 不完全一致（读不懂的值、同名头里任何一个不对都算）→ `409 ACCOUNT_CHANGED`，什么都不做（登出也不执行）。不带则行为不变（`<img>` / `<video>` / EventSource 带不了，API 客户端不必带）。核对在 `AuthUser` 提取器里，覆盖全部需认证端点，早于读取上传请求体与任何写入；未认证仍是 `401`，`/public/*` 与只凭运维口令的 `/admin/*` 不看此头。`POST /files/upload` 与 `PUT /files/:id/content`（提取器 `AuthBody`）在答复前把请求体读完（丢弃），否则连接被断、客户端读不到 409。审计事件 `auth.account_mismatch`（只记认证出的 `user_id`，不记头里的值）。CORS 允许该请求头。

错误格式: `{ "error": { "code": "ERROR_CODE", "message": "..." } }`

请求体 JSON 解析失败同样返回该信封（由 `error.rs` 的 `ApiJson` 提取器统一处理）：语法错误 `400 INVALID_JSON`，字段缺失/类型错误 `422 INVALID_BODY`，缺少或错误的 Content-Type `415 UNSUPPORTED_MEDIA_TYPE`，请求体过大 `413 PAYLOAD_TOO_LARGE`。

### 认证

| 方法 | 路径 | 认证 | 说明 |
|------|------|------|------|
| POST | /auth/register | 无 | 注册账户（`email` 与 `phone` 至少给一个）。结果取决于存在数据库里的注册模式，见下方「账户审批」 |
| POST | /auth/login    | 无 | 登录，`identifier` 可为邮箱或手机号，设置 `auth_token` 与 `device_token` Cookie，同时返回 token + expires_at；密码正确但账户未获批准 → `403 ACCOUNT_PENDING` / `ACCOUNT_REJECTED`。新设备且账户开了「新设备需批准」→ `202 {status:"pending_approval", request_id, expires_at, chat_name, device_label, ip}`（无令牌、无 `auth_token`），之后走 `/auth/approval/*`；`409 CHAT_UNAVAILABLE`（批准请求发不出去）、`429 RATE_LIMITED`（该账户新设备请求过于频繁） |
| GET  | /auth/approval/{request_id} | 无（凭 `request_id`） | 轮询新设备批准：`{status: pending/code_required/declined/expired/cancelled, expires_at, attempts_left}`；`code_required` = 已在聊天里批准、等数字码（`attempts_left` 还能试几次）；**这里从不给令牌**；未知凭证 `404` |
| POST | /auth/approval/{request_id}/code | 无（凭 `request_id`） | body `{code}`（聊天里显示的 4 位数字码）：对 → `200 {token, expires_at, user}` 并设置 `auth_token` Cookie（只能领一次，凭证随即作废，再用 `404`）；错 → `400 APPROVAL_CODE_WRONG`（消息写剩余次数），第 3 次错 → `409 APPROVAL_CODE_LOCKED` 且请求作废；`409 APPROVAL_NOT_APPROVED`（还没在聊天里批准）、`409 APPROVAL_NOT_PENDING`（已结束 / 过期） |
| POST | /auth/approval/{request_id}/resend | 无（凭 `request_id`） | 重发批准请求：距上一条 ≥ 30 秒、最多 3 次，否则 `429 RATE_LIMITED`；请求已结束或已批准（等数字码）`409 APPROVAL_NOT_PENDING`；`409 CHAT_UNAVAILABLE` |
| POST | /auth/approval/{request_id}/cancel | 无（凭 `request_id`） | 登录方放弃等待；聊天里的请求随之失效；已结束也返回 200 |
| POST | /auth/forgot   | 无 | 找回密码（R-092）：body `{identifier}`（邮箱或手机号）。**回答固定** `200 {"data":{"ok":true}}`，账户不存在 / 待批准 / 已拒绝 / 没绑定聊天 / 被账户限流都一样，且查库与发送在后台任务里，响应时间一致；账户已启用且绑定了聊天时，机器人向该私聊发 15 分钟、单次有效的链接。唯一会改变回答的是按来源 IP 的限流：15 分钟 10 次，超过 → `429 RATE_LIMITED`。账户限流（15 分钟 3 次）静默 |
| GET  | /auth/reset/{token}/check | 无 | 检查重置令牌但不消费：`200 {"data":{"valid":true,"expires_at"}}`；过期 / 已用 / 不存在（含账户已被停用）同一回答 `409 RESET_LINK_INVALID` |
| POST | /auth/reset    | 无 | body `{token, new_password}`；密码规则同注册（至少 8 个字符，否则 `400`）；成功 `200 {"data":{"ok":true}}`，令牌作废，该账户此前签发的所有 JWT 失效，聊天收到确认；**不自动登录**（响应不带令牌、不设任何 Cookie、不新建会话、不把任何设备记为已知，所以重置后的首次登录一定按新设备处理：提醒或等待批准）；令牌无效 `409 RESET_LINK_INVALID`。聊天里的重置链接消息会提示用手机自带的浏览器（Safari / Chrome）打开，而不是聊天软件内置浏览器 |
| POST | /auth/logout   | JWT | 结束当前服务端会话（令牌立即作废、该会话的 SSE 流断开）并清除 auth_token Cookie（`Set-Cookie: auth_token=; Max-Age=0`） |
| GET  | /auth/me       | JWT | 获取当前用户信息（含各标识的 verified / managed_by、has_password 与 `approve_new_devices`） |
| GET  | /auth/providers | 无 | 第三方登录能力：`{"data":{"status":"off"\|"available"\|"unavailable","providers":["google"]}}`；`off` = 未配置 Firebase（隐藏按钮），`available` = 可登录，`unavailable` = 已配置但 Google 签名公钥暂时取不到（按钮显示「暂时不可用」或隐藏）；`providers` 仅 `available` 时非空 |
| GET  | /auth/firebase/config | 无 | Firebase Web SDK 的公开配置 `{project_id, api_key, auth_domain, app_id}`；未配置 → 404 |
| POST | /auth/firebase/login | 无 | body `{id_token}`（Web SDK 的 `user.getIdToken()`）；200，响应同 `/auth/login`（token + Cookie + user，新设备同样提醒 / 审批，`auth_method` 为 `google`）；202 待批准（账户审批）或新设备待批准（同 `/auth/login` 的 202）；无效 token 401；公钥不可用 503 `SIGNIN_UNAVAILABLE`；未配置 404 |
| POST | /auth/firebase/link  | JWT | body 同上；为当前账户绑定 Google 账号，返回 `UserResponse`；幂等 |

#### 账户审批（`users.approval_status`，迁移 `…0008_add_user_approval.sql`）

新账户须经管理员批准才能登录。状态 `pending → approved | rejected`，与软删除（`deleted_at`）互不相干；
迁移把所有已有账户置为 `approved`。**fail closed**：`pending` / `rejected` 恒为 `is_active = 0`，
`AuthUser` 与登录路径本就拒绝 `is_active = 0`，批准才置 1。附带列：`approval_decided_at`、
`approval_decided_by`（`open` | `bootstrap` | `admin-endpoint` | `expiry` | 之后的 `chat:<provider>:<id>`）、
`approval_note`、`registered_ip`（个人数据，仅管理端可见）。

注册模式（R-117）**只存数据库**（`app_settings` 表，键 `registration_mode`，迁移 `…0025_add_app_settings.sql`），
不再有 `REGISTRATION_MODE` 环境变量；所有者在管理页或 `GET / PUT /admin/registration` 里改（见「运维端点」）。
没有存储值时由 `registration_service::effective` 推出：**空盒子**（`users` 表为空，软删除行也算，且没有配对的聊天管理员）
视为 `open`，让新装的盒子直接能建第一个账户；**已有账户**（升级上来的旧盒子）或已配对聊天管理员视为 `approval`，
不会被意外放开。升级**不从旧的 `.env` 迁移**该值：设过 `REGISTRATION_MODE` 的盒子去管理页重新选。
首个账户在同一事务里（INSERT 之后）取得有效模式为 `open`，随即把 `approval` 写进 `app_settings`（`INSERT OR IGNORE`，
已有存储值不动）。

| 注册模式 | `POST /auth/register` |
|---|---|
| `open` | `201`，已启用，返回 token + Cookie |
| `approval` | `202 {"data":{"status":"pending_approval"}}`，**无 token、无 Cookie** |
| `closed` | `403 REGISTRATION_CLOSED` |

- **引导规则**（有效模式为 approval 时；新装的空盒子是 open，首个账户直接 `open` 启用，不走引导，所以引导只在所有者把空盒子设成 approval / 之后账户被清空等情形出现）：仅当 `users` 表**完全为空**（软删除行也算）且调用方为回环 / 内网
  （与 `AdminGuard` 同一判定 `is_local`）时，首个账户自动批准（`approval_decided_by = bootstrap`），
  响应同 `open`（`201` + token）。判定与插入在同一事务内：事务首条语句即 INSERT（取得写锁），
  随后 `UPDATE … WHERE (SELECT COUNT(*) FROM users) = 1 AND NOT EXISTS (SELECT 1 FROM admin_chat_identities)`，
  并发的两个首次注册不会都胜出；已配对聊天管理员时不再引导（所有者已有批准渠道，R-090）。
  远程调用方首注册 → `pending`。
- **登录**：错误凭证一律 `401`，不泄露状态；**密码正确**时 `pending` → `403 ACCOUNT_PENDING`，
  `rejected` → `403 ACCOUNT_REJECTED`。已软删除的账户仍是 `401`。
- **限制**（仅 approval 模式，超限 `429 REGISTRATION_BUSY`）：`REGISTER_RATE_PER_IP_PER_HOUR`=5
  （按 `registered_ip`，计过去 1 小时内创建的账户数）、`PENDING_MAX`=20（pending 总数）。
  被拒绝的申请人可随时再次注册（无冷却、不限次数）：同一账户行改回 `pending`（改写名字与密码、`registered_ip`、
  `created_at`，`is_active` 仍为 0，不签发令牌，审计 `user.register` outcome=`reapply`），按新申请处理；仍受上述限流与上限约束。
  `PENDING_EXPIRE_DAYS`=14 天仍 pending 的申请由 `tasks/pending_expirer.rs`（每小时）自动拒绝（`decided_by = expiry`）。
- **还原**：`user_service::restore` 要求账户 `approved`，且 UPDATE 带 `approval_status = 'approved'`，
  绝不会借还原放行未通过审批的账户。
- **管理端审批**见下方运维端点；决策逻辑在 `services/approval_service.rs`，聊天机器人调用同一组函数（`decided_by = chat:<provider>:<sender-id>`）。

#### 管理员聊天集成（`src/chat/`，迁移 `…0009_add_admin_chat.sql`，设计见 `spec/admin_chat.md`）

没有配置任何聊天应用（既无 `CHAT_TELEGRAM_BOT_TOKEN`，也没有成套的 `CHAT_LINE_*`）时整个模块是空操作；配置了的应用**同时运行**（R-068，`spec/admin_chat.md` 第 20 节）。成员链接在 `member_app_links`（迁移 `…0028_multi_app_chat.sql`，主键 `(user_id, app)`，`UNIQUE(app, sender_id)`），同一条通知在每个已绑定的聊天各发一份，先答者生效。四张表（只追加）：`admin_chat_identities`
（已配对管理员，`UNIQUE(provider, sender_id)`，sender 是提供方的不可变数字 id）、`chat_pairing_codes`
（只存哈希）、`chat_action_tokens`（按钮令牌：只存哈希，绑定 管理员 + 账户 + 动作，24 小时、单次）、
`chat_outbox`（待发 / 已发消息，`state` = `queued|sent|failed|suppressed|decided`）。
令牌与账户、管理员外键级联：取消配对或账户被物理删除（冷却期后重注册的 rejected 旧行）时随之清理。

成员聊天绑定（R-091，迁移 `…0018_add_member_chat_link.sql`，`chat/member_link.rs`、`handlers/me_chat.rs`）：
`member_app_links`（`(user_id, app)` 主键 = 每账户每应用一个绑定；`UNIQUE(app, sender_id)` = 每聊天一个账户）与
`member_link_codes`（只存哈希，10 分钟、单次，随账户级联删除）。机器人只在**私聊**里认 `/start <code>`
（群聊一律忽略），码错 / 过期 / 已用 / 聊天已被绑定都回一句简短拒绝（错码限流与管理员配对共用同一组计数，
超限后沉默）。绑定**不授予管理权限**：授权只查 `admin_chat_identities`。机器人用户名由 Telegram `getMe`
取得（只取一次）；LINE 的 basic id 由 `/v2/bot/info` 取得，发码是普通文字消息（`spec/admin_chat.md` §18）。设计见 `spec/admin_chat.md` §13。

找回密码（R-092，迁移 `…0019_add_password_reset.sql`，`chat/reset.rs`）：`password_reset_tokens`（令牌只存 SHA-256 哈希，
自助与管理员代发都是 15 分钟（R-103），单次，每账户同时只有一个有效令牌，随账户级联删除）。重置成功后结束该账户的
**全部服务端会话**（见下「设备与会话」），旧令牌立即 401、SSE 流断开。设计见 `spec/admin_chat.md` §14。

设备与会话（R-094，迁移 `…0020_add_sessions.sql`，`services/session_service.rs`、`chat/devices.rs`、`handlers/sessions.rs`）：
- **会话**：每次登录（密码、Google、注册）在 `sessions` 开一行（`id`、`device_label` 由 User-Agent 粗识别成「Safari on macOS」、`device_kind` computer/phone/tablet、`ip`、`auth_method`、`created_at`、`last_seen_at`、`expires_at`、`status` pending/active/ended）；JWT 带 `sid`。`AuthUser` 每个请求按 `(sid, sub)` 查会话：必须 `active`、未过期、账户仍启用，否则 `401`（`auth.token_rejected` / `session_ended`）；`last_seen_at` 至多每分钟写一次。登出 / 撤销 / 重置密码 = 把会话置 `ended`。**破坏性变更**：旧版（无 `sid`）令牌一律失效，所有人需重新登录；迁移同时删除了 R-092 临时的 `users.tokens_valid_after`。
- **SSE 切断**：撤销会话时广播 `ChangeEvent::SessionEnded(sid)`，持有该会话的 `/events/stream` 立即结束；另外 30 秒兜底复查（自然过期、账户停用），广播落后（Lagged）时也复查。
- **设备**：Cookie `device_token`（32 字节随机，HttpOnly，SameSite=Lax，约 400 天，这次请求是 HTTPS 才加 Secure，规则同 auth_token）只存哈希，表 `user_devices(user_id, token_hash)`，按账户记录；不做任何指纹，清除 Cookie 就是新设备。已知设备登录静默；新设备（含被「不是我」忘掉的）按下面处理；刚注册 / 刚用 Google 建账户的那台设备直接记住、不提醒。
- **提醒**（默认，需已绑定聊天）：新设备登录照常放行，成员聊天（R-091，不是管理员聊天）收到「New sign-in … Was this you?」，按钮 **Yes** / **No, sign it out**。Yes：消息改为确认、会话不再 `is_new`。No：会话立即结束（SSE 断开），这台设备被忘掉，消息改为「已登出」并带 **Send reset link** 按钮（点它把 R-092 的重置链接发到该私聊）。按钮令牌是不透明随机串，只存哈希、单次，**只有该账户绑定的那个聊天发送者能用**，别人点什么都不会发生：陌生人和没绑定账户的聊天收不到任何回复（只应答这次点击，审计 `chat.command` `unauthorized`）；只有绑定了账户的成员聊天点到不能用的按钮（已被取代、过期、用过）时，才得到「已失效」（见 `spec/admin_chat.md` §15）。提醒与审批消息按账户限流：15 分钟 5 条，超出时提醒静默跳过（审计 `rate_limited`），审批请求返回 `429`。没绑聊天的账户不发提醒，设备页的 `is_new` 标记（7 天内、来自新设备、未点「是我」）就是它的提示。
- **审批**（`users.approve_new_devices`；绑定聊天时自动打开，R-106，没有聊天的账户为 0）：打开后，新设备的登录先停在 `pending`，登录返回 `202` 与 `request_id`；聊天收到请求（**Approve** / **Decline**，点之前什么都不会发生），5 分钟内批准后**聊天里显示一个 4 位数字码**（R-103，像 Apple），新设备必须把它提交到 `POST /auth/approval/{request_id}/code` 才算登录完成（轮询在此之间得到 `code_required` 与剩余次数；码对了才签发令牌、记住设备、并把聊天里的码抹掉）；码只存按会话加盐的哈希，错 3 次请求作废（`APPROVAL_CODE_LOCKED`，轮询得到 `expired`），批准起算 5 分钟内要输入；批准后不能再「重发」；拒绝 → `declined`（消息带重置按钮，设备不被信任）；超时 → `expired`（轮询时就地作废并把聊天消息改成失效）；登录方取消 → `cancelled`。对密码、Google（以及将来的 Apple）一视同仁。`request_id` 是 32 字节随机数，库里只存哈希，只能领一次令牌。只有已绑定聊天才能打开（`PUT /me/settings` → `409 CHAT_NOT_LINKED`）；解除聊天绑定（`DELETE /me/chat/{app}`，最后一个绑定被解除时）会同时关闭它；登录时若聊天已不可用（提供方被关掉）则按普通新设备放行，不把人锁在门外。批准请求发不出去 → `409 CHAT_UNAVAILABLE`，不留 pending 会话。
- **账户隔离**：`/me/sessions*` 只用 `AuthUser.user_id`，每条查询都带它，只能看到、结束自己的会话（别人的会话 id 一律 `404`）；聊天按钮要求发送者就是该会话所属账户绑定的聊天；`/auth/approval/*` 只凭 256 位随机的 `request_id`。
- 审计：`session.alert`（sent / failed / rate_limited / confirmed / denied / declined / approved / reset_sent）、`session.approval`（requested / resent / expired / cancelled / rate_limited / failed / code_wrong / code_accepted / code_failed）、`session.signed_out`（one / others）、`session.setting`。设计见 `spec/admin_chat.md` §15。

安全跟进（R-103，迁移 `…0021_add_security_followups.sql`，`chat/methods.rs`、`handlers/methods.rs`、`services/oauth_service.rs`）：
- **新设备批准码**：见上「审批」。新列 `sessions.approval_code_hash`、`sessions.code_attempts`；4 位数字码，错 3 次作废；一视同仁适用于密码、Google、（将来的）Apple 登录，因为它们都经 `handlers/auth.rs::sign_in`。批准等待仍是 5 分钟，「重发」`POST /auth/approval/{id}/resend`（30 秒后、最多 3 次）只在还没批准时可用。
- **管理员解除成员聊天**：`DELETE /admin/users/{id}/chat/{app}` 与管理员聊天指令 `/unlink <标识> [telegram|line]` 调同一个 `ChatService::admin_disconnect_member`，内部就是成员自己断开的 `disconnect_member`（删绑定与未用绑定码、关闭 `approve_new_devices`），再写 `users.chat_unlinked_by_admin_at` 并审计 `chat.link removed_by_admin`（`actor` 为 `admin-endpoint` 或 `chat:<provider>:<sender-id>`）。成员下次登录 / `GET /auth/me` 的 `chat_unlinked_by_admin` 为 true，界面据此提示；`POST /me/chat/unlinked-notice/dismiss` 或重新绑定聊天清除。`GET /admin/users` 每项带 `chat_links`。
- **绑定登录方式的通知**：`POST /auth/firebase/link`（以及 Google 登录经已验证邮箱并入既有账户）真的新增一种方式时，成员聊天收到「新增了 Google 登录方式 … 设备、IP、时间」与按钮 **Not me, remove it**（24 小时有效，表 `method_changes` kind=`added` + `method_change_tokens`，令牌只存哈希、单次、只有该账户绑定的聊天发送者能用）。点了：该方式被解除（`oauth_service::unlink`，仍遵守「最后一种不可解除」；若是最后一种则不移除，消息说明并建议重置密码）、**执行绑定的那条会话被登出**（SSE 断开）、那台设备被忘掉；无论如何会话都会被登出。绑定本身不要额外验证。
- **解除登录方式**：`DELETE /me/identities/{provider}`（见端点表）。有聊天 → 聊天里批准（`method_changes` kind=`unlink`，5 分钟，同一账户同时只留一个待批准请求）；没有聊天 → 本会话须刚登录或 10 分钟内用 `POST /me/reauth`（密码，或已绑定的 Google 的 ID token）重新验证过（`sessions.reauth_at`，批准码流程完成的那一刻也算登录）。**最后一种登录方式永远不能解除**：计数 = 密码 + 每种 `managed_by = provider` 的第三方行，且「至少保留一种」写在同一条 `DELETE ... WHERE (SELECT COUNT(*) ...) > 1` 里，并发解除也留得下一种。
- **账户隔离**：解除请求与方式变更记录的每条查询都带 `user_id`，别人的请求 id 一律 `404`；聊天按钮令牌只对该账户绑定的聊天发送者有效；`/me/reauth` 只认本账户自己的 Google 身份的新登录。
- **「不是你？」标记**：`is_new` 保留到用户在聊天里点「是我」、看过设备页（`POST /me/sessions/seen`，只清其它会话的标记）或 7 天，先到者为准。
- 审计：`method.notice`（added_sent / added_failed / unlink_requested / removed / kept_last / approved / failed / declined）、`method.unlinked`（not_me / approved / reauth / reauth_required）、`auth.reauth`（success）、`chat.link removed_by_admin`。

运维指令（R-064，`chat/admin_ops.rs`，无新表、无新端点）：`/users [pending|approved|rejected]`、`/status`、
`/restore <标识> [email|phone]` 直接执行；`/delete`、`/purge` 两步走——先登记待确认并回 6 位短码（`purge`
明确写出「不可逆」），再 `/confirm <码>` 才执行，`/cancel` 放弃。待确认只存内存，绑定 发起管理员 + 目标账户 + 操作，
单次有效、2 分钟过期、码错一次即作废。执行都走 `services/admin_service.rs`（`/admin/users/delete|restore`、
`/admin/trash/purge` 端点用的是同一组函数，审计的 `actor` 为 `admin-endpoint` 或 `chat:<provider>:<sender-id>`）。
这些表只含管理员身份与待批准申请的摘要，**不含任何用户的文件数据，也没有按账户隔离的数据路径**。

系统告警（R-065，`chat/alerts.rs`，迁移 `…0011_add_chat_update_tokens.sql`，无新端点）：新版本（带「立即安装」按钮，
复用更新器 `install_in_background(false)`，令牌存表 `chat_update_tokens`：只存哈希、绑定 管理员 + 版本、单次、24 小时）、
数据盘拔出 / 接回、空间低于 `CHAT_ALERT_DISK_FREE_PERCENT`、管理端点口令失败（`AdminGuard` 每次失败计数，
10 分钟内 5 次提醒一次）。四类各有 `CHAT_ALERT_*` 开关；限流在内存里（新版本每版本一次、插拔 10 分钟最多 6 条、
空间不足 6 小时一条、口令失败提醒后静默 30 分钟）。告警直接发送、不进发送队列（拔盘时数据库不可写）。
详见 `spec/admin_chat.md` 第 12 节。不含用户数据，无账户隔离问题。

**用户名不唯一**，它只是可随时修改的显示名；登录一律靠邮箱或手机号。
JWT 的 Claims 里**不带用户名**——`AuthUser` 提取时本就要查库确认账户仍启用，
顺带取回当前用户名即可，改名能立刻反映到日志里，不存在过时副本。

**注册时标识以未验证落库**（R-024）：可以填入任意邮箱 / 手机号，`verified_at` 为空；
只有账户持有人通过下方 `/me/identifier/verify/request` + `/me/identifier/verify`
确认验证码后才置 `verified_at`（approval 模式下需待批准后登录再验证）。
未验证标识不能用于第三方登录并入（见 OAuth 一节）。已知并有意接受的后果：

- 未验证的标识同样占用 `UNIQUE(provider, identifier)` 名额，理论上可抢占他人地址
  （不做「验证者夺回」）。家庭局域网场景可接受。
- 填错的标识**改不回来**：改标识需要旧通道验证码，而验证码发不到一个不存在的地址。
  逃生出口是运维删除该账户后重新注册（见下方运维端点）。

### 个人资料

| 方法 | 路径 | 认证 | 说明 |
|------|------|------|------|
| PATCH  | /me                            | JWT | 修改显示名（非登录标识，无需二次验证） |
| POST   | /me/password                   | JWT | 修改密码（需当前密码） |
| POST   | /me/password/first/code        | JWT | 没有密码的账户：把设第一个密码的验证码（6 位，5 分钟，单次，最多试 5 次，每小时 3 个）发到本人聊天；`204`。只发给**比当前会话更早绑定**的聊天。`409` `PASSWORD_ALREADY_SET` / `CHAT_NOT_LINKED` / `CHAT_LINK_TOO_NEW` / `CHAT_UNAVAILABLE`；超过频率 `400`（R-129） |
| POST   | /me/password/first             | JWT | 设第一个密码：`{new_password, id_token}` 或 `{new_password, code}`，证明恰好一个（否则 `400`）；`200 UserResponse`；见下面「第一个密码」（R-129） |
| POST   | /me/identifier/challenge       | JWT | 向「现有标识」发送验证码，用于随后的增改删 |
| PUT    | /me/identifier                 | JWT | 新增或修改邮箱 / 手机号 |
| DELETE | /me/identifier                 | JWT | 删除邮箱 / 手机号（至少须保留一个） |
| POST   | /me/identifier/verify/request  | JWT | 向自己已登记的标识发送验证码 |
| POST   | /me/identifier/verify          | JWT | 提交验证码，置 `verified_at` |
| POST   | /me/chat/link                  | JWT | body `{app}`（`telegram`\|`line`），签发该应用的一次性绑定码（R-091）：`{app, bot_username, code, link, friend_link, expires_at}`；`409` `CHAT_NOT_CONFIGURED`（该应用未启用）/ `CHAT_ALREADY_LINKED`（该应用已绑定）/ `CHAT_UNAVAILABLE`；各应用可各绑一个聊天 |
| GET    | /me/chat                       | JWT | `{apps:[{app, enabled, linked, chat_name, linked_at, unreachable, bot_username, agent_name, state, stage}], all_unreachable}`；每个应用一项，字段含义与完整形状见 `spec/admin_chat.md` 第 20 节 |
| DELETE | /me/chat/{app}                 | JWT | 解除该应用的绑定并作废该应用未用的码，其余应用不受影响；没有任何绑定剩下时才关闭「新设备需批准」，幂等，返回 `{id, app, label}`；`app` 非法 `400` |
| POST   | /me/chat/unlinked-notice/dismiss | JWT | 关掉「管理员解除了你的聊天绑定」提示（`UserResponse.chat_unlinked_by_admin` 变 false，幂等）；重新绑定聊天也会清除（R-103） |
| GET    | /me/sessions                   | JWT | 当前有效的会话，最近活跃的在前：`{items:[{id, device_label, device_kind, ip, auth_method, created_at, last_seen_at, is_current, is_new}]}` |
| DELETE | /me/sessions/{id}              | JWT | 登出一台设备（会话立即结束、SSE 断开）；不是本账户的或已结束的 `404` |
| POST   | /me/sessions/sign-out-others   | JWT | 登出除当前外的所有会话：`{signed_out: n}` |
| POST   | /me/sessions/seen              | JWT | 用户看过设备页：清除**其它**会话的 `is_new`（「不是你？」）标记，当前会话自己的不清；标记最长 7 天，聊天里点「是我」也会清除（R-103） |
| DELETE | /me/identities/{provider}      | JWT | 解除一种第三方登录方式（`google` 等，须是 `managed_by = provider` 的那行）。**最后一种方式永远不能解除**（`409 LAST_SIGN_IN_METHOD`；密码也算一种方式）。账户绑定了聊天：`202 {status:"pending_approval", request_id, expires_at, chat_name}`，聊天里收到 **Approve / Decline**（5 分钟），批准才真正解除；聊天发不出去 `409 CHAT_UNAVAILABLE`（不退回别的验证）。没有聊天：本会话须刚登录或 10 分钟内 `POST /me/reauth` 过，否则 `403 REAUTH_REQUIRED`，满足则直接 `200 UserResponse`。没绑这种方式 `404` |
| GET    | /me/identities/unlink-requests/{request_id} | JWT | 解除请求状态 `{status: pending/done/declined/expired/failed, expires_at}`，只能查自己的（别人的 `404`）；`failed` = 批准了但这时已解除不了 |
| POST   | /me/reauth                     | JWT | 用现有登录方式再确认身份：body `{password}` 或 `{id_token}`，恰好一个（否则 `400`）；密码错或 token 无效 `401`。`id_token` 按「第一个密码」里的 Google 规则（同一个函数）：本账户已绑定的身份（否则 `403 GOOGLE_ACCOUNT_MISMATCH`），且是本会话开始之后、5 分钟内的一次新登录（否则 `403 REAUTH_REQUIRED`）；成功后本会话 10 分钟内算「刚验证过」 |
| PUT    | /me/settings                   | JWT | body `{approve_new_devices: bool}`；返回最新的 `UserResponse`；开启要求已绑定聊天，否则 `409 CHAT_NOT_LINKED` |

**第一个密码（R-129，`handlers/methods.rs`）**：只用 Google 的账户没有「当前密码」可验，而打开着的会话本身绝不够
（否则捡到未锁屏电脑的人能给自己留一条永久入口），所以还要一个新鲜的证明，二选一：

- **Google**：本账户已绑定的那个身份重新登录得到的 ID token。`auth_time`（用户真正完成登录的时刻，刷新 token 不变）
  必须**晚于本会话开始**且在 5 分钟内，否则 `403 REAUTH_REQUIRED`（登录这条会话用的 token 因此不能复用）；
  别的 Google 账号 `403 GOOGLE_ACCOUNT_MISMATCH`。
- **聊天验证码**：复用 `otp_codes`（`purpose = first_password`，目标是账户 id，只经聊天发出、不进日志）。
  只发给在本会话开始**之前**就已绑定的聊天：从打开的会话换绑成别人的聊天，收不到码（`409 CHAT_LINK_TOO_NEW`）。
  刚绑定聊天的本人退出再登录即可。

规则：账户已有密码一律 `409 PASSWORD_ALREADY_SET`（所以证明用不了第二次）；密码规则与注册相同（至少 8 个字符）；
其他会话不受影响（与 `POST /me/password` 一致）；写入是单条 `INSERT ... WHERE NOT EXISTS`；所有查询按本账户限定。
成功后聊天收到带 **Not me, remove it** 的通知（`method_changes` kind=`added`、provider=`password`）：点了移除密码
（仍遵守「至少保留一种」）、登出设置它的会话以及所有用密码登录的会话。审计：`user.password_change first_set`、
`user.reauth failure`（Google 证明被拒）。
「找回密码」与管理员重置链接只改**已有**的密码，不会给没有密码的账户设第一个。

**标识变更的两个因素，缺一不可**（这条规则不直观，容易在日后被「简化」掉，故记在此）：

1. 当前密码；
2. 发往**现有标识**的验证码。

第 2 条才是关键：只验密码的话，密码一旦泄露，攻击者就能把邮箱换成自己的，
从而永久接管账户；验证旧通道能证明请求者确实持有这个账户。手机与邮箱同等对待——
旧手机作为持有证明并不比旧邮箱弱。它同时堵住了迂回路径：否则可以先凭密码删掉邮箱、
再添加自己的，两步达成同样的接管（所以**删除**也要求旧通道验证码）。

**「证明新值」与「设置新值」是解耦的**：新标识一律以未验证状态落库，用户随时可用
上面的 verify 端点把它标记为已验证。验证码按 `purpose` 隔离，
`identifier_old` 的码不能拿去当 `identifier_verify` 用。

OTP 限制：6 位数字、5 分钟有效、单码最多 5 次尝试、同一目标每小时最多 3 条。
**投递目前是开发期占位**：没有 SMTP / SMS 通道，验证码直接写进审计日志
（`otp.issued`），接入真实发送方时只需替换 `otp_service::deliver` 一个函数。

### 第三方登录（Google，经 Firebase）的约定

设备上**不存放任何 provider 密钥**：所有者的 Firebase 项目负责 Google 登录，网页端用 Firebase Web SDK
登录后把 ID token 交给 `POST /auth/firebase/login`。服务端（`auth/firebase.rs`）**离线**校验：
取 Google 公开的 securetoken 签名公钥（JWK，地址可用 `FIREBASE_KEYS_URL` 指向镜像），
缓存在内存与 `$UPDATE_ROOT/firebase_keys.json`，按响应的 `Cache-Control: max-age`
（夹在 1 分钟～24 小时之间）在后台刷新，失败按 1→10 分钟退避重试；校验 RS256 签名、
`aud == FIREBASE_PROJECT_ID`、`iss == https://securetoken.google.com/<project>`、`exp`、非空 `sub`、
`iat` 不在未来、`firebase.sign_in_provider == google.com`（邮箱密码 / 匿名等一律拒绝）。
`FIREBASE_PROJECT_ID` / `FIREBASE_API_KEY` / `FIREBASE_AUTH_DOMAIN` / `FIREBASE_APP_ID` 四个公开值要么全设、
要么全不设（只设一部分启动即报错）；全不设 = 功能关闭，`/auth/providers` 报告 `off`，
firebase 端点 404。公钥取不到且缓存过期 → `unavailable`，登录 / 绑定 503；**密码登录、上传、分享完全不依赖它**，
且服务器无网络也能启动。因此至少要有一个管理员保留密码。

**一个有效 token 本身不带来访问权限**：校验通过后仍由 `oauth_service` 按 `user_identities`
查账户 / 并入既有账户 / 按注册模式新建，规则同下。`user_identities.identifier` 存 token 的 `sub`
（Firebase uid；换 Firebase 项目会变，已验证邮箱的账户可重新并入）。错误码：

| 状态 | code | 场景 |
|---|---|---|
| 200 / 202 | — | login：既有账户或 open 模式新建 → 200（token + Cookie）；approval 模式新建 → 202 `{"status":"pending_approval"}`，**无 token、无 Cookie** |
| 400 | `BAD_REQUEST` | 第三方未给已验证邮箱 |
| 401 | `UNAUTHORIZED` | ID token 无效（验签 / aud / iss / 过期 / 登录方式不对），或账户已被运维删除 |
| 503 | `SIGNIN_UNAVAILABLE` | Google 签名公钥暂时不可用 |
| 403 | `ACCOUNT_PENDING` / `ACCOUNT_REJECTED` | 既有账户未获批准（与密码登录一致） |
| 403 | `REGISTRATION_CLOSED` | 注册模式为 `closed` 时新建账户被拒（既有账户仍可登录） |
| 409 | `OAUTH_EMAIL_UNVERIFIED_LINK` | login：邮箱已属于一个「本地邮箱尚未验证」的账户，**未并入**；响应体额外带并入凭证（见下「密码确认并入」），UI 要求输入那个账户的密码，再调 `link-confirm` |
| 409 | `LINK_PROOF_INVALID` | link-confirm：凭证已过期、已使用、试错 5 次用完或不存在（同一回答） |
| 401 | `UNAUTHORIZED` | link-confirm：密码错误（未并入，消耗凭证一次尝试） |
| 409 | `OAUTH_ACCOUNT_ALREADY_LINKED` | link：该第三方账号已绑定到另一个账户（绝不转移归属） |
| 409 | `OAUTH_PROVIDER_ALREADY_LINKED` | link：当前账户已绑了同一 provider 的另一个第三方账号 |
| 429 | `REGISTRATION_BUSY` | approval 模式的队列上限 / 按 IP 限流，同 `/auth/register` |

契约与支撑它的 schema：

- **关联既有账户还要求其本地邮箱已 `verified_at`**：注册时的邮箱尚未验证归属（见上），否则可先抢注他人邮箱，
  等本人用 Google 登录时被并入攻击者持有密码的账户。未验证时不并入，改走下面的「密码确认并入」。
- **密码确认并入（R-093，迁移 `…0024_add_oauth_link_proofs.sql`，`services/oauth_service.rs`）**：
  `POST /auth/firebase/login` 遇到「Google 已验证邮箱 = 某账户的邮箱，但该账户邮箱未验证」时回
  `409`，仍用信封 `{"error":{...}}`，`code` 仍是 `OAUTH_EMAIL_UNVERIFIED_LINK`，并多带：
  ```json
  {"error":{"code":"OAUTH_EMAIL_UNVERIFIED_LINK","message":"…",
            "link_token":"<64 位十六进制>","expires_at":"<RFC3339>","email":"dad@gmail.com"}}
  ```
  此时账户上什么都没改。`link_token` 把这次**已验签的 Google 身份**与那个账户绑在一起：10 分钟、
  单次有效、最多 5 次密码尝试，库里（`oauth_link_proofs`）只存 SHA-256 哈希；同一（账户, subject）
  重新登录会换新的、作废旧的。它只是凭证，**不是登录令牌**，不能访问任何东西。
  `POST /auth/firebase/link-confirm`（无需登录）`{"link_token","password"}`：
  每次调用先原子消耗一次尝试；密码错 → 401（不并入、审计 `bad_password`）；次数用完 / 过期 / 已用 →
  409 `LINK_PROOF_INVALID`；密码对 → 凭证作废、绑定 Google、本地邮箱标记 `verified_at`（Google 已证明），
  然后走常规 `sign_in`（200 + Cookie；新设备 / 审批 / 202 规则不变），聊天收到「新增了 Google 登录方式」。
  账户待批准 / 已拒绝：仍并入，但回 403 `ACCOUNT_PENDING` / `ACCOUNT_REJECTED`，不绕过审批。
  这样抢注他人邮箱的人拿不到别人的 Google 登录：本人没有攻击者的密码，并入不会发生。
  审计 `auth.oauth_link`：`password_required` / `failure`（`reason`：`bad_password` / `proof_invalid`）/ `success`（`via="password"`）。
  没有匹配账户时仍按注册模式（open / approval / closed）新建，不涉及凭证。
- **新建账户遵循注册模式与审批**：`oauth_service::login` 的新建分支与 `/auth/register` 共用
  `user_service::admission_gate`（closed 拒绝、approval 的队列上限与限流）与 `insert_user`
  （open 直接启用、approval 待批准、本机 / 内网首个账户引导批准）。新建待批准账户同样通知管理员聊天。
  并入既有账户不算注册，不过闸门，但账户本身未获批准时仍 403。

- 第三方托管的标识（`managed_by` 非空）在本地**只读**：`/me/identifier` 一律返回 403，
  提示去对应平台修改；纯第三方账户没有当前密码，`/me/password` 同样 403（想要密码走「第一个密码」，见「个人资料」）。
- **每次 OAuth 登录都按第三方响应同步资料**：`username` 每次覆盖，
  `managed_by = <该 provider>` 的标识行随之更新；`managed_by IS NULL` 的行绝不碰。
  （副作用：在个人资料里改的显示名，只能保留到该用户下次第三方登录为止。）
- **账户关联**：若第三方返回的、已验证的邮箱能对上某个账户的 `email` 标识，
  就把 `google`/`apple` 标识挂到**那个账户**上，而不是新建一个——否则用户会多出一个
  空账户，看起来文件全没了。
- **第三方邮箱必须是已验证的**。若对方未声明邮箱已验证（或 Apple 返回私密转发地址），
  **明确拒绝登录并说明原因**，不要静默改为新建账户、也不要隐瞒理由；
  拿未经证实的地址做关联，正是上面用旧通道验证码堵掉的那条接管路径。
- **同步撞名**：第三方邮箱已属于另一个账户时，跳过该字段、记一条 `audit!` 警告、
  放行登录——不该因为一个资料字段把人挡在自己的文件之外。

### 健康检查

| 方法 | 路径 | 认证 | 说明 |
|------|------|------|------|
| GET  | /health | 无 | `{status, version, target, needs_first_account}`（不套 `data` 信封） |

`needs_first_account`（R-128）：仅当盒子上**没有任何账户**（`users` 表为空，软删除、待批准的行也算有）时为 `true`，网页据此在 `/` 打开
「创建第一个账户」。硬盘拔出（运行中）或数据库读不出时为 `false`：无法确认时绝不说「还没有账户」。一体机开机时还没有硬盘的，
整个 `/api`（含本端点）回 `503 DRIVE_UNAVAILABLE`，响应里没有这个字段。它只回一个布尔值，不透露账户信息；**谁能创建第一个账户没有任何变化**（见注册模式）。

### 硬盘状态

| 方法 | 路径 | 认证 | 说明 |
|------|------|------|------|
| GET  | /drives | JWT | 列出侦测到的外接硬盘，返回 active_drive |

### 本机地址

| 方法 | 路径 | 认证 | 说明 |
|------|------|------|------|
| GET  | /system/address | JWT（已批准成员的会话；未登录 / 待批准 401） | 这台盒子在家庭网络里的地址：`{hostname, port, lan_ips, mdns_name}` |

响应 `data`：`hostname`（主机名第一段，不含域名与 `.local`）、`port`（`SERVER_PORT`）、`lan_ips`（本机处于工作状态、非回环网卡上的
私网 IPv4：10/8、172.16/12、192.168/16，去重排序；没联网时为 `[]`）、`mdns_name`（`<hostname>.local`）。只含本机地址，**绝不**返回
`PUBLIC_BASE_URL` 或任何公网域名；不涉及账户数据，所以无需按所有者过滤，隔离靠「必须有有效会话」。实现：
`services/address_service.rs`（`libc::gethostname` / `getifaddrs`，不新增依赖）。前端用它在「设置 / 帮助」里告诉成员家里怎么连到盒子。

### 文件操作

| 方法 | 路径 | 认证 | 说明 |
|------|------|------|------|
| GET    | /files                      | JWT | 列出目录内容（`?parent_id=`，省略为根目录） |
| POST   | /files/upload               | JWT | 上传文件（multipart/form-data，见下「上传字段」） |
| GET    | /files/:id                  | JWT | 获取文件元数据 |
| GET    | /files/:id/download         | JWT | 流式下载文件 |
| PUT    | /files/:id/content          | JWT | 整体替换文本文件内容（见下「覆盖保存」） |
| PATCH  | /files/:id                  | JWT | 重命名（body: `{ "name": "..." }`） |
| POST   | /files/:id/move             | JWT | 移动（body: `{ "target_parent_id": "..." }`） |
| DELETE | /files/:id                  | JWT | 移入回收站（软删除，若是资料夹则递归） |
| POST   | /files/batch-delete         | JWT | 批量移入回收站（原子，见「照片合集」一节） |
| GET    | /files/:id/subtitles        | JWT | 列出该视频同资料夹、同主名的 `.srt` / `.vtt` 字幕（见「字幕」） |
| GET    | /files/:id/subtitles/:sid   | JWT | 以 WebVTT（`text/vtt`）返回其中一条字幕，SRT 即时转换 |
| GET    | /files/:id/media            | JWT | 音频 / 视频的时长、画面尺寸、标签、是否有封面（见「媒体封面与标签」） |
| GET    | /files/:id/poster           | JWT | 封面 JPEG（最长边 640 px），没有封面 404 |
| GET    | /media/capabilities         | JWT | ffmpeg 来源与各格式、各功能的可用情况、安装状态（任何登录用户可读） |
| GET    | /files/:id/transcode        | JWT | 转码状态（`unavailable` / `idle` / `queued` / `running` / `ready` / `failed`，见「转码」） |
| POST   | /files/:id/transcode        | JWT | 开始把视频转成 H.264/AAC（幂等，202） |
| GET    | /files/:id/transcode/stream | JWT | 转好的 `video/mp4`，支持 Range |
| POST   | /admin/media/ffmpeg/install | `AdminGuard` | 所有者安装固定版本的完整 ffmpeg（202，后台进行） |

**上传字段（R-120）：** `file` 必填；其余是可选文本字段，与 `file` 部分的先后顺序任意（建议放在前面）：`parent_id`、`name`、`modified_at`、`taken_at`、`latitude`、`longitude`。

- `modified_at`：原文件的修改时间，RFC 3339（网页端 `new Date(file.lastModified).toISOString()`）。解析不了、早于 1970 年、或比盒子时钟快 5 分钟以上的值**忽略**（回退到上传时间），上传照常成功。
- `updated_at` 的含义是**内容的修改时间**：上传时为 `modified_at`（没有就是上传时间），只有覆盖保存内容才改；改名、移动、进出回收站、删除与还原账户都不改。`created_at` 始终是上传时间。列表与「按日期排序」用 `updated_at`。盘上文件的 mtime 同时设成 `modified_at`，没有 EXIF 的照片和 tar.gz 里的条目时间都来自它（ZIP 条目不带时间）。
- `taken_at`、`latitude`、`longitude`（R-121，只对图片有效，非图片忽略）：随照片给出的拍摄时间与地点（Google Takeout 的 JSON 里含主人改过的值），存于 `files.given_taken_at / given_lat / given_lon`（迁移 `…031_add_given_photo_meta.sql`），上传扫描、后台扫描与回填都按同一规则用它。**地点优先于 EXIF**。**时间**：图片的 EXIF `DateTimeOriginal` 与 `taken_at` 相差 24 小时以内（含）时保留 EXIF（两者只差时区），`taken_source` 为 `exif`；超过 24 小时（主人在来源处改过日期）或没有 EXIF 时用 `taken_at`，`taken_source` 为 `import`。地点照常离线命名并进入「地点」与地图。`taken_at` 为 RFC 3339，须在 1800 年与现在（同样 5 分钟余量）之间；经纬度为十进制度文本，须两个都给且在 ±90 / ±180 内；`(0, 0)` 是 Google 表示「没有地点」的写法。无效值一律忽略，不使上传失败。只给时间时地点仍读 EXIF，反之亦然。
- **重复导入**：`POST /photos/albums/{id}/items` 与 `POST /photos/favorites` 幂等（已有的不计入 `changed`，单次最多 1000 个 id；任何一个 id 不是本人未删除的图片则整批 404）。`POST /photos/albums` **不**按名字去重：先 `GET /photos/albums`，取 `kind = "album"` 且 `name` 等于去掉首尾空白后的名称的那一个。
- **大小上限**：单个文件最多 `MAX_UPLOAD_SIZE_MB`，超过回 `413 PAYLOAD_TOO_LARGE`；`GET /usage` 的 `max_upload_bytes` 给出这个字节数（请求体另有 64 KiB 余量给 multipart 边界与文本字段）。
- **搬家（网页端合并与跳过）**：服务端不做合并；网页逐层 `GET /files?parent_id=` 比较。该接口一次返回全部子项（没有分页上限），含 `name`、`size_bytes`、`file_type`（`folder` / `file`）。

**硬盘写满（R-120）：** 写文件或写数据库时系统报空间不足（`ENOSPC`、磁盘配额 `EDQUOT`、SQLite 的 `SQLITE_FULL`）一律答 `507 INSUFFICIENT_STORAGE`，与下面覆盖保存同一个错误；映射只在 `src/error.rs` 的 `From<std::io::Error>` / `From<sqlx::Error>` 一处，所以 `POST /folders` 等其他写入同样适用。上传失败不留半截文件也不留条目（`taken_at` 等随同一条 `INSERT` 写入）。应答前先删掉半截文件，再把剩余请求体读完，客户端才读得到 507 而不是连接被断。

**传到一半进程被杀 / 断电（B-020）：** 文件直接写在最终位置 `users/{user_id}/{id[0..2]}/{id}`；写第一个字节之前先建空标记 `users/{user_id}/.uploading/{id}` 并持有其独占文件锁，数据库条目提交后删掉标记（`services/upload_service.rs`，无迁移）。硬盘的文件系统不支持文件锁（部分 FUSE、网络挂载等）或加锁失败时，上传照常进行、只是不加锁；清理拿不到锁就跳过，半截文件留在盘上。启动时（迁移之后、接受请求之前）扫描各账户的 `.uploading/`：拿不到锁（同一块盘上另一个进程正在传）就跳过；该账户下没有这个 id 的条目则删文件与标记，有条目（提交后、删标记前被杀）只删标记；查库或删除失败则原样保留。没有标记的文件一概不碰，所以旧版本留下的半截文件不会被删。成功删掉半截文件记审计事件 `file.upload_leftover_removed`。

**传到一半拔盘（B-026）：** 盘不在时，中断的上传删不掉自己写的文件（删除只报“不存在”），进程把这次上传记在内存里（以标记有没有删掉为准）。`tasks/upload_cleaner.rs` 每 5 秒处理一次这些记录，不依赖 `drive.attached`（插回得比监控发现得快时没有事件）：硬盘可用且看得到标记时，按上面同样的规则查库、删文件与标记（同一审计事件）；看不到标记、查库或删除失败（含清理途中又拔盘）就留到下一次。运行中只处理本进程自己放弃的上传，从不扫描 `.uploading/`，所以不会碰正在传的文件或另一个进程的文件，也不需要文件锁。记录随进程结束而丢失，之后由启动清理处理。

**覆盖保存（`PUT /files/:id/content`，R-083，网页 Markdown 编辑器用）：** 请求体即新内容（原样 UTF-8 字节，`Content-Type` 随意）；必须带 `If-Match: "<updated_at>"`（取自最近一次 `FileResponse`，引号可省）。成功 200 返回新的 `FileResponse`，其 `updated_at` 是下一次保存的 `If-Match`，同时按其他文件变更一样推送 SSE `Updated` 事件。只对本人未删除的文本文件有效（`text/*`、`application/json` 或无可识别扩展名）。错误：缺 `If-Match` 428 `PRECONDITION_REQUIRED`；版本不一致 412 `PRECONDITION_FAILED`（两个标签页互相覆盖的保护，内容不动）；超过 5 MiB（常量 `MAX_CONTENT_BYTES`）413 `PAYLOAD_TOO_LARGE`；资料夹/非文本/非 UTF-8 400；别人的文件、不存在、回收站里 404；硬盘剩余空间小于增量 507 `INSUFFICIENT_STORAGE`（没有按账户配额，这里的「配额」就是硬盘剩余空间）；硬盘不在 503。实现：同目录临时文件 + fsync，在持写锁事务里 `UPDATE ... WHERE updated_at = ?` 后 rename，失败回滚，故并发保存只有一个成功且不留半截文件。文本文件没有缩略图/媒体缓存，搜索只按名称，故无索引需要失效。

### 资料夹

| 方法 | 路径 | 认证 | 说明 |
|------|------|------|------|
| POST | /folders | JWT | 建立资料夹（body: `{ "name": "...", "parent_id": null }`） |
| PUT | /folders/:id/color | JWT | body `{"color": "red"\|"orange"\|"yellow"\|"green"\|"blue"\|"purple"\|"gray"\|null}`，`null` 恢复默认；返回该资料夹（`FileResponse`）。颜色不在白名单 → 400 `INVALID_FOLDER_COLOR`；不是资料夹 → 400；不存在或不属于本人 → 404 |

### 重名处理策略

同目录下、未删除项目之间的 `name` 不得重复。唯一索引 `idx_files_unique_name` 不比较根目录的 NULL `parent_id`，所以「查名称是否空闲 → 写入」由进程内的一把锁（`file_service::NAME_LOCK`）串起来，同时到达的同名请求与先后到达的结果一致；会写名称或 `parent_id` 的新代码必须持有它（B-017）。此前根目录里已经留下的同名项目保持原样。冲突时的行为依操作而异：

| 操作 | 冲突时行为 |
|------|-----------|
| 上传（`POST /files/upload`）、建立资料夹（`POST /folders`） | **自动改名**：仿照操作系统复制文件的做法，在扩展名前插入 `(n)`（n 从 1 起递增直到无冲突），如 `photo.jpg` → `photo(1).jpg`；资料夹直接附加于名称末尾，如 `Documents` → `Documents(1)`。永不失败。 |
| 重命名（`PATCH /files/:id`）、移动（`POST /files/:id/move`） | **拒绝**，返回 `409 Conflict`。这是用户的显式操作，静默改名会造成困惑，交由前端提示用户另取名称。 |
| 回收站还原（`POST /trash/:id/restore`） | **自动改名**，追加 `(已还原 <时间戳>)` 后缀，如 `report.pdf (已还原 20260101120000)`（这个名称也被占用时再在末尾加 `(n)`）；同样永不失败。 |

### 照片流（R-077）

| 方法 | 路径 | 认证 | 说明 |
|------|------|------|------|
| GET | /photos | JWT | 当前账户所有资料夹里的图片，按拍摄时间倒序，游标分页 |
| GET | /photos/timeline | JWT | 按 UTC 日期统计照片数（最新在前），筛选与 `/photos` 相同，不分页 |

只返回调用者自己的、未进回收站的图片（整个资料夹被删时其子树一并排除）；视频、文档、资料夹不在其中。
「图片」只有一个定义：`mime_type` 以 `image/` 开头（`models::file::IMAGE_MIME_PREFIX`），
缩略图、照片流与回填共用，前端判断文件类型也以 MIME 为准。
HEIC/AVIF 由纯 Rust 解码器处理（`services/heif_image.rs`：HEIC 用 `zune-heic`，AVIF 用 `avif-rust`，
无系统库依赖，打包不变）：按文件头 `ftyp` 品牌识别（物理文件无扩展名），解码时按文件内的
`irot`/`imir` 转正，所以 `width`/`height` 与缩略图都是显示方向，不再套 EXIF Orientation；
HEIC 的拍摄时间同样读 EXIF（`kamadak-exif` 直接读 ISO BMFF 容器）。只有损坏或解码器不支持的文件
才 `width`/`height` 为 `null`、缩略图请求返回 400，前端显示占位与下载按钮。解码前会拒绝超过 2 亿像素的文件。
迁移 `20240101000016_rescan_undecoded_images.sql` 清掉此前读不出尺寸的图片（多为 HEIC）的扫描标记，由启动回填重读。

**Query 参数：** `cursor`（上一页的 `next_cursor`）、`limit`（默认 100，范围 1–500）、
`from` / `to`（`YYYY-MM-DD`，含当天，按 `taken_at` 的 UTC 日期）、`folder`（资料夹 id，含所有子资料夹；
不存在或不属于本人返回 404，不是资料夹返回 400）。`cursor`、日期格式无效返回 400。

**响应：**

```json
{ "data": {
  "items": [
    { "id": "…", "name": "IMG_0001.jpg", "mime_type": "image/jpeg", "size_bytes": 2481932,
      "folder_id": "…", "folder_path": "Trips/2025",
      "width": 3024, "height": 4032,
      "taken_at": "2025-07-01T12:30:45Z", "taken_source": "exif" }
  ],
  "next_cursor": "MjAyNS0wNy0wMVQxMjozMDo0NVp8…" } }
```

- **排序与时间**：`taken_at` = 上传时给出的值（见「上传字段」；相差 24 小时以内的 EXIF 时间优先于它）→ EXIF `DateTimeOriginal`（无时区，按 UTC 原样解读）→ 文件修改时间 → 上传时间；
  按 `(taken_at, id)` 倒序。游标是键集分页（不透明，勿解析）：翻页期间新增的照片只会出现在最前面，
  已翻过的页不会错位或重复。`next_cursor` 为 `null` 表示没有更多。
- **只读一次**：尺寸与 `taken_at` 在上传时读取并存入 `files.width/height/photo_at`（迁移 `…012_add_photo_metadata.sql`，
  含部分索引 `idx_files_photos(owner_id, photo_at DESC, id DESC)`）；请求时只查库，不打开图片。
  功能上线前上传的旧图片由启动后的后台回填任务（`tasks/photo_backfill.rs`，串行、分批）补读一次。
  `width`/`height` 是**显示方向**的尺寸：EXIF Orientation 为 5–8（转 90°/270°）时已与文件头里的值互换；
  缩略图同样按 Orientation 转正（先缩小再旋转），竖拍的手机照片直接显示为竖图。原图（`/raw`、下载）不改动。
  `taken_source` 是 `taken_at` 的来源：`exif`（DateTimeOriginal）、`mtime`（文件修改时间）、`upload`（上传时间）、`import`（上传时给出），
  存于 `files.photo_source`（迁移 `…013_add_photo_source.sql`）。该列为 NULL 的旧行（含按旧规则读到的尺寸）
  由启动回填重新读取，并清掉它们的旧缩略图缓存；回填完成前这些行暂不出现在照片流里。
  `folder_id` 是所在资料夹 id（根目录为 `null`），供「在资料夹中显示」；它取代了原来的 `parent_id`（不并存）。
- **实时**：上传与删除图片沿用现有 SSE `files` 事件（`created` / `deleted`，`file.mime_type` 为 `image/*`），
  前端据此增删，无需新事件。
- **灯箱大图**：`GET /files/:id/thumbnail?size=2048`（缩略图允许尺寸新增 2048，沿用同一磁盘缓存）。

**`GET /photos/timeline`**：参数 `from` / `to` / `folder` 与 `/photos` 完全一致（同样的 400/404 规则），
同样只统计本人、未进回收站的图片（与 `/photos` 共用同一段查询构造）。按 `taken_at` 的 UTC 日期分组，
走部分索引 `idx_files_photos`，一年约几百行，不分页：

```json
{ "data": { "days": [ { "date": "2025-07-01", "count": 12 }, { "date": "2025-06-28", "count": 3 } ] } }
```

### 照片合集与分类（R-078）

无 AI、无外部服务，全部在本机用元数据算出。所有端点要求 JWT，所有查询都按 `owner_id` 限定；
相册 id、照片 id、资料夹 id 不属于调用者一律 `404`（与不存在的 id 响应相同）。

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | /photos/albums | 全部相册（手动与智能），最近创建的在前 |
| POST | /photos/albums | 新建；body `{name, filter?}`，带 `filter` 为智能相册 → 201 |
| GET / PATCH / DELETE | /photos/albums/:id | 详情 / 改名（智能相册还可换 `filter`）/ 删除（204，**照片不动**） |
| POST / DELETE | /photos/albums/:id/items | body `{file_ids}`（1–1000）：加入（已在的忽略，排最后）/ 移出；返回 `{changed}` |
| PUT | /photos/albums/:id/order | body `{file_ids}`：给出的排最前，其余保持相对顺序（204） |
| PUT | /photos/albums/:id/cover | body `{file_id}`，`null` 恢复为「第一张」 |
| POST / DELETE | /photos/favorites | body `{file_ids}`：收藏 / 取消；返回 `{changed}` |
| POST / DELETE | /photos/hidden | body `{file_ids}`：隐藏 / 取消隐藏；返回 `{changed}` |
| PUT | /folders/:id/hide-from-photos | body `{hidden: bool}`：资料夹开关，返回该资料夹（`hide_from_photos`） |
| GET | /photos/explore | 自动分类、机型、地点、资料夹的计数与封面（只含有照片的项） |
| GET | /photos/duplicates | 内容完全相同的照片分组（只读） |
| GET | /photos/largest | 占空间最大的照片（`limit` 默认 50，最大 200） |
| GET | /photos/count | 与 `GET /photos` 同样的筛选参数（忽略 `cursor`/`limit`），返回 `{total}`：满足条件的照片总数 |
| GET / PATCH | /me/photos-settings | Photos 设置：`{organize_by_month, folder_id, maps_provider}`；PATCH body `{organize_by_month?, maps_provider?}`（`maps_provider` 为 `google` / `amap` / `unset`，其它值 4xx 且不改） |
| POST | /files/batch-delete | body `{ids}`（1–1000）：批量移入回收站，返回 `{items:[{id, parent_id, trash_id}]}` |

**`GET /photos`（与 `/photos/timeline`）新增参数：** `camera`（机型名，如 `Canon EOS R5`）、`place`（如 `Paris, FR`）、
`category`（`on_this_day` / `screenshots` / `panoramas` / `animated` / `large`，其它值 400）、`favorite=true`、
`hidden=only`（「已隐藏」视图，其它值 400）、`album`（相册 id；手动相册按相册内位置升序、游标键是位置，
智能相册按保存的条件；给出 `album` 时其余筛选参数不生效）。条目新增 `favorite`、`camera`、`place`、
`gps`（`{latitude, longitude}`，只给照片主人）、`animated`；`camera`/`place`/`gps`/`animated` 由后台惰性读取，
刚上传时可能暂为空。资料夹条目（`FileResponse`）新增 `hide_from_photos`。

**`bbox=west,south,east,north`（R-099，地图视口）：** WGS-84 度，只返回本人 GPS 落在框内的照片（没有 GPS 的不在其中），
`west > east` 表示框跨过 180° 经线；排序与游标不变（`taken_at` 倒序）。`/photos/timeline`、`/photos/count` 同样接受。
不是四个有限数、经度不在 [-180,180]、纬度不在 [-90,90] 或 south > north → 400。给出 `album` 时与其它筛选一样不生效。

**语义（都有测试）：**
- 相册是虚拟的：加入不移动不复制文件，删除相册不删照片；照片进回收站时成员关系保留但查询里按
  `is_deleted = 0` 滤掉（相册数量、封面随之变化），还原后回到原来的位置，永久删除由外键级联清掉。
- 隐藏资料夹（`hide_from_photos = 1`，含全部子资料夹）里的图片不出现在**任何**照片视图
  （时间线、分类、收藏、相册、探索、重复、最大、封面），仍在文件视图里。个别隐藏的照片（`photo_hidden`）
  只出现在 `hidden=only` 视图与手动相册里。所有视图共用 `photo_service::photo_query`，规则只写一份。
- 智能相册：保存的筛选条件（`from`/`to`/`camera`/`place`/`category`/`folder`/`favorite`，至少一个），
  内容随照片自动变化；成员不能手动增删（400）。
- 重复照片：按 SHA-256 内容哈希找出（只算本人、可见的照片），组内拍摄时间最早的在前，组按可省空间排序。
  **服务端从不自动删除**；前端在用户确认后对要丢的照片调用已有的 `DELETE /files/:id`（进回收站，可还原）。
- 自动分类：On this day = 往年同月同日；Screenshots = 文件名含 screenshot / screen shot / 屏幕截图 / 截屏 / 截图，
  或没有机型的 PNG 且短边 ≥ 600、长宽比 1.3–2.5；Panoramas = 长宽比 ≥ 2.5；Animated = 多帧 GIF 或动画 WebP；
  Large = ≥ 10 MiB。机型名：EXIF 型号已含厂商名时只用型号，否则 `厂商 型号`。

**扩展元数据与地点：** 迁移 `…014_add_photo_collections.sql`（只追加）新增 `files.hide_from_photos`、
`camera_make/camera_model/gps_lat/gps_lon/place/is_animated/content_hash/extra_scanned`，以及表
`photo_favorites`、`photo_hidden`、`albums`、`album_items`（`position` 排序）。扩展元数据在上传后由后台任务读取
（同一时刻只读一张，阻塞线程里做；`tasks/photo_backfill.rs` 为旧图片分批补读，批间让出 CPU）。
地点由 `src/places/cities.tsv`（编译进程序的 GeoNames `cities15000`，CC BY 4.0，署名见 `src/places/NOTICE.md`）
在本机用最近邻算出（80 km 内），**坐标不经过网络**（测试：代理捕获服务进程的出站请求，其中没有坐标；
并断言地点查询与照片服务的源码里没有网络代码）。GeoNames 的城市表含大城市的区（如 `Paris 07 Palais-Bourbon`），
所以靠近市中心的照片可能显示为区名。

**实时与审计：** 相册、收藏、隐藏的变更推 SSE `photos.changed`，载荷 `{scope, album_id}`（`scope` 为
`albums` / `album` / `favorites` / `hidden`），只发给该账户的连接；资料夹开关另推 `files` `updated`。
审计事件：`album.create` / `album.update` / `album.delete` / `album.add` / `album.remove` / `album.reorder` /
`album.cover`（字段 `album_id`、`count`）、`photo.favorite` / `photo.unfavorite` / `photo.hide` / `photo.unhide`
（`count`）、`folder.hide_from_photos`（`file_id`、`hidden`）。

`GET /photos/explore` 响应：

```json
{ "data": {
  "categories": [ { "name": "screenshots", "count": 12, "cover_file_id": "…" } ],
  "cameras":    [ { "name": "Canon EOS R5", "count": 340, "cover_file_id": "…" } ],
  "places":     [ { "name": "Paris, FR", "count": 58, "cover_file_id": "…" } ],
  "folders":    [ { "folder_id": null, "path": "", "count": 9, "cover_file_id": "…" } ] } }
```

### 地点分组与地图（R-099）

| 方法 | 路径 | 认证 | 说明 |
|------|------|------|------|
| GET | /photos/places | JWT | 按国家 → 城市分组的照片数与封面；筛选参数与 `GET /photos` 相同 |
| GET | /photos/map | JWT | 有 GPS 的照片坐标（最多 20000 个，最新在前）；筛选参数与 `GET /photos` 相同，忽略 `cursor`/`limit` |
| GET | /maps/config | JWT | 已配置的地图服务商与其浏览器 Key（绝不含安全密钥） |
| GET | /maps/amap/service/{*path} | JWT | 高德安全代理：转发到 `https://restapi.amap.com/{path}` 并附加服务端的 `jscode` |

`GET /photos`（及 `/photos/timeline`、`/photos/count`、`/photos/places`、`/photos/map`）新增筛选：`country`
（两位大写国家代码，匹配该国所有城市，格式不对 400）与 `no_place=true`（只看没有地点的照片）。

**`GET /photos/places`** 响应（国家与城市都按照片数从多到少，同数按代码 / 名称；组内照片用
`GET /photos?country=FR`、`?place=Paris%2C%20FR`、`?no_place=true` 取，最新在前）：

```json
{ "data": {
  "countries": [ { "country": "FR", "count": 3, "cover_file_id": "…", "newest_taken_at": "2021-05-01T12:00:00Z",
                   "cities": [ { "name": "Paris", "place": "Paris, FR", "count": 2, "cover_file_id": "…", "newest_taken_at": "…" } ] } ],
  "no_location": { "count": 2, "cover_file_id": "…", "newest_taken_at": "…" },
  "pending": 0 } }
```

国家只有代码（GeoNames 数据集没有各语言国名），本地化名称由前端用 `Intl.DisplayNames` 生成。

**城市名的语言（R-104 d）：** 服务端没有「界面语言」设置（语言只存在浏览器里），所以 UI 在请求上带 `Accept-Language`
（它当前用的语言：`en`、`zh-Hans`、`zh-Hant`；按 q 值取第一个认识的标签，`zh-TW/HK/MO/Hant` 为繁體，其余 `zh` 为简体，
没有头或不认识为英文，与 UI 的 `detectLocale` 同一规则）。`GET /photos/places` 的城市 `name` 与照片条目的 `place_name`
（`GET /photos`、`/photos/duplicates`、`/photos/largest`）按它给出城市名；`place`（`Paris, FR`）永远是英文键，用来筛选
（`?place=`）。数据里没有该语言名称的城市退回英文名。数据：`src/places/cities.tsv` 第 5、6 列为简体 / 繁體名，来自 GeoNames
`alternateNamesV2`（CC BY 4.0，与城市表同一许可，署名见 `NOTICE.md`）；缺繁體名时由简体名经 OpenCC（Apache-2.0）转换，
全部由一次性脚本 `scripts/build_cities.py` 生成，OpenCC 不进程序也不是依赖。`GET /photos/explore` 的 `places[].name`
是筛选值，不本地化。

**地图服务商的选择（R-104 e）：** 每个账户一个选择，存在 `users.maps_provider`（迁移 `…022_add_maps_provider.sql`，
只追加；NULL = `unset`），换设备、换语言都一样。读写走 `GET / PATCH /me/photos-settings` 的 `maps_provider`
（`google` / `amap` / `unset`）。`GET /maps/config` 另给 `choice`（同一个值）与 `effective_provider`（UI 实际该用的 id）：
选择的服务商已配置就用它；否则两家都配置时默认 `google`，请求的 `Accept-Language` 为简体中文时默认 `amap`（繁體仍是 `google`，
高德的标注在繁體界面里保持简体）；只配置一家则是那一家（选了没配置的那家被忽略）；都没配置为 `null`。
读写都按调用者本人的 `users` 行，不接受别人的 id，所以账户之间互不影响。
「无地点」= `place` 为空：没有 GPS、GPS 附近 80 km 内没有城市（海上、荒野），或扩展元数据还没读到（`pending > 0`）；
没有这样的照片时 `no_location` 为 null。

**`GET /photos/map`** 响应：`{"data": {"points": [{"id", "gps": Gps, "taken_at"}], "truncated": false}}`。
只含本人、未进回收站、可见（不在隐藏资料夹、未个别隐藏）的图片，与时间线共用 `photo_service::photo_query`。

**坐标系（WGS-84 与 GCJ-02）：** EXIF 是 WGS-84，存库与 `latitude`/`longitude` 都是 WGS-84。中国大陆的高德地图与谷歌地图的
**道路**底图使用 GCJ-02（偏移约 300–700 米），直接打点会错位；谷歌**卫星**图与大陆以外的地图不偏移。所以每个 `gps`
（`PhotoItem.gps` 与地图点）还带 `gcj02_latitude` / `gcj02_longitude`：只有大陆境内的点才有值，为 null 表示 GCJ-02 与
WGS-84 相同。前端的规则：高德、谷歌道路图用 `gcj02_* ?? WGS-84`，谷歌卫星图用 WGS-84。转换在 `places/gcj02.rs`
（公开的标准近似公式，纯计算）；粗矩形还盖住日本西部、台湾、港澳，所以再用离线地点排除：已知附近城市不属于 `CN` 就不偏移。
测试：北京天安门偏移约 +0.0013° 纬度、+0.0061° 经度，巴黎 / 东京 / 大阪 / 台北 / 香港不偏移。

**地图配置（可选）：** 浏览器 Key 与其它设置一样读自进程环境（主 `.env`，R-115；安装版是 `/opt/cloud_home/.env`），
未配置或空白值都当没有，服务照常启动。不再读 `~/.config/cloud_home/` 下的任何文件：

| 键 | 含义 |
|----|------|
| `MAPS_GOOGLE_API_KEY` | Google Maps JavaScript API 浏览器 Key（交给浏览器，须在 Google 控制台限制 HTTP 引荐来源） |
| `MAPS_GOOGLE_MAP_ID` | 可选，Google 地图 ID（高级标记） |
| `MAPS_AMAP_KEY` | 高德 JS API 2.0 浏览器 Key（交给浏览器） |
| `MAPS_AMAP_SECURITY_CODE` | 高德安全密钥（jscode）。**只在服务端**，不出现在任何响应与日志里 |

`GET /maps/config` → `{"data": {"providers": [{"id": "google", "api_key", "map_id"}, {"id": "amap", "api_key", "service_path": "/api/v1/maps/amap/service"}], "choice": "unset", "effective_provider": "google"}}`；
没配置的服务商不出现，数组为空时前端不显示地图。高德需要 Key 与安全密钥**都有**才算配置好。
前端加载高德前设置 `window._AMapSecurityConfig = { serviceHost: location.origin + service_path }`，
高德的 Web 服务请求（地理编码、搜索等）就走本服务的代理，由代理附加 `jscode`（浏览器自带的 `jscode` 会被丢弃）。
代理只访问固定上游 `restapi.amap.com`，路径各段只允许 `[A-Za-z0-9._-]`（`..`、编码、空段 → 400），需要登录，
未配置高德 → 404，上游不可用 → 502，响应不缓存。

**隐私（所有者决定，2026-12-09，是 R-078「坐标不出本机」的有意例外）：** 服务端从不把坐标发给任何第三方——本服务的出站请求里
只有代理转发的、浏览器自己带来的高德 Web 服务请求；底图瓦片由查看者的浏览器直接向所选服务商加载，图钉由浏览器本地摆放。
坐标只返回给照片的主人（隔离测试：另一账户的 `/photos/map`、`/photos/places` 里没有它们）。

`GET /photos/duplicates` 响应：`{"data": {"groups": [ {"size_bytes", "wasted_bytes", "items": [PhotoItem…]} ]}}`（最多 200 组）。

**补充（R-078 缺口，设计稿 `design/collections-spec.md` 第 13 节）：**
- **相册字段**：`GET /photos/albums`（与 `/photos/albums/:id`）每个相册已含 `item_count`（可见照片数，不含回收站与
  隐藏资料夹）、`cover_file_id`（解析后的封面）、`filter`（智能相册的筛选条件，手动相册为 `null`）、`kind`
  （`album` / `smart`）。照片条目新增 `hidden`（个别隐藏；只会在 `hidden=only` 视图与手动相册里为 `true`），
  与已有的 `favorite` 一起让照片墙画角标。
- **总数**：`GET /photos/count?…` → `{"data": {"total": 58}}`，参数、400/404 规则与 `GET /photos` 完全一致
  （共用 `photo_service::photo_query`），所以智能相册预览与分类页的总数与列表同源。
- **探索页扫描标志**：`GET /photos/explore` 新增 `pending`：本人还没读扩展元数据的图片张数（含回收站里的，
  后台回填也读它们）；大于 0 时机型与地点仍在陆续补全，归零后不再变。
- **Photos 设置**：`GET /me/photos-settings` → `{organize_by_month: bool（默认 false）, folder_id: string|null, maps_provider}`
  （`maps_provider` 见「地图服务商的选择」）；
  `folder_id` 是该账户云盘**根目录**下名为 `Photos` 的未删除资料夹（别人的、子目录里的不算），还没有则为 `null`
  （第一次在 Photos 上传时由前端创建）。`PATCH` 保存开关并返回最新设置，body 为空对象则不改。
  开关存在 `users.photos_organize_by_month`（迁移 `…015_add_photos_upload_settings.sql`，只追加）；
  上传本身仍走 `POST /folders` + `POST /files/upload`，后端不替前端建 `YYYY/MM` 子资料夹。审计 `photos.settings`。
- **批量移入回收站**：`POST /files/batch-delete {ids}`（1–1000，重复 id 只算一次）。先逐个校验归属，任何一个不存在
  或不属于调用者则整批 `404`、什么都不改；通过后在一个事务里写入，要么全部进回收站要么一个都没进。
  列表里同时有资料夹和它的子孙时，子孙随资料夹走、不另建记录。响应 `{"data": {"items": [{"id", "parent_id",
  "trash_id"}]}}`，前端撤销就对每个 `trash_id` 调 `POST /trash/:id/restore`。推一条 `files` `deleted` 事件
  （`parent_ids` 为受影响的目录，`file` 为 `null`）；审计 `file.batch_delete`。`DELETE /files/:id` 与它走同一个函数。

**已决定（设计稿第 13、14 节的剩余项）：**
- 缺口 5「继承的隐藏状态 `hidden_by`」：不做。设计稿的界面从面包屑路径推出，没有调用方需要它。
- 缺口 7「相册列表可拖动排序」：不做。设计稿明确相册列表按最近创建在前、不可排序，只有相册内排序（已有 `PUT …/order`）。
- 缺口 8「地点本地化名称」：不做。需要数据集的备用名称列；界面继续显示 `City, CC`。
- 开放问题 1：Hidden 不加 PIN，不是锁。2：重复组仍按拍摄时间最早的在前；每项带 `folder_path`，前端可据此偏向 Photos 文件夹里的那份。
  3：中文地名不做（同缺口 8）。4：智能相册不含个别隐藏的照片（现状不变）。

### 字幕（R-076）

`GET /files/:id/subtitles` 列出与视频 `:id` 同资料夹、同主名（忽略大小写）的字幕文件：
`Trip.srt`、`Trip.zh-CN.srt`、`trip.vtt` 都属于 `Trip.mp4`；主名与扩展名之间可有一段语言标记
（字母数字、`-`、`_`，最长 16），`_` 视同 `-`。别的资料夹里的同名文件、回收站里的文件不算。

```json
{ "data": { "items": [
  { "id": "…", "name": "Trip.zh-CN.srt", "lang": "zh-CN", "format": "srt" },
  { "id": "…", "name": "Trip.vtt", "lang": null, "format": "vtt" } ] } }
```

`GET /files/:id/subtitles/:sid` 返回其中一条，`Content-Type: text/vtt; charset=utf-8`：SRT 即时转换为 WebVTT
（补 `WEBVTT` 头、时间戳逗号改点、统一换行、去 BOM），VTT 只统一换行。`sid` 必须出现在该视频的字幕列表里，
否则 404（所以不能借它读别人的文件，也不能读同账户里不相干的文件）。非 UTF-8 编码（如 GBK）按有损方式读取；
超过 5 MiB 返回 413。`:id` 是资料夹返回 400。播放器用 `<track src=… kind="subtitles" srclang=lang>`，
带 Cookie 同源请求即可。

**分享页也有字幕（已决定：分享视频连带它的同主名字幕）。** 收件人用
`GET /shares/received/:id/files/:file_id/subtitles` 与 `…/subtitles/:sid`，公开分享页用
`GET /public/shares/:token/subtitles` 与 `…/subtitles/:sid`；响应与上面完全相同。字幕仍按「分享者名下、同资料夹、
同主名」选出，`sid` 必须在列表里，所以分享一个视频不会泄露同资料夹别的文件（别的视频的字幕、不相干的文件都是 404）；
唯一多出来的是该视频自己的同主名 `.srt` / `.vtt`。
被分享的是资料夹时，用 `…/files/:file_id/subtitles` 指向其中的视频（公开链接与收件人都一样）。

### 媒体封面与标签（R-076）

**ffmpeg 是可选的外部程序**（审批 A-007）：只作为子进程调用，不链接、不随程序打包。启动时侦测一次，顺序：
`FFMPEG_PATH` → `PATH` → `/opt/homebrew/bin` → `/usr/local/bin` → `/usr/bin` → `{UPDATE_ROOT}/ffmpeg/ffmpeg`
（程序自己下载的那份，`source` 为 `downloaded`；与 system 各探测一份、互不替代，见「转码」）。每个候选先用 `-version` 确认自报为 ffmpeg，再用
`-decoders`、`-encoders`、`-muxers` 探测能力。找不到就当它不存在：视频没有封面，其余功能不受影响，不报错。
许可证类别取自 `-version` 的 configuration 行（`LGPL` / `GPL` / `non-free`）。

`GET /media/capabilities`（任何登录用户）：

```json
{ "data": {
  "ffmpeg": { "source": "system", "version": "8.1.1", "license": "GPL", "message": "Using the ffmpeg installed on this computer." },
  "formats": [ { "id": "h264", "name": "H.264 video", "can_read": true, "can_write": true, "note": "ffmpeg can read and write H.264 video." }, … ],
  "features": [ { "id": "video_posters", "available": true, "message": "Videos get a poster frame and a duration." },
                { "id": "audio_covers", "available": true, "message": "…" },
                { "id": "transcode_h264", "available": false, "message": "Conversion is off. The owner can turn it on with TRANSCODE_ENABLED=true." } ],
  "transcode_enabled": false,
  "install": { "available": true, "phase": "idle", "version": "9.1", "license": "GPL-3.0-or-later (…)", "publisher": "…",
               "size_bytes": 28623086, "last_error": null, "message": "A full ffmpeg can be installed. …" } } }
```

`source` 是 `system`、`downloaded` 或 `none`（`none` 时 `version`、`license` 为 null）。`formats` 固定含
`h264`、`hevc`、`aac`、`mp3`、`mjpeg`（读 / 写）与 `hls`、`fmp4`（只有写；读为 null）。`note` / `message` 是给人看的
英文大白话，前端可直接显示，也可按 `id` 自行翻译。`formats` 与 `ffmpeg` 描述 system 那份（没有 system 时是 downloaded）。
`transcode_h264.available` = 总开关 `transcode_enabled`（`TRANSCODE_ENABLED`）打开，**且** system 或 downloaded 任意一份
有 H.264 编码器、AAC 编码器与 MP4 输出。`install` 是「安装完整版 ffmpeg」的状态：`available` 为 false 表示这个发布目标
没有可信的固定构建（前端不显示安装按钮）；`phase` 为 `idle` / `downloading` / `verifying` / `testing` / `failed`
（失败时 `last_error` 写原因）；非所有者只读它，显示「请联系所有者」。

`GET /files/:id/media` 返回 `{ kind: "video"|"audio", duration_seconds, width, height, title, artist, album, has_poster }`
（读不出来的字段为 null）；`GET /files/:id/poster` 返回 JPEG（最长边 640 px，只缩小不放大），`has_poster` 为 false
时 404。不是音频 / 视频（按 MIME）返回 400，文件不存在或不是本人的 404。收件人用
`/shares/received/:id/files/:file_id/media|poster`（按分享者名下读取并缓存），公开分享页用
`/public/shares/:token/media|poster`（过期 410）。

- **视频**：`ffmpeg -i` 读时长与画面尺寸，再在 10% 处（最多第 10 秒）抽一帧缩成 JPEG。ffmpeg 起不来或没有
  ffmpeg 时返回「没有封面」并**不缓存**（装上 ffmpeg 后自然补上）；ffmpeg 能跑却读不出来（损坏、超时）则缓存「没有」。
- **音频**：用纯 Rust 的 `lofty`（MIT/Apache-2.0）读标题、艺人、专辑、时长与内嵌封面，**不需要 ffmpeg**。
- **缓存**：`{data_root}/users/{owner}/.media/{file_id}.json`（信息）与 `.jpg`（封面），先封面后 JSON，经临时文件改名；
  **永不重算**；彻底删除文件时一并删除。缓存在文件所有者自己的目录下，所以账户隔离与文件本身一致。
- **有界 CPU**：全局同时最多 2 个任务（排队的请求在拿到名额后先看缓存，不重复计算），ffmpeg 单线程、30 秒超时、
  封面输出上限 8 MiB。
- **安全**：ffmpeg 的参数里只有服务端生成的物理路径；输入限定 `-protocol_whitelist file` 与
  `-format_whitelist`（普通媒体封装，不含 HLS / concat 等会按文件内容去打开别的路径或网址的格式），
  `-nostdin`，用户上传的任意文件因此不能借 ffmpeg 读服务器上的别的文件或访问网络。
- **钉住的下载**：`packaging/ffmpeg-pins.json` 记录每个发布目标可下载的 ffmpeg 构建（主地址 `url` 与备用 `mirrors`、版本、
  许可证、最低系统、整包 `sha256`、压缩包里的 `member` 与它的 `member_sha256`）；没有可信构建的目标写在 `unpinned` 里。
  这份清单编进程序，并被 `scripts/make_manifest.py` 复制进验签的 `manifest.json`（`ffmpeg_pins`，供审计与定时检查）。

### ffmpeg 安装（R-076d，审批 A-007）

`POST /admin/media/ffmpeg/install`：**只有所有者**——与 `PUT /update/settings` 同一道 `AdminGuard`（`X-Admin-Password` + 本机 / 内网
来源；登录令牌不够）。不涉及用户数据，因此不涉及账户隔离。成功受理返回 202 与最新的能力报告，安装在后台进行：

1. 依次从 `url`、`mirrors` 下载（流式、边收边算 sha256、大小必须等于 `size_bytes`、两个数据块之间最多停 60 秒），
   整包 `sha256` 对不上就丢掉换下一个地址；
2. 只从压缩包里解出 `member` 这一个文件（`.zip` 与 `.tar.xz`，不信任归档里的路径），再核对 `member_sha256`；
3. 自检：`-version`、能力探测（要有 H.264 与 AAC 编码器和 MP4 输出）、一秒钟的真实转码；
4. 通过才放到 `{UPDATE_ROOT}/ffmpeg/ffmpeg`（在 `versions/` 之外，更新不会冲掉它），随即刷新能力报告，**不用重启**。
   任何一步失败都删光下载的内容，`phase` 变 `failed`、`last_error` 写原因，可以重试。不需要 root。

错误（409，`error.code`）：`FFMPEG_INSTALL_UNAVAILABLE`（这个发布目标没有可信构建）、`FFMPEG_INSTALL_IN_PROGRESS`、
`FFMPEG_ALREADY_INSTALLED`。审计事件 `admin.media.ffmpeg_install`（`accepted` / `success` / `failure`）。

**谁用哪份 ffmpeg**：system（用户自己装的）优先，能处理的文件**永远**用它；downloaded 只在没有 system、或 system 缺这个文件需要的
解码器 / 编码器时才用，按文件从能力探测结果里挑（`Tools::pick`）。封面与时长用 system，没有 system 才用 downloaded。

### 转码（R-076d）

**默认关闭**：`TRANSCODE_ENABLED=true` 才开。目标是把浏览器放不了的视频（MKV、AVI、HEVC……）转成 H.264/AAC 的**分段 MP4**
（`-movflags +frag_keyframe+empty_moov+default_base_moof`），转完整个文件后用 Range 播放（可拖动进度条）。

- `GET /files/:id/transcode` → `{ state, progress, code, message }`。`state`：`unavailable`（`code` = `TRANSCODE_DISABLED` /
  `TRANSCODE_NO_FFMPEG`）、`idle`（可以转，还没开始）、`queued`、`running`（`progress` 0..1，时长未知为 null）、`ready`、
  `failed`（`code` = `TRANSCODE_FAILED`，`message` 写原因）。便宜：不运行 ffmpeg。
- `POST /files/:id/transcode`（202，幂等）：开始转；已经好了 / 排队 / 运行中直接返回当前状态；`failed` 时重试。
  409 错误码：`TRANSCODE_DISABLED`、`TRANSCODE_NO_FFMPEG`、`TRANSCODE_CODEC_MISSING`（所有 ffmpeg 都缺这个文件需要的解码器或编码器；
  `message` 说明是什么编码，并提示所有者可以在设置里安装完整版）、`TRANSCODE_BUSY`（运行中加排队已满）。不是视频 400，没有画面 400。
- `GET /files/:id/transcode/stream`：`video/mp4`，200 或 206；还没好 409 `TRANSCODE_NOT_READY`。
- 收件人：`/shares/received/:id/files/:file_id/transcode`（GET、POST）与 `…/transcode/stream`；公开分享页：
  `/public/shares/:token/transcode`（GET、POST）与 `…/transcode/stream`（过期 410）。
  转出的结果缓存在**文件所有者**名下。
- **按文件定计划**：`ffmpeg -i` 读出第一条视频流与音频流的编码。H.264 8 位（`yuv420p`）的视频、AAC 音频**直接复制**，
  所以 MKV 里装 H.264/AAC 的常见情形只是秒级的换封装；其余才重编码（视频 libx264 `-preset veryfast -crf 23`，没有 libx264
  时用别的 H.264 编码器；最高 1080 行，不放大；音频 AAC 160 kb/s 立体声）。只取第一条视频与第一条音轨，去掉字幕与数据流。
  然后从 system、downloaded 里挑第一份能满足（需要的解码器 + 编码器 + MP4 输出）的。
- **缓存**：`{data_root}/users/{owner}/.media/{file_id}.mp4`，转的过程中写 `.mp4.part`，完成才改名；永不重算；
  彻底删除文件时一并删除。
- **有界**：同时最多 `TRANSCODE_MAX_JOBS`（默认 1，1–4）个 ffmpeg，排队最多再 8 个；ffmpeg 2 线程；180 秒没有任何进度输出就当卡死并终止。
  任务表在内存里，重启后未完成的任务不保留（`.part` 在下次转码时被覆盖）。
- **安全**：与封面相同的输入参数（`-protocol_whitelist file`、`-format_whitelist`、`-nostdin`）；进度走 `-progress pipe:1`。
- **账户隔离**：源文件、缓存路径、任务表的键都带文件所有者 id；调用方先证明请求者能看这个文件（自己的 `get_owned`、
  收件人的 `resolve_received`、公开分享的 `resolve_viewable`）。审计事件 `media.transcode`（`accepted`）。

### 搜索

| 方法 | 路径 | 认证 | 说明 |
|------|------|------|------|
| GET | /search | JWT | 按关键字搜索当前用户的文件和资料夹名称 |

**Query 参数：**

| 参数 | 类型 | 必须 | 说明 |
|------|------|------|------|
| `q` | string | 是 | 搜索关键字（最少 1 字符，最多 100 字符） |
| `type` | string | 否 | `file` \| `folder`，不填返回两者 |
| `page` | int | 否 | 默认 1 |
| `per_page` | int | 否 | 默认 50，最大 200 |

**实现方式：** SQLite `LIKE` 模糊匹配：

```sql
SELECT * FROM files
WHERE owner_id = ?
  AND is_deleted = 0
  AND name LIKE '%' || ? || '%'
  AND (file_type = ? OR ? IS NULL)
ORDER BY name ASC
LIMIT ? OFFSET ?
```

**成功响应 `200 OK`：**
```json
{
  "data": {
    "query": "photo",
    "items": [
      {
        "id": "...",
        "name": "photo.jpg",
        "file_type": "file",
        "size_bytes": 2048576,
        "mime_type": "image/jpeg",
        "parent_id": "...",
        "parent_path": "Documents/2025",
        "created_at": "2025-01-01T00:00:00Z",
        "updated_at": "2025-01-01T00:00:00Z"
      }
    ],
    "pagination": { "page": 1, "per_page": 50, "total": 3 }
  }
}
```

> `parent_path` 由服务端用 CTE 递归查询拼出，让前端可直接显示文件所在位置。

### 回收站

| 方法 | 路径 | 认证 | 说明 |
|------|------|------|------|
| GET    | /trash              | JWT | 列出回收站内容（含 expires_at、资料夹 `color`，恢复后不变；`original_folder` 为原所在资料夹名，原在根目录 "Files" 或该资料夹已不存在、含它自己也在回收站里时为 null） |
| POST   | /trash/:id/restore  | JWT | 恢复文件（原目录已删则恢复到根目录） |
| DELETE | /trash/:id          | JWT | 立即永久删除单个文件 |
| DELETE | /trash              | JWT | 清空回收站，返回删除数量和释放空间 |

**归属规则：** 有自己回收站记录的项目，连同其下的一切，只属于那条记录（记录可层层嵌套）。
- 删除资料夹（含批量删除、删除账户）不碰里面早已在回收站的项目，它们的到期时间不变。进出回收站都不改 `updated_at`。
- 还原资料夹（含还原账户）只带回随它一起删除的东西。
- 永久删除、清空回收站、到期清理只抹掉属于该记录的部分；里面有自己记录的项目保留，原资料夹没了就还原到根目录。
- 物理删除只针对 `is_deleted = 1` 的行，活着的文件绝不抹掉。
- 迁移 `…030_drop_stale_trash_rows.sql` 清掉旧版本留下的指向活项目的记录，并把挂在回收站资料夹下的活项目移到根目录；迁移在启动时先于清理任务执行。

### 文件分享

| 方法 | 路径 | 认证 | 说明 |
|------|------|------|------|
| POST   | /shares          | JWT | 创建分享（body: `{ "file_id", "expires_at", "recipient_ids" }`）。`recipient_ids` 省略或为空 = 公开链接；非空 = 站内定向分享（见下） |
| GET    | /shares          | JWT | 列出自己创建的所有分享；每条带 `recipients: [{id, display_name}]`，定向分享的 `token`/`url` 为 null |
| PATCH  | /shares/:id      | JWT | 整组替换定向分享的收件人（body: `{ "recipient_ids": [...] }`，不能为空，也不能用于公开链接）；新增者收 SSE `share.received`，移除者收 `share.revoked` |
| DELETE | /shares/:id      | JWT | 撤销分享（设 is_active=0）；收件人收 SSE `share.revoked`，其列表立即不再包含它 |
| GET    | /shares/received | JWT | 分享给我的项目，最新在前；已撤销、已过期、文件已入回收站的不返回。每项：`id`, `file_id`, `name`, `file_type`, `mime_type`, `size_bytes`, `color`（恒为 null：分享不外露所有者的资料夹颜色）, `child_count`（仅资料夹）, `owner {id, display_name}`, `created_at`, `expires_at`, `seen_at`（null = 未读） |
| POST   | /shares/:id/seen | JWT | 收件人标记已读，`seen_at` 只记第一次；非收件人 404 |
| GET    | /shares/received/:id/files?parent_id= | JWT | 浏览被分享的资料夹（省略 `parent_id`）或其子资料夹，只读；响应见「共享资料夹」 |
| GET    | /shares/received/:id/files/:file_id            | JWT | 被分享项目或其后代的元数据 |
| GET    | /shares/received/:id/files/:file_id/raw        | JWT | 内联预览/播放，支持 Range |
| GET    | /shares/received/:id/files/:file_id/thumbnail  | JWT | 图片缩略图 |
| GET    | /shares/received/:id/files/:file_id/media      | JWT | 音频 / 视频的时长、标签、是否有封面 |
| GET    | /shares/received/:id/files/:file_id/poster     | JWT | 封面 JPEG |
| GET    | /shares/received/:id/files/:file_id/subtitles  | JWT | 视频旁边的字幕列表（见「字幕」） |
| GET    | /shares/received/:id/files/:file_id/subtitles/:sid | JWT | 以 WebVTT 返回其中一条字幕 |
| GET    | /shares/received/:id/files/:file_id/download   | JWT | 强制另存，支持 Range；资料夹打包成 ZIP 或 tar.gz（`?format=`，见「共享资料夹」） |
| GET    | /users/directory | JWT | 人员目录：除自己外已批准、启用账户的 `id` + `display_name`，不含邮箱/手机/管理员标记 |

**站内定向分享（R-071）：** 表 `share_recipients(share_id, user_id, created_at, seen_at)`（主键 `(share_id, user_id)`，随分享或用户删除级联），迁移 `20240101000010_add_share_recipients.sql`。有收件人行的分享只能由这些账户凭登录会话访问：`/public/shares/:token` 对它一律 404（`resolve_public` 排除有收件人的分享；数据库里仍有随机 token，但从不返回）。创建时每个 `recipient_ids` 必须是已批准、启用、未删除且不是分享者本人的账户，任一不合格整体 `400`（不透露是哪一个）。

收件人访问是只读的，且由 `share_service::resolve_received` 统一把关：调用者必须是该分享的收件人、分享 `is_active`、未过期，且请求的 `file_id` 是被分享项目本身或其未删除的后代（沿分享者名下的父链向上必须经过被分享项目）。任何一项不满足一律 `404`（不区分「不存在」与「无权」）。物理文件按分享者的目录读取。

SSE（`GET /events/stream`）新增 `share.received` 与 `share.revoked` 事件，载荷 `{ "share_id": "..." }`，只发给对应收件人的连接。未读红点由 `GET /shares/received` 的 `seen_at` 得出。

### 公开访问（无需认证）

| 方法 | 路径 | 认证 | 说明 |
|------|------|------|------|
| GET | /public/shares/:token           | 无 | 查看分享文件信息（含 `file_id`、`shared_by` 用户名；`color` 恒为 null，不外露所有者的资料夹颜色） |
| GET | /public/shares/:token/download  | 无 | 流式下载分享文件（资料夹打包成 ZIP 或 tar.gz，`?format=`），每次下载 +1 access_count（`HEAD` 不计） |
| GET | /public/shares/:token/media     | 无 | 音频 / 视频的时长、标签、是否有封面 |
| GET | /public/shares/:token/poster    | 无 | 封面 JPEG，没有封面 404 |
| GET | /public/shares/:token/subtitles | 无 | 被分享视频的同主名字幕列表 |
| GET | /public/shares/:token/subtitles/:sid | 无 | 以 WebVTT 返回其中一条字幕 |

| GET | /public/shares/:token/files?parent_id= | 无 | 浏览被分享的资料夹（见「共享资料夹」） |
| GET / HEAD | /public/shares/:token/files/:file_id/download | 无 | 分享范围内的文件（支持 Range）或资料夹（`?format=zip\|tar.gz`） |
| GET | /public/shares/:token/files/:file_id/media、poster、subtitles、subtitles/:sid、transcode/stream | 无 | 同上面对应的端点，对象是分享范围内的 `file_id` |
| GET / POST | /public/shares/:token/files/:file_id/transcode | 无 | 转码状态 / 开始转码 |
| GET | /public/shares/:token/files/:file_id/thumbnail?size= | 无 | 分享范围内图片的小图（见下） |

`file_id` 等于被分享项目本身时也有效。错误码：`404 NOT_FOUND`（令牌无效、已停止，或目标不在分享范围内）、
`410 GONE`（已过期）、`429 ARCHIVE_BUSY`（打包下载名额已满）、`429 THUMBNAIL_BUSY`（等着生成的小图太多）。

**公开链接的小图（缩略图条，R-123）：** 只有带 `file_id` 的这一个端点，边界同上。返回 JPEG，`size` 只能是
64 / 128 / 256（默认 256），其他值、非图片、解不开或超过 2 亿像素的图片 → 400。响应头
`Cache-Control: private, max-age=3600`（停止分享后访客浏览器里的图最多再留 1 小时）。不增加 `access_count`，不逐张记审计。
全机同时最多为公开链接生成 2 张；其余未命中缓存的请求排队，正在生成加排队满 200 个 → `429 THUMBNAIL_BUSY` +
`Retry-After: 5`。命中缓存的请求不排队。本人与收件人的缩略图不受限。

### 共享资料夹（R-123）

公开链接与收件人看到同一套只读视图，内容实时：分享之后加进资料夹的文件自动出现。

`GET …/files?parent_id=`（`/public/shares/:token/files` 或 `/shares/received/:id/files`）返回：

```json
{ "data": {
  "items": [ /* FileResponse，color 恒为 null */ ],
  "path": [ { "id": "被分享的资料夹", "name": "Trip" }, { "id": "…", "name": "Day1" } ],
  "file_count": 12, "total_bytes": 345678 } }
```

`path` 从被分享的资料夹到当前资料夹；`file_count` / `total_bytes` 是当前资料夹下（递归、不含回收站）全部文件。
`parent_id` 省略即被分享的资料夹本身；不是资料夹 → 400。

**边界**（`share_service` 里一处实现）：只有被分享项目及其未删除的后代可达，沿分享者名下的父链向上核对；
父资料夹、同级项目、别的账户、回收站里的项目、不存在的 id 一律 404。被分享项目本身的 `parent_id` 恒为 null
（`GET /shares/received/:id/files/:file_id` 也一样），不外露所有者的目录结构。

**全部下载**：对资料夹调用 `download`（`/public/shares/:token/download`、`…/files/:file_id/download`、
`/shares/received/:id/files/:file_id/download`）返回流式归档：`?format=zip`（默认，`application/zip`）或
`?format=tar.gz`（`application/gzip`），`filename*=UTF-8''<资料夹名>.zip|.tar.gz`，不含回收站里的项目，
不支持 Range；`format` 是别的值 → `400 BAD_REQUEST`（单个文件带 `format=zip|tar.gz` 没有作用）；资料夹里没有文件 → 400。`HEAD` 做同样的检查（分享有效、在范围内、非空、名额）并回响应头，
不打包、不占名额，前端用它预检。

- **名额**：公开链接的打包（两种格式共用）全机同时最多 2 个（遍历资料夹之前占用），超出 → `429 ARCHIVE_BUSY` + `Retry-After: 30`。
  完成、失败、客户端断开时归还；客户端 60 秒不读（一个字节都写不出去）则中止。收件人已登录，不限。
- **中途失败**（磁盘上缺文件、I/O 错误、超时中止）：响应体以错误结束（分块传输没有结束标记），浏览器报下载失败。
  `POST /files/download` 走同一实现。
- **ZIP 格式**：总量放得进经典 ZIP（4 GiB、65535 项以内）时不压缩（`Stored`）、不用 zip64，系统自带解压工具都能打开；
  超过时用 zip64 + Deflate（`unzip`、`bsdtar` 可解，macOS `ditto` 读不了，见 `archive_service`）。
- **tar.gz**：gzip 用最快一档（照片、音视频本来就压不小），公开链接最多同时占 2 个核。

---

## 外接硬盘侦测方案（跨平台）

**文件：** `src/drive/detector.rs`

开发环境为 macOS，生产部署为 Ubuntu 24。使用 `#[cfg(target_os)]` 条件编译实现两套扫描逻辑，对外暴露统一接口 `DriveDetector::scan()` 和 `DriveDetector::watch_path()`。

### macOS 策略

| 项目 | 说明 |
|------|------|
| 扫描根目录 | `/Volumes/` |
| 挂载验证 | `libc::statfs` 检查 `f_flags & MNT_LOCAL` |
| 排除系统卷 | 名称含 `Macintosh HD`、`Recovery`、`Preboot`、`VM`、`Update` |
| 实时监控 | `notify::RecommendedWatcher`（FSEvents）监控 `/Volumes/` |

### Linux（Ubuntu 24）策略

| 项目 | 说明 |
|------|------|
| 扫描根目录 | `/media/` 和 `/run/media/`（udisks2 自动挂载位置） |
| 挂载验证 | 解析 `/proc/mounts`（解析与 IO 分离，`src/drive/linux_mounts.rs`），只认 `/media`、`/run/media` 之下 1–2 层的挂载点 |
| 直接接受的文件系统类型 | `vfat`、`ntfs`、`ntfs3`（内核 NTFS 驱动）、`exfat`、`ext4`、`btrfs`、`xfs` |
| 需确认的 FUSE 类型 | `fuseblk`、`fuse.exfat`、`exfat-fuse`：设备必须是 `/dev/` 块设备，且读得到首扇区时偏移 3 处为 `NTFS    ` / `EXFAT   `；服务用户读不了设备时改看 `/run/udev/data/b<主>:<次>` 的 `ID_FS_TYPE=ntfs|exfat`；都无法确认则拒绝。其余 FUSE（sshfs、rclone、gvfs 等）一律拒绝 |
| 可用性校验 | 通过上述判定的挂载点还要对服务用户 `access(R|W|X)` 通过；看得见但用不了的挂载点、读不了的 `/media/<user>` 等目录，记 `error` 日志（失败路径 + OS 错误 + 指向 wiki Installation 页 “Prepare the external drive” 一节），不再静默跳过 |
| 实时监控 | `notify::RecommendedWatcher`（inotify）监控 `/media/` 和 `/run/media/` |

### 共同行为

- `DriveManager` 持有 `Arc<RwLock<Option<PathBuf>>>`，卸载时设为 None
- 运行中硬盘不可用时，`/api/v1` 下除 `GET /health` 以外的接口一律返回 `503 DRIVE_UNAVAILABLE`（数据库在盘上，读也做不了）；`/health` 照常 200，页面照常提供。监控发现之前（最多 5 秒）出错的请求，只要数据目录确实不在，也答 503 而不是 500。带有效签名令牌的请求先读完请求体再答，上传方能读到这个 503。
- **数据库日志模式（B-024）：** `journal_mode=PERSIST` + `synchronous=FULL`，不用 WAL：WAL 的 `-shm` 要内存映射，拔盘会让进程收到 SIGBUS 退出。旧版本留下的 WAL 库在打开时就地转换（此时不能有别的进程开着它，否则启动报 `database is locked` 退出）；回滚到旧版本时它再转回 WAL。盘上多一个常驻的 `cloud_home.db-journal`，写满的盘上也有地方写日志，仍能删文件腾空间。
- **插回同一块盘不用重启：** 连接池取用空闲连接前先读一次库文件，读不了的（拔盘前打开的旧句柄）丢掉重开。要求插回后挂载路径不变（macOS 上变成「名字 1」的不会认）。
- 多个外接硬盘同时挂载时，优先使用含 `.cloud_home_marker` 的硬盘
- **启动选盘**（`src/drive/select.rs`）：
  - 开发（`UPDATE_ROOT/current` 不是符号链接）：侦测不到时用 `DEV_DRIVE_PATH`，再不行用 `./dev_drive`（仅开发）。
  - 一体机（`UPDATE_ROOT/current` 是符号链接）：**绝不**回退到 `DEV_DRIVE_PATH` 或 `./dev_drive`。进程等待硬盘：每 5 秒重扫，每 30 秒最多一条 `warn`（首条立即输出，附带每个不可用硬盘的 `error`）；等待期间在 `SERVER_HOST:SERVER_PORT` 上由一个极小监听器应答：`/api` 与 `/api/*`（含 `/api/v1/health`）回 `503 DRIVE_UNAVAILABLE`（统一错误信封），页面与静态资源请求与正常运行时一样给内嵌 Web UI（同一处理函数、缓存头与回退规则，见「Web UI 的提供」），响应都带 `Connection: close`，硬盘出现后释放端口并走正常启动。数据库在硬盘上，所以等待期间没有数据库、没有聊天服务，**无法发送聊天告警**（硬盘缺失只体现在日志、API 的 503 与网页上）。

### 硬盘目录结构

```
{mount_path}/
└── cloud_home_data/
    ├── cloud_home.db          # SQLite 数据库（随盘携带）
    ├── cloud_home.db-journal  # SQLite 回滚日志
    ├── users/
    │   └── {user_id}/
    │       └── {uuid[0..2]}/  # 按 UUID 前两位分区
    │           └── {file_id}
    └── .cloud_home_marker
```

物理路径：`{mount_path}/cloud_home_data/users/{user_id}/{uuid[0..2]}/{file_id}`
用户提供的 `name` 只存数据库，不用于构造物理路径（防路径遍历攻击）。

---

## 回收站自动清理

**文件：** `src/tasks/trash_cleaner.rs`，在 `main.rs` 中 `tokio::spawn` 独立运行。

```
每小时执行一次：
  查询 expires_at <= now() 的所有 trash 记录
  for each:
    删除物理文件（失败只 warn，不中断其他文件的清理）
    DELETE FROM files WHERE id = ?  -- CASCADE 删除 trash 记录
```

---

## 安全设计

1. **账户隔离**：所有文件查询强制带 `AND owner_id = ?`（从 JWT Claims 取），防 IDOR
2. **路径遍历防护**：物理路径由服务端基于 UUID 生成，用户输入的 `name` 只存 DB
3. **密码**：Argon2id，memory_cost=65536，iterations=2，parallelism=1
4. **JWT Cookie**：`HttpOnly`（防 XSS）、`SameSite=Lax`（防 CSRF）、`Secure` 按每个请求决定（`logging::request_is_https`：只有 `TRUST_PROXY_HEADERS=true` 且代理带 `X-Forwarded-Proto: https` 才算 HTTPS；服务自己不终结 TLS；不看 `PUBLIC_BASE_URL`，关闭信任时伪造的头无效），所以局域网里 `http://<局域网地址>:<端口>` 也能登录；`auth_token`、`device_token` 与登出清除 Cookie 用同一规则、`Max-Age=604800`
5. **CORS**：必须 `allow_credentials(true)` + 明确 `allowed_origins`（不能用 `*`）；前端请求加 `credentials: 'include'`
6. **分享 token**：32 字节 CSPRNG + base64url，256-bit 熵
7. **上传限制**：`tower_http::limit::RequestBodyLimitLayer` 在 handler 前拦截
8. **令牌不等于账户仍可用**：`AuthUser` 提取时在验签之后**必须再查一次库**确认
   `is_active = 1`。签名有效只说明令牌没被篡改；账户被运维删除后，其旧令牌在过期前
   （默认 7 天）依然能通过验签——不查库的话，被删用户可以继续操作，甚至把自己的文件
   从回收站里还原出来。这次查询顺带取回当前用户名，写入请求 span。

### 运维端点（删除 / 还原账户）

| 方法 | 路径 | 说明 |
|------|------|------|
| GET  | /admin/users         | 列出账户（含已停用）及其标识；`?status=pending\|approved\|rejected\|all`（默认 all）；含 `approval_status`、`approval_decided_at/by`、`approval_note`、`registered_ip`、`created_at`、`chat_links`（每个已绑定应用一项 `{app, unreachable}`，管理页据此显示各应用的「解除聊天」，R-068/R-119）；每账户另有占用 `bytes_files`、`bytes_trash`、`file_count`、`trash_file_count`、`trash_expires_at`，顶层有 `drive_total_bytes`、`drive_free_bytes`（见下「账户占用」）|
| POST | /admin/users/approve | 批准账户：`{identifier, provider?, note?}` |
| POST | /admin/users/reject  | 拒绝账户：`{identifier, provider?, reason?}` |
| DELETE | /admin/users/{id}/chat/{app} | 解除该账户在某个应用的聊天绑定（R-103/R-068），与成员自己的 `DELETE /me/chat/{app}` 是同一个断开，审计 `chat.link removed_by_admin`（`actor=admin-endpoint`）；成员下次登录在 `UserResponse.chat_unlinked_by_admin` 看到提示；返回 `{user_id, app, was_linked}`，没有绑定也成功（幂等）；账户不存在 `404` |
| POST | /admin/users/{id}/reset-link | 为账户创建一次性密码重置链接（R-092，15 分钟、单次）：`{url, expires_at, chat_notified}`；`url` 只在这次响应里出现。管理员不选择也看不到密码。`409 ACCOUNT_NOT_ACTIVE`（待批准 / 已拒绝 / 已删除）/ `NO_PASSWORD`（只用第三方登录）；账户不存在 `404`。本人若绑定了聊天，只收到「管理员创建了链接」的提示（不含链接） |
| POST | /admin/users/delete  | 软删除账户 |
| POST | /admin/users/restore | 还原账户 |
| POST | /admin/trash/purge   | 立即清空某账户的回收站（物理删除，**不可逆**） |
| POST | /admin/chat/pairing  | body `{app}`，签发该应用的一次性管理员配对码 `{app, code, expires_at, bot_username, friend_link, link}`（8 位，10 分钟，单次；应用未启用 `409`）；LINE 另给加好友链接与预填 `/pair <code>` 的发消息链接，Telegram 这两项为 null |
| GET  | /admin/registration  | 当前生效的注册模式 `{mode: "open"\|"approval"\|"closed"}`（R-117；没有存储值时按「空盒子 open / 已有账户 approval」推出） |
| PUT  | /admin/registration  | body `{mode}`；取值不在 `open\|approval\|closed` → `422 INVALID_BODY`。立即生效，不碰既有账户；审计 `admin.registration_mode`（`old`、`new`，`actor=admin-endpoint`）；模式确有变化时向已配对的聊天管理员发一条纯文本通知（`chat_outbox.kind = 'notice'`，聊天未配置时无事发生）。与其余 `/admin/*` 同一道 `AdminGuard`；**不在**成员可见的 `/update/*` 上 |
| GET  | /admin/chat          | `{members_total, apps:[{app, enabled, connected, state, state_since, bot_username, agent_name, last_checked_at, members_connected, unreachable_members, quota, admins:[{id, label, masked_name, paired_at, unreachable}]}]}`；每个应用一项，健康、退避、凭据被拒各自独立；`quota` 仅 LINE；完整形状见 `spec/admin_chat.md` 第 20 节 |
| POST | /admin/chat/check   | 立即核对聊天服务凭据并重读 LINE 每月用量；`?app=telegram\|line` 只查一个，不带则全查；返回与 `GET /admin/chat` 同形的最新状态（没有应用启用或指定应用未启用时 `409`） |
| DELETE | /admin/chat/admins/{id} | 取消某管理员的配对，立即生效；返回 `{id, label}`，不存在 `404` |

**这不是权限系统**：没有管理员角色，只有一个共享口令加一层来源限制。三道关卡按序执行，
且都在读取请求体之前（`AdminGuard` 提取器）：

1. 未配置 `ADMIN_PASSWORD` → `404 ADMIN_DISABLED`（功能没开，就当这条路由不存在；仍用 404 而非 403，
   保持既有行为与「没开就像没有」，由错误码让前端区分「路由不存在」）；
2. 调用方 IP 非回环 / 内网 → `403 ADMIN_NOT_LOCAL`，并记 `reason="remote_caller"`；响应
   `error.details.client_ip` 是 Cloud Home 看到的调用方地址（调用方自己的地址，便于排查反向代理）；
3. `X-Admin-Password` 缺失 → `401 ADMIN_PASSWORD_REQUIRED`，不符 → `401 ADMIN_PASSWORD_INVALID`
   （定长比较，避免按字节提前返回泄露前缀）。

错误响应体在个别错误码上多一个可选的 `error.details`（其余没有这个字段）。

**账户占用**（`GET /admin/users`）：由 `usage_service::breakdown` 的**一条 GROUP BY 聚合**算出（与「存储」页
`GET /usage/breakdown` 同源，没有逐账户扫描），按账户 id 对号入座，绝不串账户。每项 `bytes_files`
（未进回收站的文件字节）、`bytes_trash`（回收站字节）、`file_count`（未进回收站的文件个数，不含文件夹）、`trash_file_count`（回收站里的文件个数，不含文件夹；清除确认用）；
已删除账户的文件整体在回收站里，故 `bytes_files = 0`、`bytes_trash` 为全部，`trash_expires_at` =
`deleted_at` + `TRASH_RETENTION_DAYS`（回收站已空或账户未删除则为 `null`）。顶层 `drive_total_bytes`、
`drive_free_bytes` 是整盘容量与可用量（硬盘不可用时为 0）。

口令与请求头的值**绝不写入日志**，`Config` 的手写 `Debug` 也对其脱敏。

**在线更新端点**（`handlers/update.rs`；机制见 `spec/update.md`，R-111）。状态 / 检查 / 安装走**成员会话**
（`AuthUser`：Cookie 或 `Authorization: Bearer`；未登录、待批准、已拒绝、已停用的账户一律 `401`），
任何已批准成员可用，并按用户 id 记审计；改设置与 `force` 会影响所有成员，仍由 `AdminGuard` 把守。
它们只读写进程级更新器状态与 `update/settings.json`，不碰用户数据，故无账户隔离问题；
成员只看得到有几个传输在跑，看不到是谁的。

| 方法 | 路径 | 认证 | 说明 |
|---|---|---|---|
| GET  | /update | 成员会话 | 在线更新状态（见下） |
| POST | /update/check | 成员会话 | 立即检查一次更新 |
| POST | /update/install | 成员会话；`force: true` 另需 `X-Admin-Password` + 内网来源 | 安装已发现的新版本（有传输在进行时 409，除非 `force`） |
| PUT  | /update/settings | `AdminGuard`（不要求成员会话） | 修改更新设置并持久化 |

所有成功响应体都是 `{"data": <status>}`，`<status>` 为：

```json
{
  "enabled": true,                 // false = 非安装目录运行（开发机），check/install/settings 一律 409
  "target": "aarch64-apple-darwin",
  "phase": "idle",                 // idle|checking|downloading|installing|restarting|failed
  "current_version": "0.3.1",      // 后端与内嵌 UI 同一个产品版本
  "available": {"version": "0.4.0", "notes_url": "https://…", "size": 12345678},  // 无则 null
  "last_checked_at": "2025-01-01T00:00:00Z",   // 或 null
  "last_error": null,              // 最近一次检查/安装失败的原因
  "settings": {"mode": "manual", "window": "03:00-05:00", "channel": "stable", "check_interval_hours": 6},  // 成员只读
  "started_by": null,              // 安装进行中：触发者的用户名（自动更新 / 没有安装在跑为 null）
  "last_installed_by": "Ming",     // 最近一次已生效的更新是谁装的（用户名；自动更新 / 从未更新为 null）
  "last_installed_at": "2026-12-01T03:00:00+00:00",  // 或 null
  "busy_transfers": 0              // 正在进行的上传 / 下载个数（不含是谁的）
}
```

- `POST /update/check`：同步检查（最长约一分钟）。检查本身失败（网络、验签）仍是 `200`，
  原因在 `last_error`；`UPDATE_DISABLED` / `UPDATE_IN_PROGRESS` 为 `409`。
- `POST /update/install`，体可省略或 `{"force": bool}`：前置检查同步完成，通过则 `202`，
  安装在后台任务里进行（不绑在请求上，客户端断开不会留下半截状态），用 `GET /update` 观察
  `phase`：downloading → installing → restarting（进程随后重启），失败为 `failed` 并带 `last_error`。
  `409` 的错误码：`UPDATE_DISABLED`、`UPDATE_NOT_AVAILABLE`（还没检查到新版本）、
  `UPDATE_IN_PROGRESS`、`UPDATE_TRANSFERS_ACTIVE`（有上传 / 下载在进行；`force: true` 可强制，会中断它们）。
  `force: true` 会中断他人的传输，故还要运维口令：缺失 / 错误是 **`403`**（`ADMIN_PASSWORD_REQUIRED` /
  `ADMIN_PASSWORD_INVALID`，刻意不用 401，免得前端当成成员会话失效），非内网 `403 ADMIN_NOT_LOCAL`，
  未配置口令 `404 ADMIN_DISABLED`；这些都在安装开始之前拒绝。
- `PUT /update/settings`：字段 `mode`(`manual|auto`)、`window`(`HH:MM-HH:MM`，可跨午夜，起止不同)、
  `channel`(`stable|beta`)、`check_interval_hours`(1..=720)，**只改给出的字段**，未知字段拒绝；
  校验失败 `400`；通过后原子写入 `update/settings.json` 并立即生效（覆盖 `.env` 默认值）。
- 审计事件：`update.manual_check`、`update.install_requested`（`accepted`，含 `user_id`、`version`、`force`）、
  `update.settings`（运维口令，无用户 id）；更新器自身另记 `update.check` / `update.install`。
  成员发起的检查 / 安装的审计都带 `user_id`。
- 谁装的：安装开始时把触发者用户名写进 `update/state.json` 的 `pending_record`，新版本稳定运行后
  （提交）转为 `last_installed`；回滚则丢弃。聊天告警里的「立即安装」记为 `chat`，自动更新记为空。
- 状态变化也通过 SSE `update` 事件（发现新版本）推送，但阶段进度需轮询 `GET /update`。

> 来源限制的局限要正视：反向代理在前、未开 `TRUST_PROXY_HEADERS` 时，对端 IP 就是网关自己的
> 回环地址，内网判定形同虚设（公网来访者也像「本机」）。开启后取 `X-Forwarded-For` 的**最后一跳**
> （受信代理追加的），再退到 `X-Real-IP`；公网来源会被拒绝，须从内网或 SSH 隧道（`127.0.0.1:端口`）调用。
> 代理必须写入真实对端（`proxy_set_header X-Forwarded-For $remote_addr;`）。它是给局域网机器
> 加的一层防护，不能替代口令本身。

**审批语义**（`approval_service::decide`，一条带条件的 UPDATE，两人同时操作恰好一个生效）：
`pending` → 批准 / 拒绝；`rejected` → 批准（允许改判）；与当前状态相同 → `200` 且 `changed=false`
（幂等，不覆盖先前的决定者，响应里带 `decided_by` / `decided_at`）；拒绝一个已批准的账户 → `409`，
消息写明先前的决定时间与决定者（已批准账户可能已有数据，要停用请用 `/admin/users/delete`）。
批准不会复活已软删除账户。审计事件 `user.approve` / `user.reject`（`target_user_id`、`decided_by`）。

**定位账户**用请求体里的 `identifier`（匹配**任意** provider：邮箱、手机号，
或 Google/Apple subject——纯第三方账户既无邮箱也无手机号，必须够得着），
放在 body 而非 URL，免得出现在上游访问日志里。由于 `UNIQUE` 是
`(provider, identifier)` 的组合，同一字符串可能在不同 provider 下属于不同账户，
命中多个时返回 `409`，要求用可选的 `provider` 消歧——绝不猜测删哪一个。

**为什么需要 `/admin/trash/purge`**：账户被删除后 `is_active = 0`，而认证提取器每次请求
都会复查这一位，于是它自己的 `DELETE /trash` 再也调不动——那批文件只能在盘上躺满保留期，
等清理任务来收。确认不再需要该账户时，这个端点可以立刻把空间要回来。它同样接受未停用的
账户（纯粹当作「腾空间」用），**只动回收站，不碰在用文件**。

注意两点：**不可逆**——清空后再 `restore` 该账户，会得到一个能登录但空无一物的账户；
以及外接硬盘未挂载时返回 `503` 且不做任何改动，因为物理删除做不了就不该动数据库，
否则会留下指向不存在文件的空记录。

**删除的语义**：该用户所有未删除文件一次性进回收站（共用同一 `deleted_at` 作为批次标记），
账户置 `is_active = 0`。**用户行永不物理删除**，回收站清理任务到期后只清文件，
因此保留期过后还原会得到一个可用但空的账户。分享链接刻意不动——
`share_service::resolve_public` 本就要求文件 `is_deleted = 0`，
所以链接在文件进回收站的瞬间自然失效，还原后又自动恢复，且每条链接原本的
`is_active` 不受影响。

---

## 日志与审计

**文件：** `src/logging.rs`（初始化、`audit!` 宏、`git_rename_notation` 辅助函数）。

### 双路输出

| Sink | 格式 | 用途 |
|------|------|------|
| 控制台（stdout） | `LOG_FORMAT`（默认 `pretty`，可选 `json`） | 本地 `cargo run` 时人眼阅读 |
| 文件（`LOG_DIR/cloud_home.log`） | 恒为 JSON | 供云端日志采集/监控代理（Filebeat/Promtail/Datadog Agent 等）读取 |

### 日志语言（`LOG_LANGUAGE`）

`LOG_LANGUAGE`：`en`（默认）| `zh-CN`，控制台与 JSON 文件的 `message` 一律随它变化。所有日志消息集中在 `src/logmsg.rs` 的消息目录：每条消息一个稳定 id（点分小写，如 `auth.login.succeeded`）与英文、简体中文两份文本；调用点写 `"{}", log_text!(Variant)`，不在调用点直接写自然语言。**机器侧不随语言变化**：`event`、`target`、`level`、`result`、`reason` 与其余结构化字段恒为英文且两种语言一致，JSON 形状不变。测试（`logmsg::tests`）校验：每个 id 两种语言齐全且唯一、`src/` 下所有日志宏里没有中文字面量、同一调用在两种语言下只有 `message` 不同。新增日志须先在目录里加一行。API 错误响应文本、聊天消息（`CHAT_LANGUAGE`）不在此范围。

文件按**大小**滚动（`file-rotate` crate；`tracing-appender` 内建滚动仅支持按时间，不适用）：超过 `LOG_MAX_SIZE_MB`（默认 1）即把当前文件整体改名为 `cloud_home.log.1`，重新开始写入空文件；只保留 1 个备份，总占用约 2×`LOG_MAX_SIZE_MB`。保留 1 个备份而非直接原地截断，是为了让日志采集方有机会读完被滚动出去的旧文件而不丢行——原地截断在采集方读取滞后时会造成静默丢失。

日志目录默认 `./logs`（本地磁盘，非外接硬盘）——外接硬盘的消失正是最需要被记录的事件之一，若日志本身写在盘上，卸载瞬间的日志就可能连带丢失。

### target 与过滤

三个自定义 target：

| target | 内容 |
|--------|------|
| `audit` | 谁做了什么（登录/上传/删除…）——审计主线索 |
| `http` | 访问日志，每个请求一行（`event="http.request"`，含 request_id、status、latency_ms） |
| `cloud_home::*` | 普通诊断日志 |

无 `RUST_LOG` 时默认过滤：`cloud_home=info,http=info,audit=info,tower_http=warn`。访问日志由本项目自己在 `http` target 发出，不再依赖 `tower_http` 内建 span 的 debug 级别输出。

### 请求关联

`SetRequestIdLayer` 在无 `x-request-id` 请求头时生成 UUID（`MakeRequestUuid`，复用既有 `uuid` 依赖），`PropagateRequestIdLayer` 写回响应头，上游反向代理传入的 id 会被原样保留。`TraceLayer::make_span_with` 建立 `http` span，携带：

- `request_id`
- `method`
- `route`：**路由模板**（如 `/api/v1/public/shares/{token}`），**绝不用原始路径**——分享 token 等敏感值出现在路径中，写入外发日志文件等同泄露
- `client_ip`：`TRUST_PROXY_HEADERS=true` 时取 `X-Forwarded-For` 的**最后一跳**（受信代理追加的那个；前面的条目客户端可伪造）、再退到 `X-Real-IP`，否则取 TCP 对端地址（`ConnectInfo`，默认 `false`，防伪造）
- `user_id`、`username`：初始为空，由 `AuthUser` 提取器在验证 JWT 成功后用 `Span::current().record(...)` 回填

JWT 的 `Claims` 因此新增 `username` 字段（`#[serde(default)]` 兼容改动前签发的旧 token，7 天内自然过期淘汰），使得同一请求内的所有日志行——包括 `error.rs` 中原本拿不到用户上下文的一条——都自动带上可读身份，无需每个调用点手动传递。

> **JSON 形状提示：** span 字段嵌套在 `span` 对象下，不会展平进事件本身。示例：
> ```json
> {"target":"audit","event":"file.upload","result":"success","file_id":"…",
>  "span":{"request_id":"…","user_id":"…","username":"…","route":"…","name":"http"}}
> ```
> 下游查询用 `span.request_id` / `span.user_id`。审计调用点在身份是事件核心时（登录事件本身，以及任何可能脱离请求 span 发出的行，如后台任务）仍显式再传一份 `user_id`/`username`。

### 字段约定

- `event`：`领域.动作`（如 `file.upload`、`auth.login`），点号分隔，段内小写下划线。
- `result`：`"success"` | `"failure"` | `"started"`（流式响应：已授权并开始，非「字节已全部送达」，见下）。
- 失败行附加 `reason`，取自封闭词表：`unknown_user`、`bad_password`、`token_missing`、`token_invalid`、`duplicate_identifier`、`drive_unavailable`。
- **可读优先于晦涩**：有 id 就尽量同时给人类名字——`file_name` 伴 `file_id`，`username` 伴 `user_id`。
- **改名/移动用 git 风格记法**：`change` 字段用 `git diff --stat` 式的重命名记法渲染（`git_rename_notation`），折叠公共前后缀，差异中段用花括号——如 `Documents/2025/{draft.txt => final.txt}`、`{Documents/2025 => Archive}/photo.jpg`。`old_path`/`new_path` 离散字段同时记录，供机器查询；`change` 是给人看的渲染结果。
- 字段名统一：`user_id`、`username`、`file_id`、`file_name`、`file_path`、`old_path`/`new_path`、`change`、`file_type`、`size_bytes`、`parent_id`、`old_parent_id`/`new_parent_id`、`count`、`freed_bytes`、`share_id`、`share_token_prefix`（仅前 8 字符）、`owner_id`。
- 级别：成功 → info；用户导致的失败（401/403/409/410）→ warn；服务端失败 → error；常规 404/400 → debug（避免淹没审计信号）。
- **绝不记录**：密码、`password_hash`、`jwt_secret`、完整 JWT、完整分享 token、`/public/shares/*` 的原始路径、搜索关键字原文。

### 事件目录

| event | 位置 | 关键字段 |
|---|---|---|
| `user.register` | `handlers/auth.rs` | `result` = `open` \| `bootstrap` \| `pending`（被拒绝者重新注册另记一条 `reapply`）；`user_id`, `username` |
| `user.register` failure | 同上（Conflict 分支）、`user_service.rs` | `reason` = `duplicate_identifier` \| `rate_limited`（含 `client_ip`）\| `pending_max` |
| `user.approve` / `user.reject` | `services/approval_service.rs` | `target_user_id`, `target_username`, `decided_by` |
| `user.expire` | 同上（`tasks/pending_expirer.rs` 调用） | `target_user_id`, `target_username`, `expire_days` |
| `chat.pair` | `chat/pairing.rs` | `result` = `code_issued` \| `paired`；`provider`、`sender_id`（配对码本身绝不记） |
| `chat.unpair` | 同上 | `provider`, `sender_id` |
| `chat.link` | `chat/member_link.rs` | `result` = `code_issued` \| `linked` \| `removed` \| `refused`（warn）；`user_id`（refused 无）, `provider`, `sender_id`（绑定码本身绝不记） |
| `chat.command` | `chat/dispatch.rs` | `result` = `authorized` \| `unauthorized`（warn，按发送者限流）\| `invalid_token` \| `invalid_confirmation`（确认码错误）；`provider`, `sender_id`, `command`（仅已知指令名，未知记 `other`；**绝不记消息正文、参数、令牌**） |
| `chat.delivery` failure | `chat/outbox.rs` | 消息重试 8 次仍未送达而放弃：`provider`, `kind`, `attempts`, `error`（不含令牌） |
| `auth.login` failure（用户不存在） | 同上 | `reason="unknown_user"`, `identifier` |
| `auth.login` failure（密码错误） | 同上 | `reason="bad_password"`, `user_id`, `username` |
| `auth.login` failure（未获批准） | 同上 | `reason="pending_approval"` \| `"rejected"`, `user_id` |
| `auth.login` success | 同上 | `user_id`, `username` |
| `auth.logout` | 同上 | `user_id` |
| `auth.oauth_login` | `handlers/firebase.rs`、`services/oauth_service.rs` | success：`provider`, `user_id`, `username`；failure：`reason`（`verify_failed` / `user_inactive`） |
| `auth.oauth_link` | `handlers/firebase.rs`、`services/oauth_service.rs` | `provider`, `user_id`；密码确认并入另有 outcome `password_required` / `failure`（`reason`） / `success`（`via="password"`） |
| `auth.firebase_keys` failure | `auth/firebase.rs` | warn，`reason`：刷新 Google 签名公钥失败 |
| `auth.oauth_sync` skipped | `services/oauth_service.rs` | warn，`reason="email_taken"`，同步邮箱撞名被跳过 |
| `auth.token_rejected` | `auth/extractor.rs`（`token_missing`）、`auth/jwt.rs`（`token_invalid`） | warn, `reason` |
| `auth.account_mismatch` | `auth/extractor.rs`（`X-Account-Id` 不符） | warn, `reason="account_changed"`, `user_id`（认证出的账户） |
| `file.upload` | `handlers/files.rs` | `file_id`, `file_name`, `file_path`, `size_bytes` |
| `file.upload_leftover_removed` | `services/upload_service.rs`（启动清理、拔盘后清理） | `user_id`, `file_id` |
| `file.download` | 同上 | `file_id`, `file_name`, `file_path`, `size_bytes` |
| `file.raw` | 同上 | `file_id`, `file_name`, `size_bytes`——**刻意不解析路径**（媒体拖动每次 seek 都是新请求，避免每次都触发一次路径回溯查询） |
| `file.rename` | 同上 | `file_id`, `change`, `old_path`, `new_path` |
| `file.move` | 同上 | `file_id`, `change`, `old_path`, `new_path` |
| `file.delete`（软删除） | 同上 | `file_id`, `file_name`, `file_path`, `size_bytes` |
| `file.download_archive` | 同上 | `count`, `format`；`result="started"`（打包在独立 task 中进行，handler 不会收到完成信号） |
| `folder.create` | `handlers/folders.rs` | `file_id`, `file_name`, `file_path` |
| `trash.restore` | `handlers/trash.rs` | `file_id`, `file_name`, `file_path` |
| `trash.delete`（永久删除） | 同上 | `trash_id`, `freed_bytes` |
| `trash.empty` | 同上 | `count`, `freed_bytes` |
| `share.create` | `handlers/shares.rs` | `share_id`, `file_id`, `share_token_prefix`（定向分享为空）, `recipient_count`, `expires_at` |
| `share.update` | 同上 | `share_id`, `added_count`, `removed_count` |
| `share.revoke` | 同上 | `share_id`, `recipient_count` |
| `album.create` / `album.update` / `album.delete` / `album.add` / `album.remove` / `album.reorder` / `album.cover` | `handlers/albums.rs` | `album_id`（`create` 另有 `kind`；`add`/`remove` 另有 `count`） |
| `photo.favorite` / `photo.unfavorite` / `photo.hide` / `photo.unhide` | 同上 | `count` |
| `folder.hide_from_photos` | 同上 | `file_id`, `hidden` |
| `folder.color` | `handlers/folders.rs` | `file_id`, `color`（`none` = 已清除） |
| `share.received_view`（收件人，span 带其 `user_id`） | 同上 | `share_id`, `owner_id`, `file_id`, `what`（`list`/`metadata`/`raw`/`thumbnail`/`media`/`poster`/`subtitles`/`subtitle`） |
| `share.received_download` | 同上 | `share_id`, `owner_id`, `file_id`, `size_bytes` |
| `public.share_view` | `handlers/public.rs`（访问者匿名） | `share_token_prefix`, `owner_id`, `file_id` + span 的 `client_ip`；预览类访问另带 `what`（`media`/`poster`/`subtitles`/`subtitle`） |
| `public.share_download` | 同上 | 同上 + `size_bytes` |
| `drive.attached` / `drive.detached` | `tasks/drive_monitor.rs` | `mount` |
| `task.trash_cleanup` | `tasks/trash_cleaner.rs` | `count` |
| `process.panic` | panic hook（`logging.rs`） | 自动带当前请求 span（若有） |

**流式响应完成度说明：** `download`/`raw`/`public.share_download` 返回的是 `ReaderStream`；`download_archive` 把打包工作 `tokio::spawn` 到独立 task 后立即返回响应头。「handler 返回 Ok」的含义是「传输已授权并开始」，不是「字节已全部送达」——响应体是流式的，handler 返回时并不知道客户端是否真正读完。单文件流按 `"success"` 记（审计意义在于「已被授权拿到这些字节」），批量打包按 `"started"` 记。字节级送达确认不在本设计范围内。

---

## 关键配置（.env）

```env
SERVER_HOST=127.0.0.1
SERVER_PORT=8080
# macOS: /Volumes | Linux: 程序自动扫描 /media/ 和 /run/media/，此变量仅 macOS 用
VOLUMES_WATCH_PATH=/Volumes
DRIVE_DATA_DIR=cloud_home_data
JWT_SECRET=<openssl rand -base64 64>
JWT_EXPIRES_IN_HOURS=168
MAX_UPLOAD_SIZE_MB=4096
TRASH_RETENTION_DAYS=7
TRASH_CLEANUP_INTERVAL_HOURS=1
RUST_LOG=cloud_home=info,http=info,audit=info,tower_http=warn
CORS_ALLOWED_ORIGINS=http://localhost:3000
PUBLIC_BASE_URL=http://localhost:8080

# 日志文件目录（本地磁盘，非外接硬盘）
LOG_DIR=./logs
# 控制台格式：pretty（默认，人类可读）| json。文件恒为 json。
LOG_FORMAT=pretty
LOG_LANGUAGE=en
LOG_FILE_ENABLED=true
# 单个日志文件大小上限（MB），超过即滚动，保留 1 个备份（cloud_home.log.1）
LOG_MAX_SIZE_MB=1
# 是否信任反向代理的 X-Forwarded-For（取最后一跳）/ X-Real-IP / X-Forwarded-Proto（后者决定 Cookie 是否带 Secure）（生产上 nginx/Caddy 之后再开启）
TRUST_PROXY_HEADERS=false
# 运维端点（/admin/users）的共享口令；留空 = 这些端点一律 404（功能关闭）。
# 另有一层「调用方须来自回环或内网」的限制，注意其在反向代理之后会失效。
ADMIN_PASSWORD=
# Google 登录（经 Firebase）：四个公开值（不是密钥）要么全填、要么全空（= 关闭）。
# 值来自 Firebase 控制台的 Web app 配置；设备上不存放任何 provider 密钥。
FIREBASE_PROJECT_ID=
FIREBASE_API_KEY=
FIREBASE_AUTH_DOMAIN=
FIREBASE_APP_ID=
# Google 签名公钥（JWK）的地址，默认是官方地址；只在需要镜像时设置。
# FIREBASE_KEYS_URL=

# 注册模式不在 .env 里：存数据库，在管理页改（PUT /admin/registration）。
REGISTER_RATE_PER_IP_PER_HOUR=5
PENDING_MAX=20
PENDING_EXPIRE_DAYS=14

# 管理员聊天集成（spec/admin_chat.md）：配了哪个应用就开哪个，可同时开 Telegram 与 LINE；都不配则整个模块空操作
CHAT_TELEGRAM_BOT_TOKEN=       # Telegram 机器人令牌；密钥；Config 的 Debug 脱敏，绝不写日志
# CHAT_LINE_CHANNEL_ACCESS_TOKEN=  # LINE channel access token；密钥；与下面两项必须一起设，缺哪个启动时报错并点名
# CHAT_LINE_RELAY_URL=       # 长轮询中继（relay/line/）的地址
# CHAT_LINE_RELAY_KEY=       # 盒子访问中继的密钥；同样脱敏
CHAT_LANGUAGE=en             # en | zh-Hans | zh-Hant
CHAT_MASK_IDENTIFIERS=true
# 系统告警（R-065）：各类告警独立开关，默认全开；只发给已配对的管理员。
# CHAT_ALERT_UPDATE=true             # 发现新版本（带「立即安装」按钮）
# CHAT_ALERT_DRIVE=true              # 数据盘被拔出 / 重新接上
# CHAT_ALERT_DISK=true               # 数据盘剩余空间过低
# CHAT_ALERT_DISK_FREE_PERCENT=10    # 剩余低于该百分比即告警（1-99）
# CHAT_ALERT_ADMIN_AUTH=true         # 管理端点口令 10 分钟内连续失败 5 次

# 可选的外部程序 ffmpeg（视频封面与时长，见「媒体封面与标签」）。不设置则自动侦测，找不到也不影响其余功能。
# FFMPEG_PATH=/opt/homebrew/bin/ffmpeg
# 按需转码（R-076d）：把浏览器放不了的视频转成 H.264/AAC。默认关闭；开启后每次转码占用 CPU 与硬盘空间。
# TRANSCODE_ENABLED=false
# 同时转码的任务数上限（1-4）
# TRANSCODE_MAX_JOBS=1
```

地图服务商的 Key（`MAPS_GOOGLE_API_KEY`、`MAPS_GOOGLE_MAP_ID`、`MAPS_AMAP_KEY`、`MAPS_AMAP_SECURITY_CODE`，均可选）
同样写在 `.env`，见「地点分组与地图（R-099）」；`install.sh` 在新 `.env` 里把它们写成注释占位行。

> `DATABASE_URL` 由程序在运行时根据侦测到的硬盘路径自动构造，无需在 .env 中写死。
