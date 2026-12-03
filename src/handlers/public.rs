//! 公开分享端点（无需认证）。

use axum::extract::{Path as AxumPath, State};
use axum::http::header::RANGE;
use axum::http::{HeaderMap, StatusCode};
use axum::response::Response;

use crate::error::{AppError, AppResult, ErrorResponse};
use crate::handlers::files::{self, Disposition};
use crate::handlers::media;
use crate::handlers::subtitles::{self, SubtitleList};
use crate::models::file::FileEntry;
use crate::models::share::PublicShareResponse;
use crate::openapi::ApiResponse;
use crate::services::media_service::MediaInfo;
use crate::services::share_service;
use crate::services::transcode_service::TranscodeStatus;
use crate::state::AppState;

/// GET /public/shares/:token
#[utoipa::path(
    get,
    path = "/public/shares/{token}",
    tag = "public",
    params(("token" = String, Path, description = "分享令牌")),
    responses(
        (status = 200, description = "分享文件信息", body = ApiResponse<PublicShareResponse>),
        (status = 404, description = "分享不存在", body = ErrorResponse),
        (status = 410, description = "分享已过期", body = ErrorResponse),
    ),
    security()
)]
pub async fn info(
    State(state): State<AppState>,
    AxumPath(token): AxumPath<String>,
) -> AppResult<ApiResponse<PublicShareResponse>> {
    let (share, file, shared_by) = share_service::resolve_public(&state.db, &token).await?;
    crate::audit!(
        info,
        "public.share_view",
        "success",
        share_token_prefix = %token_prefix(&token),
        owner_id = %share.owner_id,
        file_id = %file.id,
        "{}", crate::log_text!(PublicShareViewed)
    );
    let resp = PublicShareResponse {
        name: file.name,
        file_type: file.file_type,
        size_bytes: file.size_bytes,
        mime_type: file.mime_type,
        // 分享绝不外露所有者的资料夹颜色（那是所有者自己的整理标记）。
        color: None,
        can_download: share.can_download != 0,
        shared_by,
    };
    Ok(ApiResponse::new(resp))
}

/// 仅取 token 前 8 字符用于日志——完整 token 是访问凭证，绝不可写入日志文件。
fn token_prefix(token: &str) -> String {
    token.chars().take(8).collect()
}

/// GET /public/shares/:token/download
#[utoipa::path(
    get,
    path = "/public/shares/{token}/download",
    tag = "public",
    params(("token" = String, Path, description = "分享令牌")),
    responses(
        (status = 200, description = "文件内容", content_type = "application/octet-stream", body = [u8],
         headers(
             ("Content-Disposition" = String, description = "attachment; filename*=UTF-8''<name>"),
             ("Content-Length" = i64),
             ("Accept-Ranges" = String, description = "bytes"),
         )),
        (status = 206, description = "部分内容（响应 Range 请求）", content_type = "application/octet-stream", body = [u8],
         headers(("Content-Range" = String, description = "bytes {start}-{end}/{total}"))),
        (status = 403, description = "该分享禁止下载", body = ErrorResponse),
        (status = 404, description = "分享不存在", body = ErrorResponse),
        (status = 410, description = "分享已过期", body = ErrorResponse),
        (status = 416, description = "Range 不满足"),
        (status = 503, description = "外接硬盘不可用", body = ErrorResponse),
    ),
    security()
)]
pub async fn download(
    State(state): State<AppState>,
    AxumPath(token): AxumPath<String>,
    headers: HeaderMap,
) -> AppResult<Response> {
    let (share, file, _shared_by) = share_service::resolve_public(&state.db, &token).await?;

    if share.can_download == 0 {
        crate::audit!(
            warn,
            "public.share_download",
            "failure",
            reason = "download_disabled",
            share_token_prefix = %token_prefix(&token),
            owner_id = %share.owner_id,
            file_id = %file.id,
            "{}", crate::log_text!(ShareDownloadDisabled)
        );
        return Err(AppError::Forbidden);
    }

    let range = headers.get(RANGE).and_then(|v| v.to_str().ok());
    let response = files::stream_file(
        &state,
        &share.owner_id,
        &file,
        Disposition::Attachment,
        range,
    )
    .await?;
    crate::audit!(
        info,
        "public.share_download",
        "success",
        share_token_prefix = %token_prefix(&token),
        owner_id = %share.owner_id,
        file_id = %file.id,
        size_bytes = file.size_bytes,
        "{}", crate::log_text!(PublicShareDownloaded)
    );
    share_service::record_access(&state.db, &share.id).await?;
    Ok(response)
}

/// 公开分享页的「预览类」访问（封面、媒体信息、字幕）：分享有效，且允许下载
/// （禁止下载的分享连预览内容都不外泄）。返回 (文件所有者 id, 文件)。
async fn resolve_viewable(
    state: &AppState,
    token: &str,
    what: &'static str,
) -> AppResult<(String, FileEntry)> {
    let (share, file, _shared_by) = share_service::resolve_public(&state.db, token).await?;
    if share.can_download == 0 {
        crate::audit!(
            warn,
            "public.share_view",
            "failure",
            reason = "download_disabled",
            what,
            share_token_prefix = %token_prefix(token),
            owner_id = %share.owner_id,
            file_id = %file.id,
            "{}", crate::log_text!(ShareDownloadDisabled)
        );
        return Err(AppError::Forbidden);
    }
    crate::audit!(
        info,
        "public.share_view",
        "success",
        what,
        share_token_prefix = %token_prefix(token),
        owner_id = %share.owner_id,
        file_id = %file.id,
        "{}", crate::log_text!(PublicShareViewed)
    );
    Ok((share.owner_id, file))
}

/// GET /public/shares/:token/media
#[utoipa::path(
    get,
    path = "/public/shares/{token}/media",
    tag = "public",
    params(("token" = String, Path, description = "分享令牌")),
    responses(
        (status = 200, description = "音频 / 视频的时长、标签与是否有封面", body = ApiResponse<MediaInfo>),
        (status = 400, description = "不是音频或视频", body = ErrorResponse),
        (status = 403, description = "该分享禁止下载", body = ErrorResponse),
        (status = 404, description = "分享不存在", body = ErrorResponse),
        (status = 410, description = "分享已过期", body = ErrorResponse),
        (status = 503, description = "外接硬盘不可用", body = ErrorResponse),
    ),
    security()
)]
pub async fn media_info(
    State(state): State<AppState>,
    AxumPath(token): AxumPath<String>,
) -> AppResult<ApiResponse<MediaInfo>> {
    let (owner_id, file) = resolve_viewable(&state, &token, "media").await?;
    media::info_response(&state, &owner_id, &file).await
}

/// GET /public/shares/:token/poster
#[utoipa::path(
    get,
    path = "/public/shares/{token}/poster",
    tag = "public",
    params(("token" = String, Path, description = "分享令牌")),
    responses(
        (status = 200, description = "封面 JPEG", content_type = "image/jpeg", body = [u8]),
        (status = 400, description = "不是音频或视频", body = ErrorResponse),
        (status = 403, description = "该分享禁止下载", body = ErrorResponse),
        (status = 404, description = "分享不存在，或没有封面", body = ErrorResponse),
        (status = 410, description = "分享已过期", body = ErrorResponse),
        (status = 503, description = "外接硬盘不可用", body = ErrorResponse),
    ),
    security()
)]
pub async fn media_poster(
    State(state): State<AppState>,
    AxumPath(token): AxumPath<String>,
) -> AppResult<Response> {
    let (owner_id, file) = resolve_viewable(&state, &token, "poster").await?;
    media::poster_response(&state, &owner_id, &file).await
}

/// GET /public/shares/:token/transcode
#[utoipa::path(
    get,
    path = "/public/shares/{token}/transcode",
    tag = "public",
    params(("token" = String, Path, description = "分享令牌")),
    responses(
        (status = 200, description = "转码状态（同 `GET /files/{id}/transcode`）", body = ApiResponse<TranscodeStatus>),
        (status = 400, description = "不是视频", body = ErrorResponse),
        (status = 403, description = "该分享禁止下载", body = ErrorResponse),
        (status = 404, description = "分享不存在", body = ErrorResponse),
        (status = 410, description = "分享已过期", body = ErrorResponse),
        (status = 503, description = "外接硬盘不可用", body = ErrorResponse),
    ),
    security()
)]
pub async fn transcode_status(
    State(state): State<AppState>,
    AxumPath(token): AxumPath<String>,
) -> AppResult<ApiResponse<TranscodeStatus>> {
    let (owner_id, file) = resolve_viewable(&state, &token, "transcode").await?;
    media::transcode_status_response(&state, &owner_id, &file).await
}

/// POST /public/shares/:token/transcode
#[utoipa::path(
    post,
    path = "/public/shares/{token}/transcode",
    tag = "public",
    params(("token" = String, Path, description = "分享令牌")),
    responses(
        (status = 202, description = "已受理，返回当前状态", body = ApiResponse<TranscodeStatus>),
        (status = 400, description = "不是视频", body = ErrorResponse),
        (status = 403, description = "该分享禁止下载", body = ErrorResponse),
        (status = 404, description = "分享不存在", body = ErrorResponse),
        (status = 409, description = "`TRANSCODE_DISABLED` / `TRANSCODE_NO_FFMPEG` / `TRANSCODE_CODEC_MISSING` / `TRANSCODE_BUSY`", body = ErrorResponse),
        (status = 410, description = "分享已过期", body = ErrorResponse),
        (status = 503, description = "外接硬盘不可用", body = ErrorResponse),
    ),
    security()
)]
pub async fn transcode_start(
    State(state): State<AppState>,
    AxumPath(token): AxumPath<String>,
) -> AppResult<(StatusCode, ApiResponse<TranscodeStatus>)> {
    let (owner_id, file) = resolve_viewable(&state, &token, "transcode").await?;
    media::transcode_start_response(&state, &owner_id, &file).await
}

/// GET /public/shares/:token/transcode/stream
#[utoipa::path(
    get,
    path = "/public/shares/{token}/transcode/stream",
    tag = "public",
    params(("token" = String, Path, description = "分享令牌")),
    responses(
        (status = 200, description = "转好的 video/mp4", content_type = "video/mp4", body = [u8]),
        (status = 206, description = "部分内容（响应 Range 请求）", content_type = "video/mp4", body = [u8]),
        (status = 400, description = "不是视频", body = ErrorResponse),
        (status = 403, description = "该分享禁止下载", body = ErrorResponse),
        (status = 404, description = "分享不存在", body = ErrorResponse),
        (status = 409, description = "`TRANSCODE_NOT_READY`：还没转好", body = ErrorResponse),
        (status = 410, description = "分享已过期", body = ErrorResponse),
        (status = 416, description = "Range 不满足"),
        (status = 503, description = "外接硬盘不可用", body = ErrorResponse),
    ),
    security()
)]
pub async fn transcode_stream(
    State(state): State<AppState>,
    AxumPath(token): AxumPath<String>,
    headers: HeaderMap,
) -> AppResult<Response> {
    let (owner_id, file) = resolve_viewable(&state, &token, "transcode").await?;
    media::transcode_stream_response(&state, &owner_id, &file, &headers).await
}

/// GET /public/shares/:token/subtitles
#[utoipa::path(
    get,
    path = "/public/shares/{token}/subtitles",
    tag = "public",
    params(("token" = String, Path, description = "分享令牌")),
    responses(
        (status = 200, description = "分享者名下、与被分享视频同资料夹同主名的字幕", body = ApiResponse<SubtitleList>),
        (status = 400, description = "被分享的是资料夹", body = ErrorResponse),
        (status = 403, description = "该分享禁止下载", body = ErrorResponse),
        (status = 404, description = "分享不存在", body = ErrorResponse),
        (status = 410, description = "分享已过期", body = ErrorResponse),
    ),
    security()
)]
pub async fn subtitle_list(
    State(state): State<AppState>,
    AxumPath(token): AxumPath<String>,
) -> AppResult<ApiResponse<SubtitleList>> {
    let (owner_id, file) = resolve_viewable(&state, &token, "subtitles").await?;
    subtitles::list_response(&state, &owner_id, &file).await
}

/// GET /public/shares/:token/subtitles/:sid  以 WebVTT 返回字幕
#[utoipa::path(
    get,
    path = "/public/shares/{token}/subtitles/{sid}",
    tag = "public",
    params(
        ("token" = String, Path, description = "分享令牌"),
        ("sid" = String, Path, description = "字幕文件 id（来自字幕列表）"),
    ),
    responses(
        (status = 200, description = "WebVTT 文本", content_type = "text/vtt", body = String),
        (status = 403, description = "该分享禁止下载", body = ErrorResponse),
        (status = 404, description = "分享不存在，或 sid 不是它的字幕", body = ErrorResponse),
        (status = 410, description = "分享已过期", body = ErrorResponse),
        (status = 413, description = "字幕文件超过 5 MiB", body = ErrorResponse),
        (status = 503, description = "外接硬盘不可用", body = ErrorResponse),
    ),
    security()
)]
pub async fn subtitle(
    State(state): State<AppState>,
    AxumPath((token, sid)): AxumPath<(String, String)>,
) -> AppResult<Response> {
    let (owner_id, file) = resolve_viewable(&state, &token, "subtitle").await?;
    subtitles::vtt_response(&state, &owner_id, &file, &sid).await
}
