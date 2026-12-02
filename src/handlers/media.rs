//! 媒体端点（R-076）：能力报告、视频封面与时长、音频标签与封面。
//!
//! 「分享给我」与公开分享页的同名端点在 `shares.rs` / `public.rs`，复用这里的 `info_response`
//! 与 `poster_response`；`owner_id` 永远是文件所有者，调用方先证明请求者能看这个文件。

use axum::body::Body;
use axum::extract::{Path as AxumPath, State};
use axum::http::StatusCode;
use axum::http::header::{CACHE_CONTROL, CONTENT_DISPOSITION, CONTENT_LENGTH, CONTENT_TYPE};
use axum::response::{IntoResponse, Response};

use crate::auth::AuthUser;
use crate::error::{AppError, AppResult, ErrorResponse};
use crate::models::file::FileEntry;
use crate::openapi::ApiResponse;
use crate::services::ffmpeg_service::CapabilitiesReport;
use crate::services::file_service;
use crate::services::media_service::MediaInfo;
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
