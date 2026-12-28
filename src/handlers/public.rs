//! 公开分享端点（无需认证）。
//!
//! 每个预览 / 下载端点有两个路径：`/public/shares/{token}/…` 指被分享的项目本身，
//! `/public/shares/{token}/files/{file_id}/…` 指分享范围内的某一项；两者共用下面的实现。

use axum::extract::{Path as AxumPath, Query, State};
use axum::http::{HeaderMap, Method, StatusCode};
use axum::response::Response;

use crate::error::{ApiQuery, AppResult, ErrorResponse};
use crate::handlers::files;
use crate::handlers::media;
use crate::handlers::subtitles::{self, SubtitleList};
use crate::models::file::{ArchiveQuery, DownloadFormat, FileEntry, ThumbnailQuery};
use crate::models::share::{PublicShareResponse, SharedFolderQuery, SharedFolderResponse};
use crate::openapi::ApiResponse;
use crate::services::media_service::MediaInfo;
use crate::services::share_service::{self, Shared};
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
    let Shared { share, file, .. } = share_service::resolve_public(&state.db, &token, None).await?;
    let shared_by = share_service::owner_name(&state.db, &share.owner_id).await?;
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
        file_id: file.id,
        name: file.name,
        file_type: file.file_type,
        size_bytes: file.size_bytes,
        mime_type: file.mime_type,
        // 分享绝不外露所有者的资料夹颜色（那是所有者自己的整理标记）。
        color: None,
        shared_by,
    };
    Ok(ApiResponse::new(resp))
}

/// 仅取 token 前 8 字符用于日志——完整 token 是访问凭证，绝不可写入日志文件。
fn token_prefix(token: &str) -> String {
    token.chars().take(8).collect()
}

/// GET /public/shares/:token/files?parent_id=  列出被分享资料夹（或其子资料夹）的内容
#[utoipa::path(
    get,
    path = "/public/shares/{token}/files",
    tag = "public",
    params(("token" = String, Path, description = "分享令牌"), SharedFolderQuery),
    responses(
        (status = 200, description = "子项、路径与当前资料夹的总量", body = ApiResponse<SharedFolderResponse>),
        (status = 400, description = "不是资料夹", body = ErrorResponse),
        (status = 404, description = "分享不存在，或 parent_id 不在分享范围内", body = ErrorResponse),
        (status = 410, description = "分享已过期", body = ErrorResponse),
    ),
    security()
)]
pub async fn children(
    State(state): State<AppState>,
    AxumPath(token): AxumPath<String>,
    Query(q): Query<SharedFolderQuery>,
) -> AppResult<ApiResponse<SharedFolderResponse>> {
    let shared = share_service::resolve_public(&state.db, &token, q.parent_id.as_deref()).await?;
    audit_view(&token, &shared, "list");
    Ok(ApiResponse::new(
        share_service::folder_listing(&state.db, shared).await?,
    ))
}

/// GET /public/shares/:token/download
#[utoipa::path(
    get,
    path = "/public/shares/{token}/download",
    tag = "public",
    params(("token" = String, Path, description = "分享令牌"), ArchiveQuery),
    responses(
        (status = 200, description = "文件内容；资料夹是 `<名称>.zip`（application/zip）或 `?format=tar.gz` 的 `<名称>.tar.gz`（application/gzip），流式，不支持 Range。`HEAD` 只做检查并回响应头", content_type = "application/octet-stream", body = [u8],
         headers(
             ("Content-Disposition" = String, description = "attachment; filename*=UTF-8''<name>"),
             ("Content-Length" = i64),
             ("Accept-Ranges" = String, description = "bytes"),
         )),
        (status = 206, description = "部分内容（响应 Range 请求）", content_type = "application/octet-stream", body = [u8],
         headers(("Content-Range" = String, description = "bytes {start}-{end}/{total}"))),
        (status = 400, description = "资料夹里没有文件，或 format 不认识", body = ErrorResponse),
        (status = 404, description = "分享不存在", body = ErrorResponse),
        (status = 410, description = "分享已过期", body = ErrorResponse),
        (status = 416, description = "Range 不满足"),
        (status = 429, description = "`ARCHIVE_BUSY`：同时打包的下载已满（带 `Retry-After`）", body = ErrorResponse),
        (status = 503, description = "外接硬盘不可用", body = ErrorResponse),
    ),
    security()
)]
pub async fn download(
    State(state): State<AppState>,
    AxumPath(token): AxumPath<String>,
    ApiQuery(q): ApiQuery<ArchiveQuery>,
    method: Method,
    headers: HeaderMap,
) -> AppResult<Response> {
    download_response(&state, &token, None, q.format, &method, &headers).await
}

/// GET /public/shares/:token/files/:file_id/download
#[utoipa::path(
    get,
    path = "/public/shares/{token}/files/{file_id}/download",
    tag = "public",
    params(("token" = String, Path, description = "分享令牌"), ("file_id" = String, Path, description = "被分享项目或其后代的 id"), ArchiveQuery),
    responses(
        (status = 200, description = "文件内容；资料夹是 `<名称>.zip`（application/zip）或 `?format=tar.gz` 的 `<名称>.tar.gz`（application/gzip），流式，不支持 Range。`HEAD` 只做检查并回响应头", content_type = "application/octet-stream", body = [u8],
         headers(
             ("Content-Disposition" = String, description = "attachment; filename*=UTF-8''<name>"),
             ("Content-Length" = i64),
             ("Accept-Ranges" = String, description = "bytes"),
         )),
        (status = 206, description = "部分内容（响应 Range 请求）", content_type = "application/octet-stream", body = [u8],
         headers(("Content-Range" = String, description = "bytes {start}-{end}/{total}"))),
        (status = 400, description = "资料夹里没有文件，或 format 不认识", body = ErrorResponse),
        (status = 404, description = "分享不存在", body = ErrorResponse),
        (status = 410, description = "分享已过期", body = ErrorResponse),
        (status = 416, description = "Range 不满足"),
        (status = 429, description = "`ARCHIVE_BUSY`：同时打包的下载已满（带 `Retry-After`）", body = ErrorResponse),
        (status = 503, description = "外接硬盘不可用", body = ErrorResponse),
    ),
    security()
)]
pub async fn file_download(
    State(state): State<AppState>,
    AxumPath((token, file_id)): AxumPath<(String, String)>,
    ApiQuery(q): ApiQuery<ArchiveQuery>,
    method: Method,
    headers: HeaderMap,
) -> AppResult<Response> {
    download_response(&state, &token, Some(&file_id), q.format, &method, &headers).await
}

/// 两个下载路径的实现。`HEAD` 是前端的预检，不计访问次数。
async fn download_response(
    state: &AppState,
    token: &str,
    file_id: Option<&str>,
    format: DownloadFormat,
    method: &Method,
    headers: &HeaderMap,
) -> AppResult<Response> {
    let Shared { share, file, .. } =
        share_service::resolve_public(&state.db, token, file_id).await?;
    let response = files::shared_download(
        state,
        &share.owner_id,
        &file,
        method,
        files::range_header(headers),
        format,
        Some(&state.public_archives),
    )
    .await?;
    if method != Method::HEAD {
        crate::audit!(
            info,
            "public.share_download",
            "success",
            share_token_prefix = %token_prefix(token),
            owner_id = %share.owner_id,
            file_id = %file.id,
            size_bytes = file.size_bytes,
            "{}", crate::log_text!(PublicShareDownloaded)
        );
        share_service::record_access(&state.db, &share.id).await?;
    }
    Ok(response)
}

/// 公开访问的查看类审计行。
fn audit_view(token: &str, shared: &Shared, what: &'static str) {
    crate::audit!(
        info,
        "public.share_view",
        "success",
        what,
        share_token_prefix = %token_prefix(token),
        owner_id = %shared.share.owner_id,
        file_id = %shared.file.id,
        "{}", crate::log_text!(PublicShareViewed)
    );
}

/// 预览类访问（封面、媒体信息、转码、字幕）。返回 (文件所有者 id, 文件)。
async fn resolve_viewable(
    state: &AppState,
    token: &str,
    file_id: Option<&str>,
    what: &'static str,
) -> AppResult<(String, FileEntry)> {
    let shared = share_service::resolve_public(&state.db, token, file_id).await?;
    audit_view(token, &shared, what);
    Ok((shared.share.owner_id, shared.file))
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
    let (owner_id, file) = resolve_viewable(&state, &token, None, "media").await?;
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
    let (owner_id, file) = resolve_viewable(&state, &token, None, "poster").await?;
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
    let (owner_id, file) = resolve_viewable(&state, &token, None, "transcode").await?;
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
    let (owner_id, file) = resolve_viewable(&state, &token, None, "transcode").await?;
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
    let (owner_id, file) = resolve_viewable(&state, &token, None, "transcode").await?;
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
        (status = 404, description = "分享不存在", body = ErrorResponse),
        (status = 410, description = "分享已过期", body = ErrorResponse),
    ),
    security()
)]
pub async fn subtitle_list(
    State(state): State<AppState>,
    AxumPath(token): AxumPath<String>,
) -> AppResult<ApiResponse<SubtitleList>> {
    let (owner_id, file) = resolve_viewable(&state, &token, None, "subtitles").await?;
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
    let (owner_id, file) = resolve_viewable(&state, &token, None, "subtitle").await?;
    subtitles::vtt_response(&state, &owner_id, &file, &sid).await
}

/// GET /public/shares/:token/files/:file_id/media
#[utoipa::path(
    get,
    path = "/public/shares/{token}/files/{file_id}/media",
    tag = "public",
    params(("token" = String, Path, description = "分享令牌"), ("file_id" = String, Path, description = "被分享项目或其后代的 id")),
    responses(
        (status = 200, description = "音频 / 视频的时长、标签与是否有封面", body = ApiResponse<MediaInfo>),
        (status = 400, description = "不是音频或视频", body = ErrorResponse),
        (status = 404, description = "分享不存在，或 file_id 不在分享范围内", body = ErrorResponse),
        (status = 410, description = "分享已过期", body = ErrorResponse),
        (status = 503, description = "外接硬盘不可用", body = ErrorResponse),
    ),
    security()
)]
pub async fn file_media_info(
    State(state): State<AppState>,
    AxumPath((token, file_id)): AxumPath<(String, String)>,
) -> AppResult<ApiResponse<MediaInfo>> {
    let (owner_id, file) = resolve_viewable(&state, &token, Some(&file_id), "media").await?;
    media::info_response(&state, &owner_id, &file).await
}

/// GET /public/shares/:token/files/:file_id/poster
#[utoipa::path(
    get,
    path = "/public/shares/{token}/files/{file_id}/poster",
    tag = "public",
    params(("token" = String, Path, description = "分享令牌"), ("file_id" = String, Path, description = "被分享项目或其后代的 id")),
    responses(
        (status = 200, description = "封面 JPEG", content_type = "image/jpeg", body = [u8]),
        (status = 400, description = "不是音频或视频", body = ErrorResponse),
        (status = 404, description = "分享不存在，或 file_id 不在分享范围内，或没有封面", body = ErrorResponse),
        (status = 410, description = "分享已过期", body = ErrorResponse),
        (status = 503, description = "外接硬盘不可用", body = ErrorResponse),
    ),
    security()
)]
pub async fn file_media_poster(
    State(state): State<AppState>,
    AxumPath((token, file_id)): AxumPath<(String, String)>,
) -> AppResult<Response> {
    let (owner_id, file) = resolve_viewable(&state, &token, Some(&file_id), "poster").await?;
    media::poster_response(&state, &owner_id, &file).await
}

/// GET /public/shares/:token/files/:file_id/transcode
#[utoipa::path(
    get,
    path = "/public/shares/{token}/files/{file_id}/transcode",
    tag = "public",
    params(("token" = String, Path, description = "分享令牌"), ("file_id" = String, Path, description = "被分享项目或其后代的 id")),
    responses(
        (status = 200, description = "转码状态（同 `GET /files/{id}/transcode`）", body = ApiResponse<TranscodeStatus>),
        (status = 400, description = "不是视频", body = ErrorResponse),
        (status = 404, description = "分享不存在，或 file_id 不在分享范围内", body = ErrorResponse),
        (status = 410, description = "分享已过期", body = ErrorResponse),
        (status = 503, description = "外接硬盘不可用", body = ErrorResponse),
    ),
    security()
)]
pub async fn file_transcode_status(
    State(state): State<AppState>,
    AxumPath((token, file_id)): AxumPath<(String, String)>,
) -> AppResult<ApiResponse<TranscodeStatus>> {
    let (owner_id, file) = resolve_viewable(&state, &token, Some(&file_id), "transcode").await?;
    media::transcode_status_response(&state, &owner_id, &file).await
}

/// POST /public/shares/:token/files/:file_id/transcode
#[utoipa::path(
    post,
    path = "/public/shares/{token}/files/{file_id}/transcode",
    tag = "public",
    params(("token" = String, Path, description = "分享令牌"), ("file_id" = String, Path, description = "被分享项目或其后代的 id")),
    responses(
        (status = 202, description = "已受理，返回当前状态", body = ApiResponse<TranscodeStatus>),
        (status = 400, description = "不是视频", body = ErrorResponse),
        (status = 404, description = "分享不存在，或 file_id 不在分享范围内", body = ErrorResponse),
        (status = 409, description = "`TRANSCODE_DISABLED` / `TRANSCODE_NO_FFMPEG` / `TRANSCODE_CODEC_MISSING` / `TRANSCODE_BUSY`", body = ErrorResponse),
        (status = 410, description = "分享已过期", body = ErrorResponse),
        (status = 503, description = "外接硬盘不可用", body = ErrorResponse),
    ),
    security()
)]
pub async fn file_transcode_start(
    State(state): State<AppState>,
    AxumPath((token, file_id)): AxumPath<(String, String)>,
) -> AppResult<(StatusCode, ApiResponse<TranscodeStatus>)> {
    let (owner_id, file) = resolve_viewable(&state, &token, Some(&file_id), "transcode").await?;
    media::transcode_start_response(&state, &owner_id, &file).await
}

/// GET /public/shares/:token/files/:file_id/transcode/stream
#[utoipa::path(
    get,
    path = "/public/shares/{token}/files/{file_id}/transcode/stream",
    tag = "public",
    params(("token" = String, Path, description = "分享令牌"), ("file_id" = String, Path, description = "被分享项目或其后代的 id")),
    responses(
        (status = 200, description = "转好的 video/mp4", content_type = "video/mp4", body = [u8]),
        (status = 206, description = "部分内容（响应 Range 请求）", content_type = "video/mp4", body = [u8]),
        (status = 400, description = "不是视频", body = ErrorResponse),
        (status = 404, description = "分享不存在，或 file_id 不在分享范围内", body = ErrorResponse),
        (status = 409, description = "`TRANSCODE_NOT_READY`：还没转好", body = ErrorResponse),
        (status = 410, description = "分享已过期", body = ErrorResponse),
        (status = 416, description = "Range 不满足"),
        (status = 503, description = "外接硬盘不可用", body = ErrorResponse),
    ),
    security()
)]
pub async fn file_transcode_stream(
    State(state): State<AppState>,
    AxumPath((token, file_id)): AxumPath<(String, String)>,
    headers: HeaderMap,
) -> AppResult<Response> {
    let (owner_id, file) = resolve_viewable(&state, &token, Some(&file_id), "transcode").await?;
    media::transcode_stream_response(&state, &owner_id, &file, &headers).await
}

/// GET /public/shares/:token/files/:file_id/subtitles
#[utoipa::path(
    get,
    path = "/public/shares/{token}/files/{file_id}/subtitles",
    tag = "public",
    params(("token" = String, Path, description = "分享令牌"), ("file_id" = String, Path, description = "被分享项目或其后代的 id")),
    responses(
        (status = 200, description = "分享者名下、与被分享视频同资料夹同主名的字幕", body = ApiResponse<SubtitleList>),
        (status = 400, description = "file_id 是资料夹", body = ErrorResponse),
        (status = 404, description = "分享不存在，或 file_id 不在分享范围内", body = ErrorResponse),
        (status = 410, description = "分享已过期", body = ErrorResponse),
    ),
    security()
)]
pub async fn file_subtitle_list(
    State(state): State<AppState>,
    AxumPath((token, file_id)): AxumPath<(String, String)>,
) -> AppResult<ApiResponse<SubtitleList>> {
    let (owner_id, file) = resolve_viewable(&state, &token, Some(&file_id), "subtitles").await?;
    subtitles::list_response(&state, &owner_id, &file).await
}

/// GET /public/shares/:token/files/:file_id/subtitles/:sid  以 WebVTT 返回字幕
#[utoipa::path(
    get,
    path = "/public/shares/{token}/files/{file_id}/subtitles/{sid}",
    tag = "public",
    params(
        ("token" = String, Path, description = "分享令牌"),
        ("file_id" = String, Path, description = "被分享项目或其后代的 id"),
        ("sid" = String, Path, description = "字幕文件 id（来自字幕列表）"),
    ),
    responses(
        (status = 200, description = "WebVTT 文本", content_type = "text/vtt", body = String),
        (status = 404, description = "分享不存在，或 file_id 不在分享范围内，或 sid 不是它的字幕", body = ErrorResponse),
        (status = 410, description = "分享已过期", body = ErrorResponse),
        (status = 413, description = "字幕文件超过 5 MiB", body = ErrorResponse),
        (status = 503, description = "外接硬盘不可用", body = ErrorResponse),
    ),
    security()
)]
pub async fn file_subtitle(
    State(state): State<AppState>,
    AxumPath((token, file_id, sid)): AxumPath<(String, String, String)>,
) -> AppResult<Response> {
    let (owner_id, file) = resolve_viewable(&state, &token, Some(&file_id), "subtitle").await?;
    subtitles::vtt_response(&state, &owner_id, &file, &sid).await
}

/// GET /public/shares/:token/files/:file_id/thumbnail  分享范围内图片的小图（缩略图条用）。
/// 一条缩略图条会发很多次，不记审计、不计访问次数。
#[utoipa::path(
    get,
    path = "/public/shares/{token}/files/{file_id}/thumbnail",
    tag = "public",
    params(("token" = String, Path, description = "分享令牌"), ("file_id" = String, Path, description = "被分享项目或其后代的 id"), ThumbnailQuery),
    responses(
        (status = 200, description = "缩略图（`Cache-Control: private, max-age=3600`）", content_type = "image/jpeg", body = [u8]),
        (status = 400, description = "不是能解开的图片，或 size 不是 64 / 128 / 256（默认 256）", body = ErrorResponse),
        (status = 404, description = "分享不存在，或 file_id 不在分享范围内", body = ErrorResponse),
        (status = 410, description = "分享已过期", body = ErrorResponse),
        (status = 429, description = "`THUMBNAIL_BUSY`：等着生成的缩略图太多（带 `Retry-After`）", body = ErrorResponse),
        (status = 503, description = "外接硬盘不可用", body = ErrorResponse),
    ),
    security()
)]
pub async fn file_thumbnail(
    State(state): State<AppState>,
    AxumPath((token, file_id)): AxumPath<(String, String)>,
    ApiQuery(q): ApiQuery<ThumbnailQuery>,
) -> AppResult<Response> {
    let Shared { share, file, .. } =
        share_service::resolve_public(&state.db, &token, Some(&file_id)).await?;
    files::thumbnail_response(
        &state,
        &share.owner_id,
        &file,
        q.size,
        Some(&state.public_thumbnails),
    )
    .await
}
