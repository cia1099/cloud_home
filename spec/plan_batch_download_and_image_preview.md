# Plan — 批量下载 & 图片预览（Gallery）

针对两个前端需求的后端方案设计。现状：只有单文件下载端点 `GET /files/{id}/download`，它通过
`stream_file`（`src/handlers/files.rs`）流式返回文件，强制 `Content-Disposition: attachment`，
`Content-Type` 取自 `files.mime_type`，**不支持** HTTP Range，也**没有**批量/内联/缩略图能力。

---

## 需求 1：多文件下载

### 直接回答

- **单文件端点够用吗？** 对「逐个另存」够用——前端可用协程并发调用 `GET /files/{id}/download`，
  每个文件触发一次浏览器下载。但有两个短板：
  1. 浏览器对「同时触发多个下载」会拦截/限流，且用户得到 N 个零散文件，不是一个整体。
  2. 该端点强制 `attachment`，无法「打包成一个压缩包」。
  3. 无法直接下载**整个资料夹**（会丢失目录层级）。
- **后端能否提供多文件下载端点？** 能，且推荐做——用**流式 ZIP** 打包，边读边压边发，
  内存占用恒定，支持传入多个文件 id 甚至资料夹 id（递归其子树）。

> 结论：两者并存。「逐个另存」保留现有单文件 API；「打包下载 / 下载资料夹」新增 ZIP 端点。

### 后端方案：流式 ZIP 端点

**端点**：`POST /files/download`（用 POST，因为 id 列表可能很长，超出 URL 长度限制）

```jsonc
// 请求体
{ "ids": ["file-uuid-1", "folder-uuid-2", ...] }   // 可混合文件与资料夹
```

**响应**：`200`，`Content-Type: application/zip`，
`Content-Disposition: attachment; filename="cloud_home_download.zip"`，chunked（流式，无 Content-Length）。

**实现要点**

- 依赖：新增 `async_zip`（tokio 异步 ZIP 写入，天然适配流式 `Body`）。
- 用 `tokio::io::duplex()` 建立管道：一端交给 `async_zip::tokio::write::ZipFileWriter` 写归档，
  另一端包成 `Body::from_stream` 返回；打包在 `tokio::spawn` 中进行，实现真正的流式。
- **收集条目**：对每个 id 先 `file_service::get_owned`（强制账户隔离），再用现有
  `file_service::collect_subtree_ids` 展开资料夹子树；为每个文件计算其在 ZIP 内的相对路径
  （由 `parent_id` 链拼出，复用 `search.rs::build_parent_path` 的思路，抽成 service 公共函数）。
- **物理路径**：`path_resolver::file_path(&data_root, owner_id, file_id)`，与现有下载一致。
- **压缩级别**：图片/视频等已压缩媒体用 `Stored`（不压缩，省 CPU）；其余用 `Deflate`。
  可按 `mime_type` 简单二分。
- **安全**：每个 id 都过 `get_owned` 校验属主；资料夹递归仅在本人子树内展开；
  用户名不参与物理路径（沿用现有 UUID 分片存储，天然防路径遍历）。
- **空/非法**：`ids` 为空 → `400`；某 id 不存在或非本人 → 该项跳过或整体 `404`（建议整体 `404`，语义清晰）。
- **错误处理**：流式响应一旦开始就无法再改 HTTP 状态码；打包中途出错只能中断流。
  因此把「校验全部 id + 展开子树」放在**开始写流之前**，尽量把错误提前到 header 阶段暴露。

**新增/改动文件**

- `src/services/file_service.rs`：新增 `build_path(db, owner, file_id) -> String`（可复用于搜索），
  以及 `collect_download_entries(db, owner, ids) -> Vec<(zip_path, physical_path, mime)>`。
- `src/handlers/files.rs`：新增 `download_zip` handler + `#[utoipa::path]`。
- `src/models/file.rs`：新增 `DownloadRequest { ids: Vec<String> }`（`Deserialize + ToSchema`）。
- `src/handlers/mod.rs`：注册 `.routes(routes!(files::download_zip))`（路径 `/files/download`，
  注意与 `/files/{id}` 不冲突，因 `download` 是静态段）。
- `Cargo.toml`：`async_zip = { version = "...", features = ["tokio", "deflate"] }`。

---

## 需求 2：图片预览（Gallery）

### 直接回答

**可以实现，且主要工作在后端。** 当前 `download` 端点强制 `attachment`，浏览器会「下载」而非「显示」，
所以 `<img>` 无法直接用它预览。需要新增**内联内容端点**（关键），可选再加**缩略图端点**优化画廊网格。

### 鉴权决策（已定）：`/raw` 保持鉴权，不公开

`/raw`（及 `/thumbnail`）**保持需要鉴权**，不做公开端点——公开会破坏多账户隔离，且 URL 一旦泄露
（浏览器历史、Referer、代理/CDN 日志、截图）就等于永久不可撤销的公开链接。UUID 不可猜，但 URL
本身会被当作凭证泄露。真正要「任何人可看」的场景走已有的 `/public/shares/{token}`。

后端**无需改动**即可同时服务 Web 与移动端——`AuthUser` 提取器已是「Cookie 优先，回退 Bearer」，
一个鉴权版 `/raw` 两端通吃：

- **Web（浏览器）**：`<img>` / `<video>` 无法带 `Authorization` 头 → 依赖 **HttpOnly `auth_token`
  Cookie**，浏览器自动携带，`<img src="/api/v1/files/{id}/raw">` 直接鉴权成功。前端登录走 Cookie 模式即可。
- **移动端（Flutter）**：不存在「标签无法带头」的限制——`Image.network(url, headers: {...})`、
  `CachedNetworkImage(httpHeaders: {...})` 均可附带头。故移动端统一用 **Bearer**：JWT 存
  `flutter_secure_storage`，每个请求（含图片/缩略图加载）附 `Authorization: Bearer <token>`。
  移动端无 JS/XSS 上下文，HttpOnly Cookie 的意义不大，secure storage 即等价方案。

> 一句话：**Web=Cookie，Mobile=Bearer，共用同一个鉴权版 `/raw`**，两端都保住账户隔离。

### 后端方案

**A. 内联内容端点（必做）** — 用于灯箱/大图预览

`GET /files/{id}/raw`

- 与 `stream_file` 几乎相同，差异：
  - `Content-Disposition: inline`（而非 attachment），让浏览器直接渲染。
  - `Content-Type` 取真实 `mime_type`（现有逻辑已具备）。
  - **支持 HTTP Range**（`Range: bytes=...` → `206 Partial Content` + `Content-Range` +
    `Accept-Ranges: bytes`）。图片可选，但对 `<video>`/大图拖动是刚需，建议一并做。
- 把 `stream_file` 重构为支持 `disposition` 参数与 Range 的通用函数，`download`/`raw`/公开下载共用。

**B. 缩略图端点（推荐）** — 用于画廊网格，避免加载原图

`GET /files/{id}/thumbnail?size=256`

- 依赖：新增 `image` crate 解码 + 缩放（等比缩放到最长边 `size`，输出 WebP/JPEG）。
- **磁盘缓存**：首次请求时生成并写入 `{data_root}/users/{user_id}/.thumbnails/{file_id}_{size}.webp`，
  后续直接命中缓存；生成较慢，放 `spawn_blocking` 避免阻塞运行时。
- 仅对 `image/*` 生成；非图片 → `415` 或 `404`（前端回退为通用图标）。
- `Content-Disposition: inline`，可设长 `Cache-Control`（内容按 file_id 不变）。

**C. 画廊列表（可选优化）**

- 现有 `GET /files?parent_id=` 已返回每项 `mime_type`，前端可直接过滤 `image/*` 构建画廊，
  多数场景**无需新端点**。
- 如需服务端过滤，可给 list/search 加 `mime_prefix=image/` 之类的查询参数（后续按需）。

**新增/改动文件**

- `src/handlers/files.rs`：`stream_file` 加 `disposition` + Range 支持；新增 `raw`、`thumbnail` handler。
- `src/services/`：新增 `thumbnail_service.rs`（解码、缩放、缓存读写）。
- `src/drive/path_resolver.rs`：新增 `thumbnail_path(data_root, user_id, file_id, size)`。
- `src/handlers/mod.rs`：注册 `/files/{id}/raw`、`/files/{id}/thumbnail`。
- `Cargo.toml`：`image = "..."`（按需启用 `jpeg`/`png`/`webp`/`gif` features）。

---

## 建议实施顺序

1. **`raw` 内联端点 + Range**（解锁图片/视频预览，改动最小、价值最高）。
2. **`thumbnail` 缩略图 + 缓存**（画廊网格性能）。
3. **`download` ZIP 批量下载**（多选/资料夹打包下载）。

> 三者相互独立，可分 PR 提交。需要我把其中某一项展开成可执行的实现计划并开始写码时再确认。
