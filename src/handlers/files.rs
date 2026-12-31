//! 文件操作端点。

use std::sync::Arc;

use axum::body::Body;
use axum::extract::multipart::Field;
use axum::extract::{Multipart, Path as AxumPath, Query, State};
use axum::http::header::{
    ACCEPT_RANGES, CACHE_CONTROL, CONTENT_DISPOSITION, CONTENT_LENGTH, CONTENT_RANGE, CONTENT_TYPE,
    IF_MATCH, RANGE,
};
use axum::http::{HeaderMap, Method, StatusCode};
use axum::response::{IntoResponse, Response};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use tokio::io::{AsyncReadExt, AsyncSeekExt, AsyncWriteExt};
use tokio::sync::{OwnedSemaphorePermit, Semaphore};
use utoipa::ToSchema;

use crate::auth::AuthUser;
use crate::auth::extractor::ACCOUNT_CHANGED;
use crate::drive::path_resolver;
use crate::error::{ApiJson, AppError, AppResult, ErrorResponse};
use crate::models::common::OkResponse;
use crate::models::event::{ChangeKind, FileChangeEvent};
use crate::models::file::{
    DownloadFormat, FILE_TYPE_FILE, FileEntry, FileListResponse, FileResponse, IMAGE_MIME_PREFIX,
    ListQuery, MoveDto, RenameDto, ThumbnailQuery,
};
use crate::openapi::ApiResponse;
use crate::services::file_service::{self, DownloadEntry};
use crate::services::thumbnail_service::{self, PublicGate};
use crate::services::{archive_service, photo_service, trash_service};
use crate::state::AppState;

/// `Content-Disposition` 类型：`download` 强制另存，`raw` 内联预览。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Disposition {
    Inline,
    Attachment,
}

/// GET /files?parent_id=
#[utoipa::path(
    get,
    path = "/files",
    tag = "files",
    params(ListQuery),
    responses(
        (status = 200, description = "目录内容", body = ApiResponse<FileListResponse>),
        (status = 400, description = "parent_id 不是资料夹", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "parent_id 不存在", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn list(
    State(state): State<AppState>,
    user: AuthUser,
    Query(q): Query<ListQuery>,
) -> AppResult<ApiResponse<FileListResponse>> {
    let items = file_service::list_dir(&state.db, &user.user_id, q.parent_id.as_deref()).await?;
    let items: Vec<FileResponse> = items.into_iter().map(FileResponse::from).collect();
    Ok(ApiResponse::new(FileListResponse { items }))
}

/// GET /files/:id
#[utoipa::path(
    get,
    path = "/files/{id}",
    tag = "files",
    params(("id" = String, Path, description = "文件/资料夹 id")),
    responses(
        (status = 200, description = "文件元数据", body = ApiResponse<FileResponse>),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "文件不存在", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn get_metadata(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath(id): AxumPath<String>,
) -> AppResult<ApiResponse<FileResponse>> {
    let entry = file_service::get_owned(&state.db, &user.user_id, &id).await?;
    Ok(ApiResponse::new(FileResponse::from(entry)))
}

/// POST /files/upload （multipart/form-data）
#[utoipa::path(
    post,
    path = "/files/upload",
    tag = "files",
    request_body(content = crate::models::file::UploadForm, content_type = "multipart/form-data"),
    responses(
        (status = 201, description = "上传成功；若同名已存在会自动追加 (1)/(2)…… 后缀", body = ApiResponse<FileResponse>),
        (status = 400, description = "参数校验失败", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 409, description = "X-Account-Id 与当前账户不符（code=ACCOUNT_CHANGED），不留文件与条目", body = ErrorResponse),
        (status = 413, description = "请求体超过 MAX_UPLOAD_SIZE_MB（code=PAYLOAD_TOO_LARGE）", body = ErrorResponse),
        (status = 503, description = "外接硬盘不可用", body = ErrorResponse),
        (status = 507, description = "硬盘剩余空间不足（code=INSUFFICIENT_STORAGE），不留文件与条目", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn upload(
    State(state): State<AppState>,
    user: Result<AuthUser, AppError>,
    mut multipart: Multipart,
) -> AppResult<(StatusCode, ApiResponse<FileResponse>)> {
    let user = match user {
        Ok(user) => user,
        Err(e) => {
            // 账户不符时调用方是已登录的：读完请求体再答复，否则连接被断，客户端读不到 409。
            // 其他认证失败照旧立即答复（不替匿名调用方读请求体）。
            if is_account_changed(&e) {
                while let Ok(Some(_)) = multipart.next_field().await {}
            }
            return Err(e);
        }
    };
    // 上传期间计为在途传输，handler 返回时自动注销。
    let _activity = state.activity.begin();
    let data_root = state.drive_manager.require_data_root().await?;

    let file_id = uuid::Uuid::new_v4().to_string();
    let physical_path = path_resolver::file_path(&data_root, &user.user_id, &file_id);
    // 任何提前返回（解析/写盘/校验失败）或 handler future 被丢弃（客户端中途断线）
    // 都会删除已写入的部分文件；仅在落库成功后解除。
    let mut guard = PartialFileGuard(Some(physical_path.clone()));

    let mut parent_id: Option<String> = None;
    let mut name: Option<String> = None;
    let mut modified_at = None;
    let mut taken_at = None;
    let mut latitude = None;
    let mut longitude = None;
    let mut wrote_file = false;
    let mut size_bytes: i64 = 0;
    let max_bytes = state.config.max_upload_size_bytes() as i64;

    while let Some(mut field) = multipart
        .next_field()
        .await
        .map_err(|e| multipart_error(e, "multipart 解析失败"))?
    {
        match field.name() {
            Some("parent_id") => {
                let v = field
                    .text()
                    .await
                    .map_err(|_| AppError::BadRequest("parent_id 读取失败".into()))?;
                let trimmed = v.trim();
                if !trimmed.is_empty() {
                    parent_id = Some(trimmed.to_string());
                }
            }
            Some("name") => {
                let v = field
                    .text()
                    .await
                    .map_err(|_| AppError::BadRequest("name 读取失败".into()))?;
                let trimmed = v.trim();
                if !trimmed.is_empty() {
                    name = Some(trimmed.to_string());
                }
            }
            Some("modified_at") => {
                // 可选且从不让上传失败：读不出、不合理的值当作没给。
                let v = field.text().await.unwrap_or_default();
                modified_at = file_service::client_modified_time(&v);
            }
            // 拍摄时间与地点（照片导入）：同样可选，读不出当作没给。
            Some("taken_at") => taken_at = field.text().await.ok(),
            Some("latitude") => latitude = field.text().await.ok(),
            Some("longitude") => longitude = field.text().await.ok(),
            Some("file") => {
                if name.is_none() {
                    name = field.file_name().map(|s| s.to_string());
                }
                let written =
                    write_part(&mut field, &physical_path, &mut size_bytes, max_bytes).await;
                if let Err(e @ AppError::InsufficientStorage) = written {
                    // 先删掉半截文件腾出空间，再把请求体读完：没读完就答复会断开连接，
                    // 客户端只看到网络错误，看不到 507。
                    drop(guard);
                    drop(field);
                    while let Ok(Some(_)) = multipart.next_field().await {}
                    return Err(e);
                }
                written?;
                wrote_file = true;
            }
            _ => {}
        }
    }

    // 盘上文件的修改时间也设成原时间：照片没有 EXIF 时回退到它（含以后的重扫），
    // tar.gz 打包带的也是它。设不上不影响上传（库里的 `updated_at` 仍是原时间）。
    if wrote_file && let Some(t) = modified_at {
        let file = tokio::fs::File::options()
            .write(true)
            .open(&physical_path)
            .await?;
        let _ = file.into_std().await.set_modified(t.into());
    }

    let given = photo_service::GivenMeta::parse(
        taken_at.as_deref(),
        latitude.as_deref(),
        longitude.as_deref(),
    );
    // 校验与落库；失败时由 guard 清理已写入的物理文件，避免孤儿。
    let result = finalize_upload(
        &state,
        &user.user_id,
        &file_id,
        parent_id.as_deref(),
        name,
        wrote_file,
        size_bytes,
        &physical_path,
        modified_at,
        given,
    )
    .await;

    match result {
        Ok(entry) => {
            guard.0 = None;
            // 图片：上传时读一次尺寸与拍摄时间供照片流使用。读不出来不影响上传本身，
            // 启动回填会补上漏掉的行。
            if entry.is_image()
                && let Err(e) = photo_service::scan_and_store(
                    &state.db,
                    &data_root,
                    &user.user_id,
                    &entry.id,
                    &entry.created_at,
                )
                .await
            {
                tracing::warn!(error = %e, file_id = %entry.id, "{}", crate::log_text!(PhotoMetaFailed));
            }
            // 机型、GPS、动图、内容哈希在后台惰性读取（一次一张），不拖慢上传响应。
            if entry.is_image() {
                photo_service::spawn_extra_scan(
                    state.db.clone(),
                    data_root.clone(),
                    user.user_id.clone(),
                    entry.id.clone(),
                    entry.mime_type.clone(),
                );
            }
            let response = FileResponse::from(entry);
            let file_path = file_service::full_path(
                &state.db,
                &user.user_id,
                response.parent_id.as_deref(),
                &response.name,
            )
            .await
            .unwrap_or_else(|_| "?".into());
            crate::audit!(
                info,
                "file.upload",
                "success",
                file_id = %response.id,
                file_name = %response.name,
                file_path = %file_path,
                size_bytes = response.size_bytes,
                "{}", crate::log_text!(FileUploaded)
            );
            state.events.notify(
                &user.user_id,
                FileChangeEvent {
                    kind: ChangeKind::Created,
                    parent_ids: vec![response.parent_id.clone()],
                    file: Some(response.clone()),
                },
            );
            Ok((StatusCode::CREATED, ApiResponse::new(response)))
        }
        Err(e) => Err(e),
    }
}

fn is_account_changed(e: &AppError) -> bool {
    matches!(e, AppError::CodedConflict(ACCOUNT_CHANGED, _))
}

/// 把上传的文件部分写到 `path`，写入的字节数累加到 `size`。
async fn write_part(
    field: &mut Field<'_>,
    path: &std::path::Path,
    size: &mut i64,
    max_bytes: i64,
) -> AppResult<()> {
    if let Some(dir) = path.parent() {
        tokio::fs::create_dir_all(dir).await?;
    }
    let mut out = tokio::fs::File::create(path).await?;
    while let Some(chunk) = field
        .chunk()
        .await
        .map_err(|e| multipart_error(e, "文件流读取失败"))?
    {
        *size += chunk.len() as i64;
        if *size > max_bytes {
            return Err(AppError::PayloadTooLarge);
        }
        out.write_all(&chunk).await?;
    }
    out.flush().await?;
    Ok(())
}

/// multipart 读取失败的错误映射：请求体超过大小限制（分块上传无 Content-Length 时
/// 在流中途触发）返回 413，其余为 400。
fn multipart_error(e: axum::extract::multipart::MultipartError, msg: &str) -> AppError {
    if e.status() == StatusCode::PAYLOAD_TOO_LARGE {
        AppError::PayloadTooLarge
    } else {
        AppError::BadRequest(msg.into())
    }
}

/// 上传中的物理文件守卫：drop 时删除文件（同步删除，保证 future 被取消时也会执行）。
/// 落库成功后将内部路径置为 `None` 解除。
struct PartialFileGuard(Option<std::path::PathBuf>);

impl Drop for PartialFileGuard {
    fn drop(&mut self) {
        if let Some(path) = self.0.take() {
            let _ = std::fs::remove_file(path);
        }
    }
}

#[allow(clippy::too_many_arguments)]
async fn finalize_upload(
    state: &AppState,
    owner_id: &str,
    file_id: &str,
    parent_id: Option<&str>,
    name: Option<String>,
    wrote_file: bool,
    size_bytes: i64,
    physical_path: &std::path::Path,
    modified_at: Option<DateTime<Utc>>,
    given: photo_service::GivenMeta,
) -> AppResult<FileEntry> {
    if !wrote_file {
        return Err(AppError::BadRequest("缺少 file 字段".into()));
    }
    let name = name.ok_or_else(|| AppError::BadRequest("缺少文件名".into()))?;
    file_service::validate_name(&name)?;
    file_service::validate_parent(&state.db, owner_id, parent_id).await?;
    let mime = file_service::guess_mime(&name);
    let path_str = physical_path.to_string_lossy().to_string();
    // 拍摄时间与地点只对图片有意义。
    let is_image = mime
        .as_deref()
        .is_some_and(|m| m.starts_with(IMAGE_MIME_PREFIX));
    let given = if is_image {
        given
    } else {
        photo_service::GivenMeta::default()
    };

    file_service::insert_entry(
        &state.db,
        file_id,
        owner_id,
        parent_id,
        &state.drive_id,
        &name,
        FILE_TYPE_FILE,
        size_bytes,
        mime.as_deref(),
        Some(&path_str),
        modified_at,
        &given,
    )
    .await
}

/// GET /files/:id/download  强制另存（`Content-Disposition: attachment`）。
#[utoipa::path(
    get,
    path = "/files/{id}/download",
    tag = "files",
    params(("id" = String, Path, description = "文件 id")),
    responses(
        (status = 200, description = "文件内容", content_type = "application/octet-stream", body = [u8],
         headers(
             ("Content-Disposition" = String, description = "attachment; filename*=UTF-8''<name>"),
             ("Content-Length" = i64),
             ("Accept-Ranges" = String, description = "bytes"),
         )),
        (status = 206, description = "部分内容（响应 Range 请求）", content_type = "application/octet-stream", body = [u8],
         headers(("Content-Range" = String, description = "bytes {start}-{end}/{total}"))),
        (status = 400, description = "资料夹不能下载", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "文件不存在", body = ErrorResponse),
        (status = 416, description = "Range 不满足"),
        (status = 503, description = "外接硬盘不可用", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn download(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath(id): AxumPath<String>,
    headers: HeaderMap,
) -> AppResult<Response> {
    let entry = file_service::get_owned(&state.db, &user.user_id, &id).await?;
    let range = range_header(&headers);
    let response = stream_file(
        &state,
        &user.user_id,
        &entry,
        Disposition::Attachment,
        range,
    )
    .await?;
    // "success" 指传输已授权并开始，非「字节已全部送达」——响应体是流式的，
    // handler 返回时并不知道客户端是否真正读完。
    let file_path = file_service::full_path(
        &state.db,
        &user.user_id,
        entry.parent_id.as_deref(),
        &entry.name,
    )
    .await
    .unwrap_or_else(|_| "?".into());
    crate::audit!(
        info,
        "file.download",
        "success",
        file_id = %entry.id,
        file_name = %entry.name,
        file_path = %file_path,
        size_bytes = entry.size_bytes,
        "{}", crate::log_text!(FileDownloaded)
    );
    Ok(response)
}

/// GET /files/:id/raw  内联预览（`Content-Disposition: inline`），支持 HTTP Range，
/// 用于图片/音频/视频在前端直接渲染（`<img>` / `<audio>` / `<video>`）而非触发下载。
///
/// 音视频播放正是依赖此处已有的两个特性：
/// - 单段 Range（`bytes=start-end` / `start-` / `-suffix`），支持拖动进度条与
///   Safari 探测式的 `bytes=0-1` 首次请求；
/// - 流式响应体，播放大文件不会把整个文件读入内存。
///
/// 两端调用方式：
/// - **Web**：`<video controls src="/api/v1/files/{id}/raw">` /
///   `<audio controls src="...">`，同源请求会自动携带 `auth_token` Cookie；
/// - **Flutter**：`video_player` 的 `VideoPlayerController.networkUrl(uri,
///   httpHeaders: {'Authorization': 'Bearer <jwt>'})`，或 `just_audio` 的
///   `AudioSource.uri(uri, headers: {...})`。
///
/// 鉴权与其他端点一致（Cookie 优先，回退 Bearer）——刻意不做成公开端点：
/// 文件 id 一旦出现在 `<img src>` 中就可能通过浏览器历史/Referer/日志泄露，
/// 公开等同于签发一个永不过期、不可撤销的访问凭证，会破坏多账户隔离。
/// 真正需要「任何人可查看」的场景请使用 `/public/shares/{token}`
/// （该端点当前仅支持下载，暂不支持内联播放）。
#[utoipa::path(
    get,
    path = "/files/{id}/raw",
    tag = "files",
    params(("id" = String, Path, description = "文件 id")),
    responses(
        (status = 200, description = "文件内容（内联）", content_type = "application/octet-stream", body = [u8],
         headers(("Accept-Ranges" = String, description = "bytes"))),
        (status = 206, description = "部分内容（响应 Range 请求，用于视频拖动/大图渐进加载）",
         content_type = "application/octet-stream", body = [u8],
         headers(("Content-Range" = String, description = "bytes {start}-{end}/{total}"))),
        (status = 400, description = "资料夹不能预览", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "文件不存在", body = ErrorResponse),
        (status = 416, description = "Range 不满足"),
        (status = 503, description = "外接硬盘不可用", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn raw(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath(id): AxumPath<String>,
    headers: HeaderMap,
) -> AppResult<Response> {
    let entry = file_service::get_owned(&state.db, &user.user_id, &id).await?;
    let range = range_header(&headers);
    let response = stream_file(&state, &user.user_id, &entry, Disposition::Inline, range).await?;
    // 路径刻意不解析：媒体拖动每次都是新请求，避免每次 seek 都触发一次路径回溯查询。
    crate::audit!(
        info,
        "file.raw",
        "success",
        file_id = %entry.id,
        file_name = %entry.name,
        size_bytes = entry.size_bytes,
        "{}", crate::log_text!(FileViewed)
    );
    Ok(response)
}

/// PUT /files/:id/content  整体替换文本文件内容（网页 Markdown 编辑器保存）。
///
/// 请求体即新内容（UTF-8）；`If-Match` 必填，值为最后一次拿到的 `updated_at`
/// （带不带引号都行），别处已改过则 412，调用方应提示用户后再决定是否覆盖。
#[utoipa::path(
    put,
    path = "/files/{id}/content",
    tag = "files",
    params(
        ("id" = String, Path, description = "文件 id"),
        ("If-Match" = String, Header, description = "文件当前的 updated_at（来自 FileResponse）"),
    ),
    request_body(content = String, content_type = "text/plain", description = "新的完整内容（UTF-8，最大 5 MiB）"),
    responses(
        (status = 200, description = "已保存；返回新的元数据（updated_at 即下一次的 If-Match）", body = ApiResponse<FileResponse>),
        (status = 400, description = "资料夹、非文本文件或内容不是合法 UTF-8", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "文件不存在、在回收站或不属于当前账户", body = ErrorResponse),
        (status = 409, description = "X-Account-Id 与当前账户不符（code=ACCOUNT_CHANGED），内容不动", body = ErrorResponse),
        (status = 412, description = "If-Match 与当前版本不一致（code=PRECONDITION_FAILED）", body = ErrorResponse),
        (status = 413, description = "内容超过 5 MiB（code=PAYLOAD_TOO_LARGE）", body = ErrorResponse),
        (status = 428, description = "缺少 If-Match（code=PRECONDITION_REQUIRED）", body = ErrorResponse),
        (status = 503, description = "外接硬盘不可用", body = ErrorResponse),
        (status = 507, description = "硬盘剩余空间不足（code=INSUFFICIENT_STORAGE）", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn save_content(
    State(state): State<AppState>,
    user: Result<AuthUser, AppError>,
    AxumPath(id): AxumPath<String>,
    headers: HeaderMap,
    body: Body,
) -> AppResult<ApiResponse<FileResponse>> {
    let user = match user {
        Ok(user) => user,
        Err(e) => {
            // 同上传：账户不符时先读完请求体（上限即可保存的大小），客户端才读得到 409。
            if is_account_changed(&e) {
                let _ = axum::body::to_bytes(body, file_service::MAX_CONTENT_BYTES).await;
            }
            return Err(e);
        }
    };
    let _activity = state.activity.begin();
    let version = headers
        .get(IF_MATCH)
        .and_then(|v| v.to_str().ok())
        .map(|v| v.trim().trim_matches('"'))
        .ok_or(AppError::PreconditionRequired)?;
    let data_root = state.drive_manager.require_data_root().await?;
    // 先确认文件归属再读请求体，别人的 id 不会让服务器白读 5 MiB。
    file_service::get_owned(&state.db, &user.user_id, &id).await?;
    let bytes = axum::body::to_bytes(body, file_service::MAX_CONTENT_BYTES)
        .await
        .map_err(|_| AppError::PayloadTooLarge)?;
    if std::str::from_utf8(&bytes).is_err() {
        return Err(AppError::BadRequest("内容必须是 UTF-8 文本".into()));
    }
    let entry =
        file_service::replace_content(&state.db, &data_root, &user.user_id, &id, version, &bytes)
            .await?;
    let response = FileResponse::from(entry);
    let file_path = file_service::full_path(
        &state.db,
        &user.user_id,
        response.parent_id.as_deref(),
        &response.name,
    )
    .await
    .unwrap_or_else(|_| "?".into());
    crate::audit!(
        info,
        "file.save_content",
        "success",
        file_id = %response.id,
        file_name = %response.name,
        file_path = %file_path,
        size_bytes = response.size_bytes,
        "{}", crate::log_text!(FileContentSaved)
    );
    state.events.notify(
        &user.user_id,
        FileChangeEvent {
            kind: ChangeKind::Updated,
            parent_ids: vec![response.parent_id.clone()],
            file: Some(response.clone()),
        },
    );
    Ok(ApiResponse::new(response))
}

/// GET /files/:id/thumbnail?size=256  图片缩略图（JPEG，磁盘缓存），用于画廊网格。
#[utoipa::path(
    get,
    path = "/files/{id}/thumbnail",
    tag = "files",
    params(("id" = String, Path, description = "文件 id"), ThumbnailQuery),
    responses(
        (status = 200, description = "缩略图", content_type = "image/jpeg", body = [u8]),
        (status = 400, description = "非图片文件或 size 不在允许范围内", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "文件不存在", body = ErrorResponse),
        (status = 503, description = "外接硬盘不可用", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn thumbnail(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath(id): AxumPath<String>,
    Query(q): Query<ThumbnailQuery>,
) -> AppResult<Response> {
    let entry = file_service::get_owned(&state.db, &user.user_id, &id).await?;
    thumbnail_response(&state, &user.user_id, &entry, q.size, None).await
}

/// 生成（或取缓存）缩略图响应。供本人访问与收件人访问共用；
/// `owner_id` 是文件所有者，决定物理路径与缓存目录。
pub async fn thumbnail_response(
    state: &AppState,
    owner_id: &str,
    entry: &FileEntry,
    size: u32,
    public: Option<&PublicGate>,
) -> AppResult<Response> {
    let data_root = state.drive_manager.require_data_root().await?;
    let bytes = thumbnail_service::get_or_create(&data_root, owner_id, entry, size, public).await?;
    // 公开链接停止后，访客浏览器里的小图不能留很久。
    let cache_control = if public.is_some() {
        "private, max-age=3600"
    } else {
        "private, max-age=31536000, immutable"
    };

    let response = Response::builder()
        .status(StatusCode::OK)
        .header(CONTENT_TYPE, "image/jpeg")
        .header(CONTENT_LENGTH, bytes.len())
        .header(CONTENT_DISPOSITION, "inline")
        .header(CACHE_CONTROL, cache_control)
        .body(Body::from(bytes))
        .map_err(|e| AppError::Other(anyhow::anyhow!("构造响应失败: {e}")))?;
    Ok(response.into_response())
}

/// PATCH /files/:id  重命名
#[utoipa::path(
    patch,
    path = "/files/{id}",
    tag = "files",
    params(("id" = String, Path, description = "文件/资料夹 id")),
    request_body = RenameDto,
    responses(
        (status = 200, description = "重命名成功", body = ApiResponse<FileResponse>),
        (status = 400, description = "名称不合法", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "文件不存在", body = ErrorResponse),
        (status = 409, description = "已存在同名项目", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn rename(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath(id): AxumPath<String>,
    ApiJson(dto): ApiJson<RenameDto>,
) -> AppResult<ApiResponse<FileResponse>> {
    // 改名前先取旧 entry，供审计日志拼 old_path/change（改名后旧名已不可得）。
    let before = file_service::get_owned(&state.db, &user.user_id, &id).await?;
    let entry = file_service::rename(&state.db, &user.user_id, &id, &dto.name).await?;
    let response = FileResponse::from(entry);

    let old_path = file_service::full_path(
        &state.db,
        &user.user_id,
        before.parent_id.as_deref(),
        &before.name,
    )
    .await
    .unwrap_or_else(|_| "?".into());
    let new_path = file_service::full_path(
        &state.db,
        &user.user_id,
        response.parent_id.as_deref(),
        &response.name,
    )
    .await
    .unwrap_or_else(|_| "?".into());
    crate::audit!(
        info,
        "file.rename",
        "success",
        file_id = %response.id,
        change = %crate::logging::git_rename_notation(&old_path, &new_path),
        old_path = %old_path,
        new_path = %new_path,
        "{}", crate::log_text!(FileRenamed)
    );

    state.events.notify(
        &user.user_id,
        FileChangeEvent {
            kind: ChangeKind::Updated,
            parent_ids: vec![response.parent_id.clone()],
            file: Some(response.clone()),
        },
    );
    Ok(ApiResponse::new(response))
}

/// POST /files/:id/move
#[utoipa::path(
    post,
    path = "/files/{id}/move",
    tag = "files",
    params(("id" = String, Path, description = "文件/资料夹 id")),
    request_body = MoveDto,
    responses(
        (status = 200, description = "移动成功", body = ApiResponse<FileResponse>),
        (status = 400, description = "目标非法或形成环", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "文件或目标目录不存在", body = ErrorResponse),
        (status = 409, description = "目标目录下已存在同名项目", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn move_file(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath(id): AxumPath<String>,
    ApiJson(dto): ApiJson<MoveDto>,
) -> AppResult<ApiResponse<FileResponse>> {
    let before = file_service::get_owned(&state.db, &user.user_id, &id).await?;
    let old_parent_id = before.parent_id.clone();
    // 移动前先拼旧路径——父链尚未改变，移动后再查会得到新链。
    let old_path = file_service::full_path(
        &state.db,
        &user.user_id,
        before.parent_id.as_deref(),
        &before.name,
    )
    .await
    .unwrap_or_else(|_| "?".into());

    let entry = file_service::move_entry(
        &state.db,
        &user.user_id,
        &id,
        dto.target_parent_id.as_deref(),
    )
    .await?;
    let response = FileResponse::from(entry);

    let new_path = file_service::full_path(
        &state.db,
        &user.user_id,
        response.parent_id.as_deref(),
        &response.name,
    )
    .await
    .unwrap_or_else(|_| "?".into());
    crate::audit!(
        info,
        "file.move",
        "success",
        file_id = %response.id,
        change = %crate::logging::git_rename_notation(&old_path, &new_path),
        old_path = %old_path,
        new_path = %new_path,
        "{}", crate::log_text!(FileMoved)
    );

    let mut parent_ids = vec![old_parent_id, response.parent_id.clone()];
    parent_ids.dedup();
    state.events.notify(
        &user.user_id,
        FileChangeEvent {
            kind: ChangeKind::Updated,
            parent_ids,
            file: Some(response.clone()),
        },
    );
    Ok(ApiResponse::new(response))
}

/// DELETE /files/:id  软删除（移入回收站）
#[utoipa::path(
    delete,
    path = "/files/{id}",
    tag = "files",
    params(("id" = String, Path, description = "文件/资料夹 id")),
    responses(
        (status = 200, description = "已移入回收站", body = ApiResponse<OkResponse>),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "文件不存在", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn delete(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath(id): AxumPath<String>,
) -> AppResult<ApiResponse<OkResponse>> {
    let entry = file_service::get_owned(&state.db, &user.user_id, &id).await?;

    // 删除前拼路径（文件此时仍存在，路径可解析；软删后 is_deleted=1 不影响，
    // 但趁 entry 仍在手边一并处理，避免多一次查询）。
    let file_path = file_service::full_path(
        &state.db,
        &user.user_id,
        entry.parent_id.as_deref(),
        &entry.name,
    )
    .await
    .unwrap_or_else(|_| "?".into());

    trash_service::soft_delete_many(
        &state.db,
        state.config.trash_retention_days,
        &user.user_id,
        std::slice::from_ref(&id),
    )
    .await?;

    let response = FileResponse::from(entry);
    crate::audit!(
        info,
        "file.delete",
        "success",
        file_id = %response.id,
        file_name = %response.name,
        file_path = %file_path,
        size_bytes = response.size_bytes,
        "{}", crate::log_text!(FileTrashed)
    );
    state.events.notify(
        &user.user_id,
        FileChangeEvent {
            kind: ChangeKind::Deleted,
            parent_ids: vec![response.parent_id.clone()],
            file: Some(response),
        },
    );
    Ok(ApiResponse::new(OkResponse { ok: true }))
}

/// `POST /files/batch-delete` 请求体。
#[derive(Debug, Deserialize, ToSchema)]
pub struct BatchDeleteDto {
    /// 1 到 1000 个文件/资料夹 id。
    pub ids: Vec<String>,
}

/// `POST /files/batch-delete` 响应体。
#[derive(Debug, Serialize, ToSchema)]
pub struct BatchDeleted {
    /// 每个进了回收站的顶层项目；用 `trash_id` 调 `POST /trash/{id}/restore` 即可撤销。
    pub items: Vec<trash_service::Trashed>,
}

/// POST /files/batch-delete  批量移入回收站（原子：全部成功或一个都不动）。
#[utoipa::path(
    post,
    path = "/files/batch-delete",
    tag = "files",
    request_body = BatchDeleteDto,
    responses(
        (status = 200, description = "已全部移入回收站", body = ApiResponse<BatchDeleted>),
        (status = 400, description = "ids 数量不在 1 到 1000", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "有 id 不存在或不属于当前账户（整批不动）", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn batch_delete(
    State(state): State<AppState>,
    user: AuthUser,
    ApiJson(dto): ApiJson<BatchDeleteDto>,
) -> AppResult<ApiResponse<BatchDeleted>> {
    let items = trash_service::soft_delete_many(
        &state.db,
        state.config.trash_retention_days,
        &user.user_id,
        &dto.ids,
    )
    .await?;
    crate::audit!(
        info,
        "file.batch_delete",
        "success",
        count = items.len(),
        "{}",
        crate::log_text!(FilesBatchTrashed)
    );
    let mut parent_ids: Vec<Option<String>> = items.iter().map(|i| i.parent_id.clone()).collect();
    parent_ids.sort();
    parent_ids.dedup();
    state.events.notify(
        &user.user_id,
        FileChangeEvent {
            kind: ChangeKind::Deleted,
            parent_ids,
            file: None,
        },
    );
    Ok(ApiResponse::new(BatchDeleted { items }))
}

/// POST /files/download  批量打包下载（流式归档，ZIP 或 tar.gz，前端通过 `format` 字段选择）。
///
/// `ids` 可混合文件与资料夹 id，资料夹会递归展开为其全部子孙文件；
/// 每个 id 均按当前用户强制账户隔离校验，任一不存在或非本人所有则整体 404。
/// 响应体为流式生成（边打包边发送），不预先缓冲整个归档，内存占用恒定。
#[utoipa::path(
    post,
    path = "/files/download",
    tag = "files",
    request_body = crate::models::file::DownloadRequest,
    responses(
        (status = 200, description = "归档文件（流式；ZIP 或 tar.gz，取决于请求体 format 字段，默认 ZIP）",
         content_type = "application/octet-stream", body = [u8],
         headers(("Content-Disposition" = String, description = "attachment; filename=\"cloud_home_download.zip|tar.gz\""))),
        (status = 400, description = "ids 为空或未选中任何可下载文件", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "存在不属于本人或不存在的 id", body = ErrorResponse),
        (status = 503, description = "外接硬盘不可用", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn download_archive(
    State(state): State<AppState>,
    user: AuthUser,
    ApiJson(req): ApiJson<crate::models::file::DownloadRequest>,
) -> AppResult<Response> {
    if req.ids.is_empty() {
        return Err(AppError::BadRequest("ids 不能为空".into()));
    }

    let data_root = state.drive_manager.require_data_root().await?;
    let entries =
        file_service::collect_download_entries(&state.db, &data_root, &user.user_id, &req.ids)
            .await?;
    if entries.is_empty() {
        return Err(AppError::BadRequest("未选中任何可下载文件".into()));
    }

    // 校验/展开全部在流开始前完成——响应一旦开始流式输出就无法再改变 HTTP 状态码。
    // 此后打包在独立 task 里进行，handler 不会再收到完成信号，故 result="started"
    // 而非 "success"：这里只保证「已授权、已开始」。
    let format = req.format;
    let count = entries.len() as i64;
    crate::audit!(
        info,
        "file.download_archive",
        "started",
        count,
        format = ?format,
        "{}", crate::log_text!(ArchiveStarted)
    );
    let filename = format!("cloud_home_download{}", format.extension());
    archive_response(
        format,
        format!("attachment; filename=\"{filename}\""),
        archive_body(&state, format, entries, None),
    )
}

/// 归档的字节流响应体（计入在途传输）。
fn archive_body(
    state: &AppState,
    format: DownloadFormat,
    entries: Vec<DownloadEntry>,
    slot: Option<OwnedSemaphorePermit>,
) -> Body {
    Body::from_stream(crate::lifecycle::Tracked::new(
        archive_service::stream_archive(format, entries, slot),
        state.activity.begin(),
    ))
}

fn archive_response(
    format: DownloadFormat,
    disposition_value: String,
    body: Body,
) -> AppResult<Response> {
    Response::builder()
        .status(StatusCode::OK)
        .header(CONTENT_TYPE, format.content_type())
        .header(CONTENT_DISPOSITION, disposition_value)
        .body(body)
        .map(IntoResponse::into_response)
        .map_err(|e| AppError::Other(anyhow::anyhow!("构造响应失败: {e}")))
}

/// 分享里的下载（公开链接与收件人共用）：文件另存（支持 Range），资料夹按 `format` 打包成
/// `<名称>.zip` 或 `<名称>.tar.gz`。
/// 调用方先证明请求者能看 `entry`。`limit` 是公开链接的打包名额，收件人传 `None`。
/// `HEAD` 做完全部检查后只回响应头：不打包、不占名额。
pub async fn shared_download(
    state: &AppState,
    owner_id: &str,
    entry: &FileEntry,
    method: &Method,
    range: Option<&str>,
    format: DownloadFormat,
    limit: Option<&Arc<Semaphore>>,
) -> AppResult<Response> {
    if !entry.is_folder() {
        return stream_file(state, owner_id, entry, Disposition::Attachment, range).await;
    }

    let data_root = state.drive_manager.require_data_root().await?;
    let empty = || AppError::BadRequest("资料夹里没有可下载的文件".into());
    let disposition = format!(
        "attachment; filename*=UTF-8''{}",
        urlencode(&format!("{}{}", entry.name, format.extension()))
    );

    let body = if method == Method::HEAD {
        if limit.is_some_and(|l| l.available_permits() == 0) {
            return Err(AppError::ArchiveBusy);
        }
        let (file_count, _) = file_service::folder_totals(&state.db, owner_id, &entry.id).await?;
        if file_count == 0 {
            return Err(empty());
        }
        // 长度未知的空流：不让框架补一个 `Content-Length: 0`。
        Body::from_stream(futures_lite::stream::empty::<std::io::Result<Vec<u8>>>())
    } else {
        // 名额在遍历资料夹之前就拿到。
        let slot = limit
            .map(|l| l.clone().try_acquire_owned())
            .transpose()
            .map_err(|_| AppError::ArchiveBusy)?;
        let entries = file_service::collect_download_entries(
            &state.db,
            &data_root,
            owner_id,
            std::slice::from_ref(&entry.id),
        )
        .await?;
        if entries.is_empty() {
            return Err(empty());
        }
        archive_body(state, format, entries, slot)
    };
    archive_response(format, disposition, body)
}

/// 从请求头中取出 `Range` 值（若存在）。
pub fn range_header(headers: &HeaderMap) -> Option<&str> {
    headers.get(RANGE).and_then(|v| v.to_str().ok())
}

/// 单段 `Range` 请求头的解析结果。
#[derive(Debug, PartialEq)]
enum RangeResult {
    /// 无 Range 或无法解析（含多段 Range，本实现不支持）——返回完整内容。
    Full,
    /// 合法单段范围（含头尾字节，闭区间）。
    Partial(u64, u64),
    /// Range 请求的起始位置超出文件长度，无法满足。
    Unsatisfiable,
}

/// 解析形如 `bytes=200-1000` / `bytes=200-` / `bytes=-500` 的单段 Range 请求头。
/// 仅支持单段——含逗号的多段请求视为不满足解析条件，退回完整内容（对图片/视频场景足够）。
fn resolve_range(header: Option<&str>, file_len: u64) -> RangeResult {
    let Some(h) = header else {
        return RangeResult::Full;
    };
    let Some(spec) = h.strip_prefix("bytes=") else {
        return RangeResult::Full;
    };
    if spec.contains(',') {
        return RangeResult::Full;
    }
    let Some((start_s, end_s)) = spec.split_once('-') else {
        return RangeResult::Full;
    };

    if start_s.is_empty() {
        // 后缀范围：bytes=-500 表示最后 500 字节。
        let Ok(suffix) = end_s.parse::<u64>() else {
            return RangeResult::Full;
        };
        if suffix == 0 {
            return RangeResult::Full;
        }
        if file_len == 0 {
            return RangeResult::Unsatisfiable;
        }
        let start = file_len.saturating_sub(suffix);
        return RangeResult::Partial(start, file_len - 1);
    }

    let Ok(start) = start_s.parse::<u64>() else {
        return RangeResult::Full;
    };
    if start >= file_len {
        return RangeResult::Unsatisfiable;
    }
    let end = if end_s.is_empty() {
        file_len - 1
    } else {
        match end_s.parse::<u64>() {
            Ok(e) => e.min(file_len - 1),
            Err(_) => return RangeResult::Full,
        }
    };
    if end < start {
        return RangeResult::Full;
    }
    RangeResult::Partial(start, end)
}

/// 以流式方式返回文件内容，支持内联/附件两种 disposition 与 HTTP Range 部分请求。
/// 供本人下载（`download`/`raw`）与公开下载共用。
pub async fn stream_file(
    state: &AppState,
    owner_id: &str,
    entry: &FileEntry,
    disposition: Disposition,
    range: Option<&str>,
) -> AppResult<Response> {
    if entry.is_folder() {
        return Err(AppError::BadRequest("资料夹不能下载".into()));
    }

    let data_root = state.drive_manager.require_data_root().await?;
    let path = path_resolver::file_path(&data_root, owner_id, &entry.id);
    let mime = entry
        .mime_type
        .clone()
        .unwrap_or_else(|| "application/octet-stream".to_string());
    let disposition_kind = match disposition {
        Disposition::Inline => "inline",
        Disposition::Attachment => "attachment",
    };
    let disposition_value = format!(
        "{disposition_kind}; filename*=UTF-8''{}",
        urlencode(&entry.name)
    );
    stream_path(state, &path, mime, disposition_value, range).await
}

/// 以流式方式返回磁盘上的一个文件，支持 HTTP Range。`stream_file` 与转码结果共用。
pub async fn stream_path(
    state: &AppState,
    path: &std::path::Path,
    mime: String,
    disposition_value: String,
    range: Option<&str>,
) -> AppResult<Response> {
    let mut file = tokio::fs::File::open(path)
        .await
        .map_err(|_| AppError::NotFound)?;
    let metadata = file.metadata().await?;
    let file_len = metadata.len();

    match resolve_range(range, file_len) {
        RangeResult::Unsatisfiable => {
            let response = Response::builder()
                .status(StatusCode::RANGE_NOT_SATISFIABLE)
                .header(CONTENT_RANGE, format!("bytes */{file_len}"))
                .body(Body::empty())
                .map_err(|e| AppError::Other(anyhow::anyhow!("构造响应失败: {e}")))?;
            Ok(response.into_response())
        }
        RangeResult::Full => {
            let stream = crate::lifecycle::Tracked::new(
                tokio_util::io::ReaderStream::new(file),
                state.activity.begin(),
            );
            let body = Body::from_stream(stream);
            let response = Response::builder()
                .status(StatusCode::OK)
                .header(CONTENT_TYPE, mime)
                .header(CONTENT_LENGTH, file_len)
                .header(CONTENT_DISPOSITION, disposition_value)
                .header(ACCEPT_RANGES, "bytes")
                .body(body)
                .map_err(|e| AppError::Other(anyhow::anyhow!("构造响应失败: {e}")))?;
            Ok(response.into_response())
        }
        RangeResult::Partial(start, end) => {
            file.seek(std::io::SeekFrom::Start(start)).await?;
            let len = end - start + 1;
            let limited = file.take(len);
            let stream = crate::lifecycle::Tracked::new(
                tokio_util::io::ReaderStream::new(limited),
                state.activity.begin(),
            );
            let body = Body::from_stream(stream);
            let response = Response::builder()
                .status(StatusCode::PARTIAL_CONTENT)
                .header(CONTENT_TYPE, mime)
                .header(CONTENT_LENGTH, len)
                .header(CONTENT_DISPOSITION, disposition_value)
                .header(CONTENT_RANGE, format!("bytes {start}-{end}/{file_len}"))
                .header(ACCEPT_RANGES, "bytes")
                .body(body)
                .map_err(|e| AppError::Other(anyhow::anyhow!("构造响应失败: {e}")))?;
            Ok(response.into_response())
        }
    }
}

/// 最小 URL 编码，用于 Content-Disposition 的 filename*。
fn urlencode(s: &str) -> String {
    let mut out = String::new();
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char)
            }
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::services::file_service::guess_mime;

    const LEN: u64 = 1000;

    #[test]
    fn no_range_header_is_full() {
        assert_eq!(resolve_range(None, LEN), RangeResult::Full);
    }

    #[test]
    fn non_bytes_unit_is_full() {
        assert_eq!(resolve_range(Some("items=0-1"), LEN), RangeResult::Full);
    }

    #[test]
    fn multi_range_is_full() {
        assert_eq!(resolve_range(Some("bytes=0-1,5-6"), LEN), RangeResult::Full);
    }

    #[test]
    fn safari_probe_bytes_0_1() {
        assert_eq!(
            resolve_range(Some("bytes=0-1"), LEN),
            RangeResult::Partial(0, 1)
        );
    }

    #[test]
    fn chrome_initial_bytes_0_dash() {
        assert_eq!(
            resolve_range(Some("bytes=0-"), LEN),
            RangeResult::Partial(0, LEN - 1)
        );
    }

    #[test]
    fn seek_to_offset() {
        assert_eq!(
            resolve_range(Some("bytes=500-"), LEN),
            RangeResult::Partial(500, LEN - 1)
        );
    }

    #[test]
    fn end_past_eof_is_clamped() {
        assert_eq!(
            resolve_range(Some("bytes=0-999999999"), LEN),
            RangeResult::Partial(0, LEN - 1)
        );
    }

    #[test]
    fn suffix_range() {
        assert_eq!(
            resolve_range(Some("bytes=-500"), LEN),
            RangeResult::Partial(LEN - 500, LEN - 1)
        );
    }

    #[test]
    fn suffix_larger_than_file_is_whole_file() {
        assert_eq!(
            resolve_range(Some("bytes=-5000"), LEN),
            RangeResult::Partial(0, LEN - 1)
        );
    }

    #[test]
    fn start_at_eof_is_unsatisfiable() {
        assert_eq!(
            resolve_range(Some("bytes=1000-"), LEN),
            RangeResult::Unsatisfiable
        );
    }

    #[test]
    fn start_past_eof_is_unsatisfiable() {
        assert_eq!(
            resolve_range(Some("bytes=5000-"), LEN),
            RangeResult::Unsatisfiable
        );
    }

    #[test]
    fn any_range_on_empty_file_is_unsatisfiable() {
        assert_eq!(
            resolve_range(Some("bytes=0-"), 0),
            RangeResult::Unsatisfiable
        );
    }

    #[test]
    fn guess_mime_normalizes_apple_audio() {
        assert_eq!(guess_mime("voice.m4a").as_deref(), Some("audio/mp4"));
        assert_eq!(guess_mime("VOICE.M4A").as_deref(), Some("audio/mp4"));
    }

    #[test]
    fn guess_mime_normalizes_apple_video() {
        assert_eq!(guess_mime("clip.m4v").as_deref(), Some("video/mp4"));
    }

    #[test]
    fn guess_mime_passes_through_standard_types() {
        assert_eq!(guess_mime("movie.mp4").as_deref(), Some("video/mp4"));
        assert_eq!(guess_mime("song.mp3").as_deref(), Some("audio/mpeg"));
    }

    #[test]
    fn guess_mime_none_without_extension() {
        assert_eq!(guess_mime("README"), None);
    }
}
