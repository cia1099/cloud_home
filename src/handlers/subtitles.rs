//! 字幕端点：列出视频旁边的 `.srt` / `.vtt` 文件，并以 WebVTT 输出（SRT 即时转换）。

use axum::body::Body;
use axum::extract::{Path as AxumPath, State};
use axum::http::StatusCode;
use axum::http::header::{CACHE_CONTROL, CONTENT_TYPE};
use axum::response::{IntoResponse, Response};
use serde::Serialize;
use utoipa::ToSchema;

use crate::auth::AuthUser;
use crate::error::{AppError, AppResult, ErrorResponse};
use crate::models::file::FileEntry;
use crate::openapi::ApiResponse;
use crate::services::file_service;
use crate::services::subtitle_service::{self, Subtitle};
use crate::state::AppState;

/// `GET /files/:id/subtitles` 响应体。
#[derive(Debug, Serialize, ToSchema)]
pub struct SubtitleList {
    pub items: Vec<Subtitle>,
}

/// 取本人名下的非资料夹文件；资料夹没有字幕。
async fn owned_video(state: &AppState, user: &AuthUser, id: &str) -> AppResult<FileEntry> {
    let entry = file_service::get_owned(&state.db, &user.user_id, id).await?;
    if entry.is_folder() {
        return Err(AppError::BadRequest("资料夹没有字幕".into()));
    }
    Ok(entry)
}

/// GET /files/:id/subtitles
#[utoipa::path(
    get,
    path = "/files/{id}/subtitles",
    tag = "files",
    params(("id" = String, Path, description = "视频文件 id")),
    responses(
        (status = 200, description = "同资料夹、同主名的字幕文件", body = ApiResponse<SubtitleList>),
        (status = 400, description = "id 是资料夹", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "文件不存在", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn list(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath(id): AxumPath<String>,
) -> AppResult<ApiResponse<SubtitleList>> {
    let video = owned_video(&state, &user, &id).await?;
    let items = subtitle_service::list_for(&state.db, &user.user_id, &video).await?;
    Ok(ApiResponse::new(SubtitleList { items }))
}

/// GET /files/:id/subtitles/:sid  以 WebVTT 返回字幕（SRT 即时转换）。
#[utoipa::path(
    get,
    path = "/files/{id}/subtitles/{sid}",
    tag = "files",
    params(
        ("id" = String, Path, description = "视频文件 id"),
        ("sid" = String, Path, description = "字幕文件 id（来自字幕列表）"),
    ),
    responses(
        (status = 200, description = "WebVTT 文本", content_type = "text/vtt", body = String),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "视频不存在，或 sid 不是它的字幕", body = ErrorResponse),
        (status = 413, description = "字幕文件超过 5 MiB", body = ErrorResponse),
        (status = 503, description = "外接硬盘不可用", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn get(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath((id, sid)): AxumPath<(String, String)>,
) -> AppResult<Response> {
    let video = owned_video(&state, &user, &id).await?;
    // 只有出现在该视频字幕列表里的 sid 才能读：既限定 owner，也限定「旁边的字幕」。
    let subtitle = subtitle_service::list_for(&state.db, &user.user_id, &video)
        .await?
        .into_iter()
        .find(|s| s.id == sid)
        .ok_or(AppError::NotFound)?;
    let data_root = state.drive_manager.require_data_root().await?;
    let vtt = subtitle_service::read_vtt(&data_root, &user.user_id, &subtitle).await?;
    Response::builder()
        .status(StatusCode::OK)
        .header(CONTENT_TYPE, "text/vtt; charset=utf-8")
        .header(CACHE_CONTROL, "private, no-cache")
        .body(Body::from(vtt))
        .map(IntoResponse::into_response)
        .map_err(|e| AppError::Other(anyhow::anyhow!("构造响应失败: {e}")))
}
