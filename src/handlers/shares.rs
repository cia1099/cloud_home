//! 分享端点（需认证）：公开链接、站内定向分享（收件人）及收件人的只读访问。

use axum::extract::{Path as AxumPath, Query, State};
use axum::http::{HeaderMap, StatusCode};
use axum::response::Response;

use crate::auth::AuthUser;
use crate::error::{ApiJson, AppError, AppResult, ErrorResponse};
use crate::events::ShareNoticeKind;
use crate::handlers::files::{self, Disposition};
use crate::handlers::media;
use crate::handlers::subtitles::{self, SubtitleList};
use crate::models::common::OkResponse;
use crate::models::file::{FileListResponse, FileResponse, ThumbnailQuery};
use crate::models::share::{
    CreateShareDto, ReceivedListQuery, ReceivedShareListResponse, ShareLink, ShareListResponse,
    ShareResponse, UpdateShareDto,
};
use crate::openapi::ApiResponse;
use crate::services::media_service::MediaInfo;
use crate::services::transcode_service::TranscodeStatus;
use crate::services::{file_service, share_service};
use crate::state::AppState;

/// 组装单条分享响应（附带收件人）。
async fn respond(state: &AppState, owner_id: &str, link: ShareLink) -> AppResult<ShareResponse> {
    let mut recipients = share_service::recipients_by_share(&state.db, owner_id).await?;
    let people = recipients.remove(&link.id).unwrap_or_default();
    Ok(ShareResponse::from_link(
        link,
        people,
        &state.config.public_base_url,
    ))
}

/// POST /shares
#[utoipa::path(
    post,
    path = "/shares",
    tag = "shares",
    request_body = CreateShareDto,
    responses(
        (status = 201, description = "分享创建成功；带 recipient_ids 时是站内定向分享（无 token/url）", body = ApiResponse<ShareResponse>),
        (status = 400, description = "expires_at 格式不正确，或 recipient_ids 含无效收件人", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "文件不存在", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn create(
    State(state): State<AppState>,
    user: AuthUser,
    ApiJson(dto): ApiJson<CreateShareDto>,
) -> AppResult<(StatusCode, ApiResponse<ShareResponse>)> {
    let link = share_service::create(&state.db, &user.user_id, &dto).await?;
    let resp = respond(&state, &user.user_id, link).await?;
    crate::audit!(
        info,
        "share.create",
        "success",
        share_id = %resp.id,
        file_id = %resp.file_id,
        share_token_prefix = %resp.token.as_deref().map(token_prefix).unwrap_or_default(),
        recipient_count = resp.recipients.len(),
        expires_at = ?resp.expires_at,
        can_download = resp.can_download,
        "{}", crate::log_text!(ShareCreated)
    );
    for p in &resp.recipients {
        state
            .events
            .notify_share(&p.id, ShareNoticeKind::Received, &resp.id);
    }
    Ok((StatusCode::CREATED, ApiResponse::new(resp)))
}

/// 仅取 token 前 8 字符用于日志——完整 token 是访问凭证，绝不可写入日志文件。
fn token_prefix(token: &str) -> String {
    token.chars().take(8).collect()
}

/// GET /shares
#[utoipa::path(
    get,
    path = "/shares",
    tag = "shares",
    responses(
        (status = 200, description = "自己创建的分享列表（含收件人）", body = ApiResponse<ShareListResponse>),
        (status = 401, description = "认证失败", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn list(
    State(state): State<AppState>,
    user: AuthUser,
) -> AppResult<ApiResponse<ShareListResponse>> {
    let links = share_service::list(&state.db, &user.user_id).await?;
    let mut recipients = share_service::recipients_by_share(&state.db, &user.user_id).await?;
    let items: Vec<ShareResponse> = links
        .into_iter()
        .map(|l| {
            let people = recipients.remove(&l.id).unwrap_or_default();
            ShareResponse::from_link(l, people, &state.config.public_base_url)
        })
        .collect();
    Ok(ApiResponse::new(ShareListResponse { items }))
}

/// PATCH /shares/:id  整组替换定向分享的收件人
#[utoipa::path(
    patch,
    path = "/shares/{id}",
    tag = "shares",
    params(("id" = String, Path, description = "分享 id")),
    request_body = UpdateShareDto,
    responses(
        (status = 200, description = "已更新", body = ApiResponse<ShareResponse>),
        (status = 400, description = "收件人无效、为空，或这是公开链接", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "分享不存在（或不是自己的、已撤销）", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn update(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath(id): AxumPath<String>,
    ApiJson(dto): ApiJson<UpdateShareDto>,
) -> AppResult<ApiResponse<ShareResponse>> {
    let (link, added, removed) =
        share_service::update_recipients(&state.db, &user.user_id, &id, &dto.recipient_ids).await?;
    crate::audit!(
        info,
        "share.update",
        "success",
        share_id = %id,
        added_count = added.len(),
        removed_count = removed.len(),
        "{}", crate::log_text!(ShareRecipientsUpdated)
    );
    for u in &added {
        state.events.notify_share(u, ShareNoticeKind::Received, &id);
    }
    for u in &removed {
        state.events.notify_share(u, ShareNoticeKind::Revoked, &id);
    }
    Ok(ApiResponse::new(
        respond(&state, &user.user_id, link).await?,
    ))
}

/// DELETE /shares/:id  撤销分享（收件人的列表立即不再包含它）
#[utoipa::path(
    delete,
    path = "/shares/{id}",
    tag = "shares",
    params(("id" = String, Path, description = "分享 id")),
    responses(
        (status = 200, description = "已撤销", body = ApiResponse<OkResponse>),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "分享不存在", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn revoke(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath(id): AxumPath<String>,
) -> AppResult<ApiResponse<OkResponse>> {
    let recipients = share_service::revoke(&state.db, &user.user_id, &id).await?;
    crate::audit!(
        info,
        "share.revoke",
        "success",
        share_id = %id,
        recipient_count = recipients.len(),
        "{}", crate::log_text!(ShareRevoked)
    );
    for u in &recipients {
        state.events.notify_share(u, ShareNoticeKind::Revoked, &id);
    }
    Ok(ApiResponse::new(OkResponse { ok: true }))
}

/// GET /shares/received  分享给我的项目（最新在前；已撤销、已过期的不返回）
#[utoipa::path(
    get,
    path = "/shares/received",
    tag = "shares",
    responses(
        (status = 200, description = "收到的分享", body = ApiResponse<ReceivedShareListResponse>),
        (status = 401, description = "认证失败", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn received_list(
    State(state): State<AppState>,
    user: AuthUser,
) -> AppResult<ApiResponse<ReceivedShareListResponse>> {
    let items = share_service::list_received(&state.db, &user.user_id).await?;
    Ok(ApiResponse::new(ReceivedShareListResponse { items }))
}

/// POST /shares/:id/seen  收件人标记已读（`seen_at` 只记第一次）
#[utoipa::path(
    post,
    path = "/shares/{id}/seen",
    tag = "shares",
    params(("id" = String, Path, description = "分享 id")),
    responses(
        (status = 200, description = "已标记", body = ApiResponse<OkResponse>),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "你不是这条分享的收件人", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn seen(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath(id): AxumPath<String>,
) -> AppResult<ApiResponse<OkResponse>> {
    share_service::mark_seen(&state.db, &user.user_id, &id).await?;
    Ok(ApiResponse::new(OkResponse { ok: true }))
}

/// 收件人查看类访问的审计行（收件人的 user_id 由请求 span 自动带上）。
fn audit_view(share: &ShareLink, file_id: &str, what: &'static str) {
    crate::audit!(
        info,
        "share.received_view",
        "success",
        share_id = %share.id,
        owner_id = %share.owner_id,
        file_id = %file_id,
        what,
        "{}", crate::log_text!(ShareReceivedViewed)
    );
}

/// GET /shares/received/:id/files?parent_id=  列出被分享资料夹的子项（只读，限定在被分享的子树内）
#[utoipa::path(
    get,
    path = "/shares/received/{id}/files",
    tag = "shares",
    params(("id" = String, Path, description = "分享 id"), ReceivedListQuery),
    responses(
        (status = 200, description = "子项", body = ApiResponse<FileListResponse>),
        (status = 400, description = "不是资料夹", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "分享不存在、无权访问或已失效", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn received_children(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath(id): AxumPath<String>,
    Query(q): Query<ReceivedListQuery>,
) -> AppResult<ApiResponse<FileListResponse>> {
    let (share, parent) =
        share_service::resolve_received(&state.db, &user.user_id, &id, q.parent_id.as_deref())
            .await?;
    let items = file_service::list_dir(&state.db, &share.owner_id, Some(&parent.id)).await?;
    audit_view(&share, &parent.id, "list");
    let items = items.into_iter().map(FileResponse::for_recipient).collect();
    Ok(ApiResponse::new(FileListResponse { items }))
}

/// GET /shares/received/:id/files/:file_id  被分享项目（或其后代）的元数据
#[utoipa::path(
    get,
    path = "/shares/received/{id}/files/{file_id}",
    tag = "shares",
    params(("id" = String, Path, description = "分享 id"), ("file_id" = String, Path, description = "被分享项目或其后代的 id")),
    responses(
        (status = 200, description = "元数据", body = ApiResponse<FileResponse>),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "分享不存在、无权访问或已失效", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn received_metadata(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath((id, file_id)): AxumPath<(String, String)>,
) -> AppResult<ApiResponse<FileResponse>> {
    let (share, file) =
        share_service::resolve_received(&state.db, &user.user_id, &id, Some(&file_id)).await?;
    audit_view(&share, &file.id, "metadata");
    Ok(ApiResponse::new(FileResponse::for_recipient(file)))
}

/// GET /shares/received/:id/files/:file_id/raw  内联预览/播放，支持 Range
#[utoipa::path(
    get,
    path = "/shares/received/{id}/files/{file_id}/raw",
    tag = "shares",
    params(("id" = String, Path, description = "分享 id"), ("file_id" = String, Path, description = "文件 id")),
    responses(
        (status = 200, description = "文件内容（内联）", content_type = "application/octet-stream", body = [u8]),
        (status = 206, description = "部分内容（响应 Range 请求）", content_type = "application/octet-stream", body = [u8]),
        (status = 400, description = "资料夹不能预览", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "分享不存在、无权访问或已失效", body = ErrorResponse),
        (status = 416, description = "Range 不满足"),
        (status = 503, description = "外接硬盘不可用", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn received_raw(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath((id, file_id)): AxumPath<(String, String)>,
    headers: HeaderMap,
) -> AppResult<Response> {
    let (share, file) =
        share_service::resolve_received(&state.db, &user.user_id, &id, Some(&file_id)).await?;
    let response = files::stream_file(
        &state,
        &share.owner_id,
        &file,
        Disposition::Inline,
        files::range_header(&headers),
    )
    .await?;
    audit_view(&share, &file.id, "raw");
    Ok(response)
}

/// GET /shares/received/:id/files/:file_id/thumbnail  图片缩略图
#[utoipa::path(
    get,
    path = "/shares/received/{id}/files/{file_id}/thumbnail",
    tag = "shares",
    params(("id" = String, Path, description = "分享 id"), ("file_id" = String, Path, description = "文件 id"), ThumbnailQuery),
    responses(
        (status = 200, description = "缩略图", content_type = "image/jpeg", body = [u8]),
        (status = 400, description = "非图片文件或 size 不在允许范围内", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "分享不存在、无权访问或已失效", body = ErrorResponse),
        (status = 503, description = "外接硬盘不可用", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn received_thumbnail(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath((id, file_id)): AxumPath<(String, String)>,
    Query(q): Query<ThumbnailQuery>,
) -> AppResult<Response> {
    let (share, file) =
        share_service::resolve_received(&state.db, &user.user_id, &id, Some(&file_id)).await?;
    let response = files::thumbnail_response(&state, &share.owner_id, &file, q.size).await?;
    audit_view(&share, &file.id, "thumbnail");
    Ok(response)
}

/// GET /shares/received/:id/files/:file_id/media  音频 / 视频的时长、标签与封面信息
#[utoipa::path(
    get,
    path = "/shares/received/{id}/files/{file_id}/media",
    tag = "media",
    params(("id" = String, Path, description = "分享 id"), ("file_id" = String, Path, description = "文件 id")),
    responses(
        (status = 200, description = "媒体信息（按分享者名下缓存）", body = ApiResponse<MediaInfo>),
        (status = 400, description = "不是音频或视频", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "分享不存在、无权访问或已失效", body = ErrorResponse),
        (status = 503, description = "外接硬盘不可用", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn received_media(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath((id, file_id)): AxumPath<(String, String)>,
) -> AppResult<ApiResponse<MediaInfo>> {
    let (share, file) =
        share_service::resolve_received(&state.db, &user.user_id, &id, Some(&file_id)).await?;
    let response = media::info_response(&state, &share.owner_id, &file).await?;
    audit_view(&share, &file.id, "media");
    Ok(response)
}

/// GET /shares/received/:id/files/:file_id/poster  音频 / 视频封面
#[utoipa::path(
    get,
    path = "/shares/received/{id}/files/{file_id}/poster",
    tag = "media",
    params(("id" = String, Path, description = "分享 id"), ("file_id" = String, Path, description = "文件 id")),
    responses(
        (status = 200, description = "封面 JPEG", content_type = "image/jpeg", body = [u8]),
        (status = 400, description = "不是音频或视频", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "分享不存在、无权访问或已失效，或没有封面", body = ErrorResponse),
        (status = 503, description = "外接硬盘不可用", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn received_poster(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath((id, file_id)): AxumPath<(String, String)>,
) -> AppResult<Response> {
    let (share, file) =
        share_service::resolve_received(&state.db, &user.user_id, &id, Some(&file_id)).await?;
    let response = media::poster_response(&state, &share.owner_id, &file).await?;
    audit_view(&share, &file.id, "poster");
    Ok(response)
}

/// GET /shares/received/:id/files/:file_id/transcode  转码状态
#[utoipa::path(
    get,
    path = "/shares/received/{id}/files/{file_id}/transcode",
    tag = "media",
    params(("id" = String, Path, description = "分享 id"), ("file_id" = String, Path, description = "文件 id")),
    responses(
        (status = 200, description = "转码状态（同 `GET /files/{id}/transcode`）", body = ApiResponse<TranscodeStatus>),
        (status = 400, description = "不是视频", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "分享不存在、无权访问或已失效", body = ErrorResponse),
        (status = 503, description = "外接硬盘不可用", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn received_transcode_status(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath((id, file_id)): AxumPath<(String, String)>,
) -> AppResult<ApiResponse<TranscodeStatus>> {
    let (share, file) =
        share_service::resolve_received(&state.db, &user.user_id, &id, Some(&file_id)).await?;
    media::transcode_status_response(&state, &share.owner_id, &file).await
}

/// POST /shares/received/:id/files/:file_id/transcode  开始转码（转出的缓存在分享者名下）
#[utoipa::path(
    post,
    path = "/shares/received/{id}/files/{file_id}/transcode",
    tag = "media",
    params(("id" = String, Path, description = "分享 id"), ("file_id" = String, Path, description = "文件 id")),
    responses(
        (status = 202, description = "已受理，返回当前状态", body = ApiResponse<TranscodeStatus>),
        (status = 400, description = "不是视频", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "分享不存在、无权访问或已失效", body = ErrorResponse),
        (status = 409, description = "`TRANSCODE_DISABLED` / `TRANSCODE_NO_FFMPEG` / `TRANSCODE_CODEC_MISSING` / `TRANSCODE_BUSY`", body = ErrorResponse),
        (status = 503, description = "外接硬盘不可用", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn received_transcode_start(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath((id, file_id)): AxumPath<(String, String)>,
) -> AppResult<(StatusCode, ApiResponse<TranscodeStatus>)> {
    let (share, file) =
        share_service::resolve_received(&state.db, &user.user_id, &id, Some(&file_id)).await?;
    let response = media::transcode_start_response(&state, &share.owner_id, &file).await?;
    audit_view(&share, &file.id, "transcode");
    Ok(response)
}

/// GET /shares/received/:id/files/:file_id/transcode/stream  转好的 MP4（支持 Range）
#[utoipa::path(
    get,
    path = "/shares/received/{id}/files/{file_id}/transcode/stream",
    tag = "media",
    params(("id" = String, Path, description = "分享 id"), ("file_id" = String, Path, description = "文件 id")),
    responses(
        (status = 200, description = "转好的 video/mp4", content_type = "video/mp4", body = [u8]),
        (status = 206, description = "部分内容（响应 Range 请求）", content_type = "video/mp4", body = [u8]),
        (status = 400, description = "不是视频", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "分享不存在、无权访问或已失效", body = ErrorResponse),
        (status = 409, description = "`TRANSCODE_NOT_READY`：还没转好", body = ErrorResponse),
        (status = 416, description = "Range 不满足"),
        (status = 503, description = "外接硬盘不可用", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn received_transcode_stream(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath((id, file_id)): AxumPath<(String, String)>,
    headers: HeaderMap,
) -> AppResult<Response> {
    let (share, file) =
        share_service::resolve_received(&state.db, &user.user_id, &id, Some(&file_id)).await?;
    media::transcode_stream_response(&state, &share.owner_id, &file, &headers).await
}

/// GET /shares/received/:id/files/:file_id/subtitles  视频旁边的字幕列表
#[utoipa::path(
    get,
    path = "/shares/received/{id}/files/{file_id}/subtitles",
    tag = "shares",
    params(("id" = String, Path, description = "分享 id"), ("file_id" = String, Path, description = "视频文件 id")),
    responses(
        (status = 200, description = "分享者名下、同资料夹、同主名的字幕", body = ApiResponse<SubtitleList>),
        (status = 400, description = "file_id 是资料夹", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "分享不存在、无权访问或已失效", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn received_subtitles(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath((id, file_id)): AxumPath<(String, String)>,
) -> AppResult<ApiResponse<SubtitleList>> {
    let (share, file) =
        share_service::resolve_received(&state.db, &user.user_id, &id, Some(&file_id)).await?;
    let response = subtitles::list_response(&state, &share.owner_id, &file).await?;
    audit_view(&share, &file.id, "subtitles");
    Ok(response)
}

/// GET /shares/received/:id/files/:file_id/subtitles/:sid  以 WebVTT 返回字幕
#[utoipa::path(
    get,
    path = "/shares/received/{id}/files/{file_id}/subtitles/{sid}",
    tag = "shares",
    params(
        ("id" = String, Path, description = "分享 id"),
        ("file_id" = String, Path, description = "视频文件 id"),
        ("sid" = String, Path, description = "字幕文件 id（来自字幕列表）"),
    ),
    responses(
        (status = 200, description = "WebVTT 文本", content_type = "text/vtt", body = String),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "分享不存在、无权访问或已失效，或 sid 不是它的字幕", body = ErrorResponse),
        (status = 413, description = "字幕文件超过 5 MiB", body = ErrorResponse),
        (status = 503, description = "外接硬盘不可用", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn received_subtitle(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath((id, file_id, sid)): AxumPath<(String, String, String)>,
) -> AppResult<Response> {
    let (share, file) =
        share_service::resolve_received(&state.db, &user.user_id, &id, Some(&file_id)).await?;
    let response = subtitles::vtt_response(&state, &share.owner_id, &file, &sid).await?;
    audit_view(&share, &file.id, "subtitle");
    Ok(response)
}

/// GET /shares/received/:id/files/:file_id/download  强制另存；分享禁止下载时 403
#[utoipa::path(
    get,
    path = "/shares/received/{id}/files/{file_id}/download",
    tag = "shares",
    params(("id" = String, Path, description = "分享 id"), ("file_id" = String, Path, description = "文件 id")),
    responses(
        (status = 200, description = "文件内容", content_type = "application/octet-stream", body = [u8]),
        (status = 206, description = "部分内容（响应 Range 请求）", content_type = "application/octet-stream", body = [u8]),
        (status = 400, description = "资料夹不能下载", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 403, description = "该分享禁止下载", body = ErrorResponse),
        (status = 404, description = "分享不存在、无权访问或已失效", body = ErrorResponse),
        (status = 416, description = "Range 不满足"),
        (status = 503, description = "外接硬盘不可用", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn received_download(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath((id, file_id)): AxumPath<(String, String)>,
    headers: HeaderMap,
) -> AppResult<Response> {
    let (share, file) =
        share_service::resolve_received(&state.db, &user.user_id, &id, Some(&file_id)).await?;
    if share.can_download == 0 {
        crate::audit!(
            warn,
            "share.received_download",
            "failure",
            reason = "download_disabled",
            share_id = %share.id,
            owner_id = %share.owner_id,
            file_id = %file.id,
            "{}", crate::log_text!(ShareDownloadDisabled)
        );
        return Err(AppError::Forbidden);
    }
    let response = files::stream_file(
        &state,
        &share.owner_id,
        &file,
        Disposition::Attachment,
        files::range_header(&headers),
    )
    .await?;
    crate::audit!(
        info,
        "share.received_download",
        "success",
        share_id = %share.id,
        owner_id = %share.owner_id,
        file_id = %file.id,
        size_bytes = file.size_bytes,
        "{}", crate::log_text!(ShareReceivedDownloaded)
    );
    Ok(response)
}
