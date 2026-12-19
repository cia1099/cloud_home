//! 媒体端点（R-076）：能力报告、视频封面与时长、音频标签与封面。
//!
//! 「分享给我」与公开分享页的同名端点在 `shares.rs` / `public.rs`，复用这里的 `info_response`
//! 与 `poster_response`；`owner_id` 永远是文件所有者，调用方先证明请求者能看这个文件。

use axum::body::Body;
use axum::extract::{Path as AxumPath, State};
use axum::http::header::{CACHE_CONTROL, CONTENT_DISPOSITION, CONTENT_LENGTH, CONTENT_TYPE};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};

use crate::auth::AuthUser;
use crate::error::{AppError, AppResult, ErrorResponse};
use crate::handlers::admin::AdminGuard;
use crate::handlers::files::{self, range_header};
use crate::models::file::FileEntry;
use crate::openapi::ApiResponse;
use crate::services::ffmpeg_install::InstallError;
use crate::services::ffmpeg_service::CapabilitiesReport;
use crate::services::file_service;
use crate::services::media_service::MediaInfo;
use crate::services::transcode_service::TranscodeStatus;
use crate::state::AppState;

/// GET /media/capabilities
#[utoipa::path(
    get,
    path = "/media/capabilities",
    tag = "media",
    responses(
        (status = 200, description = "ffmpeg 来源（system / downloaded / none）、各格式能否读写、各功能是否可用，附大白话说明", body = ApiResponse<CapabilitiesReport>),
        (status = 401, description = "认证失败", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn capabilities(
    State(state): State<AppState>,
    _user: AuthUser,
) -> ApiResponse<CapabilitiesReport> {
    ApiResponse::new(state.media.capabilities())
}

/// POST /admin/media/ffmpeg/install
///
/// 所有者（`ADMIN_PASSWORD` + 内网来源，与 `PUT /update/settings` 同一道 `AdminGuard`）安装固定版本的完整 ffmpeg。
/// 立即返回 202，下载与自检在后台进行；用 `GET /media/capabilities` 的 `install.phase` 观察。
/// 这个端点只动进程级的 ffmpeg 安装目录，不碰用户数据，因此不涉及账户隔离。
#[utoipa::path(
    post,
    path = "/admin/media/ffmpeg/install",
    tag = "media",
    params(("X-Admin-Password" = String, Header, description = "共享运维口令（ADMIN_PASSWORD）")),
    responses(
        (status = 202, description = "已受理；`install.phase` 依次为 downloading → verifying → testing，成功回到 idle 且 `ffmpeg.source` 视情况为 downloaded，失败为 failed 并带 `install.last_error`", body = ApiResponse<CapabilitiesReport>),
        (status = 401, description = "口令缺失或错误", body = ErrorResponse),
        (status = 403, description = "非本机 / 内网调用", body = ErrorResponse),
        (status = 404, description = "未配置 ADMIN_PASSWORD，功能未启用", body = ErrorResponse),
        (status = 409, description = "`FFMPEG_INSTALL_UNAVAILABLE`（这个平台没有可信的固定构建）/ `FFMPEG_INSTALL_IN_PROGRESS` / `FFMPEG_ALREADY_INSTALLED`", body = ErrorResponse),
    )
)]
pub async fn install_ffmpeg(
    State(state): State<AppState>,
    _guard: AdminGuard,
) -> AppResult<(StatusCode, ApiResponse<CapabilitiesReport>)> {
    state.media.installer().start().map_err(|e| match e {
        InstallError::Unavailable => AppError::CodedConflict(
            "FFMPEG_INSTALL_UNAVAILABLE",
            "There is no trusted ffmpeg build for this computer.".into(),
        ),
        InstallError::InProgress => AppError::CodedConflict(
            "FFMPEG_INSTALL_IN_PROGRESS",
            "ffmpeg is already being installed.".into(),
        ),
        InstallError::AlreadyInstalled => AppError::CodedConflict(
            "FFMPEG_ALREADY_INSTALLED",
            "The full ffmpeg is already installed.".into(),
        ),
    })?;
    crate::audit!(
        info,
        "admin.media.ffmpeg_install",
        "accepted",
        "{}",
        crate::log_text!(FfmpegInstallRequested)
    );
    Ok((
        StatusCode::ACCEPTED,
        ApiResponse::new(state.media.capabilities()),
    ))
}

/// 转码状态的响应（`owner_id` 是文件所有者）。
pub async fn transcode_status_response(
    state: &AppState,
    owner_id: &str,
    entry: &FileEntry,
) -> AppResult<ApiResponse<TranscodeStatus>> {
    let data_root = state.drive_manager.require_data_root().await?;
    Ok(ApiResponse::new(
        state
            .media
            .transcoder()
            .status(&data_root, owner_id, entry)?,
    ))
}

/// 开始转码的响应（202；已经好了也是 202，状态为 `ready`）。
pub async fn transcode_start_response(
    state: &AppState,
    owner_id: &str,
    entry: &FileEntry,
) -> AppResult<(StatusCode, ApiResponse<TranscodeStatus>)> {
    let data_root = state.drive_manager.require_data_root().await?;
    let status = state
        .media
        .transcoder()
        .start(&data_root, owner_id, entry)
        .await?;
    crate::audit!(
        info,
        "media.transcode",
        "accepted",
        owner_id = %owner_id,
        file_id = %entry.id,
        "{}", crate::log_text!(TranscodeRequested)
    );
    Ok((StatusCode::ACCEPTED, ApiResponse::new(status)))
}

/// 转好的 MP4 的响应，支持 Range（拖动进度条）。
pub async fn transcode_stream_response(
    state: &AppState,
    owner_id: &str,
    entry: &FileEntry,
    headers: &HeaderMap,
) -> AppResult<Response> {
    let data_root = state.drive_manager.require_data_root().await?;
    let path = state
        .media
        .transcoder()
        .ready_path(&data_root, owner_id, entry)?;
    files::stream_path(
        state,
        &path,
        "video/mp4".into(),
        "inline".into(),
        range_header(headers),
    )
    .await
}

/// GET /files/:id/transcode
#[utoipa::path(
    get,
    path = "/files/{id}/transcode",
    tag = "media",
    params(("id" = String, Path, description = "视频文件 id")),
    responses(
        (status = 200, description = "转码状态：`state` 为 unavailable（`code` = `TRANSCODE_DISABLED` / `TRANSCODE_NO_FFMPEG`）、idle、queued、running（带 `progress`）、ready、failed（`code` = `TRANSCODE_FAILED`）", body = ApiResponse<TranscodeStatus>),
        (status = 400, description = "不是视频", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "文件不存在", body = ErrorResponse),
        (status = 503, description = "外接硬盘不可用", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn transcode_status(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath(id): AxumPath<String>,
) -> AppResult<ApiResponse<TranscodeStatus>> {
    let entry = file_service::get_owned(&state.db, &user.user_id, &id).await?;
    transcode_status_response(&state, &user.user_id, &entry).await
}

/// POST /files/:id/transcode  开始转成 H.264/AAC（幂等）
#[utoipa::path(
    post,
    path = "/files/{id}/transcode",
    tag = "media",
    params(("id" = String, Path, description = "视频文件 id")),
    responses(
        (status = 202, description = "已受理（或已经转好 / 正在转），返回当前状态", body = ApiResponse<TranscodeStatus>),
        (status = 400, description = "不是视频，或文件里没有画面", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "文件不存在", body = ErrorResponse),
        (status = 409, description = "`TRANSCODE_DISABLED`（功能没开）/ `TRANSCODE_NO_FFMPEG` / `TRANSCODE_CODEC_MISSING`（现有 ffmpeg 缺这个文件需要的解码器或编码器，`message` 说明缺什么、是否可以安装完整版）/ `TRANSCODE_BUSY`（队列满）", body = ErrorResponse),
        (status = 503, description = "外接硬盘不可用", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn transcode_start(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath(id): AxumPath<String>,
) -> AppResult<(StatusCode, ApiResponse<TranscodeStatus>)> {
    let entry = file_service::get_owned(&state.db, &user.user_id, &id).await?;
    transcode_start_response(&state, &user.user_id, &entry).await
}

/// GET /files/:id/transcode/stream  转好的 MP4（支持 Range）
#[utoipa::path(
    get,
    path = "/files/{id}/transcode/stream",
    tag = "media",
    params(("id" = String, Path, description = "视频文件 id")),
    responses(
        (status = 200, description = "转好的 video/mp4", content_type = "video/mp4", body = [u8]),
        (status = 206, description = "部分内容（响应 Range 请求）", content_type = "video/mp4", body = [u8]),
        (status = 400, description = "不是视频", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "文件不存在", body = ErrorResponse),
        (status = 409, description = "`TRANSCODE_NOT_READY`：还没转好", body = ErrorResponse),
        (status = 416, description = "Range 不满足"),
        (status = 503, description = "外接硬盘不可用", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn transcode_stream(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath(id): AxumPath<String>,
    headers: HeaderMap,
) -> AppResult<Response> {
    let entry = file_service::get_owned(&state.db, &user.user_id, &id).await?;
    transcode_stream_response(&state, &user.user_id, &entry, &headers).await
}

/// 取（或生成并缓存）媒体信息的响应。
pub async fn info_response(
    state: &AppState,
    owner_id: &str,
    entry: &FileEntry,
) -> AppResult<ApiResponse<MediaInfo>> {
    let data_root = state.drive_manager.require_data_root().await?;
    Ok(ApiResponse::new(
        state.media.info(&data_root, owner_id, entry).await?,
    ))
}

/// 封面 JPEG 的响应；没有封面是 404（前端用 `has_poster` 决定要不要请求）。
pub async fn poster_response(
    state: &AppState,
    owner_id: &str,
    entry: &FileEntry,
) -> AppResult<Response> {
    let data_root = state.drive_manager.require_data_root().await?;
    let bytes = state.media.poster(&data_root, owner_id, entry).await?;
    Response::builder()
        .status(StatusCode::OK)
        .header(CONTENT_TYPE, "image/jpeg")
        .header(CONTENT_LENGTH, bytes.len())
        .header(CONTENT_DISPOSITION, "inline")
        .header(CACHE_CONTROL, "private, max-age=31536000, immutable")
        .body(Body::from(bytes))
        .map(IntoResponse::into_response)
        .map_err(|e| AppError::Other(anyhow::anyhow!("构造响应失败: {e}")))
}

/// GET /files/:id/media
#[utoipa::path(
    get,
    path = "/files/{id}/media",
    tag = "media",
    params(("id" = String, Path, description = "音频或视频文件 id")),
    responses(
        (status = 200, description = "时长、画面尺寸、音频标签、是否有封面；第一次请求时生成并缓存", body = ApiResponse<MediaInfo>),
        (status = 400, description = "不是音频或视频", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "文件不存在", body = ErrorResponse),
        (status = 503, description = "外接硬盘不可用", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn info(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath(id): AxumPath<String>,
) -> AppResult<ApiResponse<MediaInfo>> {
    let entry = file_service::get_owned(&state.db, &user.user_id, &id).await?;
    info_response(&state, &user.user_id, &entry).await
}

/// GET /files/:id/poster
#[utoipa::path(
    get,
    path = "/files/{id}/poster",
    tag = "media",
    params(("id" = String, Path, description = "音频或视频文件 id")),
    responses(
        (status = 200, description = "封面 JPEG（最长边 640 px）", content_type = "image/jpeg", body = [u8]),
        (status = 400, description = "不是音频或视频", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "文件不存在，或没有封面（`has_poster` 为 false）", body = ErrorResponse),
        (status = 503, description = "外接硬盘不可用", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn poster(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath(id): AxumPath<String>,
) -> AppResult<Response> {
    let entry = file_service::get_owned(&state.db, &user.user_id, &id).await?;
    poster_response(&state, &user.user_id, &entry).await
}
