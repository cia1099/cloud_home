//! 管理员聊天集成的私有端点：签发配对码（按应用）、查看每个应用的状态、取消配对。
//! 与其余 `/admin/*` 端点同一道 `AdminGuard`（口令 + 内网来源）。
//!
//! 不涉及任何用户的文件数据，只读写管理员配对身份，故无账户隔离问题。

use axum::extract::{Path, Query, State};
use serde::Deserialize;
use utoipa::IntoParams;

use super::admin::AdminGuard;
use crate::error::{ApiJson, AppResult, ErrorResponse};
use crate::models::chat::{
    ChatApp, ChatAppRequest, ChatStatusResponse, ChatUnpairResponse, PairingResponse,
};
use crate::openapi::ApiResponse;
use crate::state::AppState;

/// POST /admin/chat/pairing — 为某个应用签发一次性配对码（8 位，10 分钟有效，单次使用，只能在该应用里使用）；LINE 另给加好友链接与预填 `/pair <code>` 的发消息链接。
#[utoipa::path(
    post,
    path = "/admin/chat/pairing",
    tag = "admin",
    request_body = ChatAppRequest,
    params(("X-Admin-Password" = String, Header, description = "共享运维口令（ADMIN_PASSWORD）")),
    responses(
        (status = 200, description = "配对码；管理员在该应用的聊天里发 `/pair <code>`", body = ApiResponse<PairingResponse>),
        (status = 401, description = "口令缺失或错误", body = ErrorResponse),
        (status = 403, description = "非本机 / 内网调用", body = ErrorResponse),
        (status = 404, description = "未配置 ADMIN_PASSWORD，功能未启用", body = ErrorResponse),
        (status = 409, description = "这个应用未启用（没有配置它的密钥）", body = ErrorResponse),
    )
)]
pub async fn create_pairing(
    State(state): State<AppState>,
    _guard: AdminGuard,
    ApiJson(dto): ApiJson<ChatAppRequest>,
) -> AppResult<ApiResponse<PairingResponse>> {
    Ok(ApiResponse::new(
        state.chat.create_pairing_code(dto.app).await?,
    ))
}

/// GET /admin/chat — 每个聊天应用（Telegram、LINE，同时运行）的启用与连接状态、额度与已配对的管理员。
#[utoipa::path(
    get,
    path = "/admin/chat",
    tag = "admin",
    params(("X-Admin-Password" = String, Header, description = "共享运维口令（ADMIN_PASSWORD）")),
    responses(
        (status = 200, description = "聊天集成状态", body = ApiResponse<ChatStatusResponse>),
        (status = 401, description = "口令缺失或错误", body = ErrorResponse),
        (status = 403, description = "非本机 / 内网调用", body = ErrorResponse),
        (status = 404, description = "未配置 ADMIN_PASSWORD，功能未启用", body = ErrorResponse),
    )
)]
pub async fn status(
    State(state): State<AppState>,
    _guard: AdminGuard,
) -> AppResult<ApiResponse<ChatStatusResponse>> {
    Ok(ApiResponse::new(state.chat.status().await?))
}

/// 立即检查的查询参数。
#[derive(Debug, Deserialize, IntoParams)]
pub struct CheckQuery {
    /// 只检查这个应用；不给就检查全部已启用的应用。
    pub app: Option<ChatApp>,
}

/// POST /admin/chat/check — 立即核对聊天服务的凭据并重读 LINE 每月用量，返回最新状态；`?app=` 只查一个应用。
#[utoipa::path(
    post,
    path = "/admin/chat/check",
    tag = "admin",
    params(
        CheckQuery,
        ("X-Admin-Password" = String, Header, description = "共享运维口令（ADMIN_PASSWORD）"),
    ),
    responses(
        (status = 200, description = "核对后的聊天集成状态（与 `GET /admin/chat` 同形）", body = ApiResponse<ChatStatusResponse>),
        (status = 401, description = "口令缺失或错误", body = ErrorResponse),
        (status = 403, description = "非本机 / 内网调用", body = ErrorResponse),
        (status = 404, description = "未配置 ADMIN_PASSWORD，功能未启用", body = ErrorResponse),
        (status = 409, description = "指定的应用未启用，或没有任何应用启用", body = ErrorResponse),
    )
)]
pub async fn check(
    State(state): State<AppState>,
    _guard: AdminGuard,
    Query(q): Query<CheckQuery>,
) -> AppResult<ApiResponse<ChatStatusResponse>> {
    state.chat.check_now(q.app).await?;
    Ok(ApiResponse::new(state.chat.status().await?))
}

/// DELETE /admin/chat/admins/{id} — 取消配对（配对属于某个应用，id 全局唯一），立即生效。
#[utoipa::path(
    delete,
    path = "/admin/chat/admins/{id}",
    tag = "admin",
    params(
        ("id" = String, Path, description = "管理员配对 id（来自 GET /admin/chat）"),
        ("X-Admin-Password" = String, Header, description = "共享运维口令（ADMIN_PASSWORD）"),
    ),
    responses(
        (status = 200, description = "已取消配对", body = ApiResponse<ChatUnpairResponse>),
        (status = 401, description = "口令缺失或错误", body = ErrorResponse),
        (status = 403, description = "非本机 / 内网调用", body = ErrorResponse),
        (status = 404, description = "配对不存在，或未配置 ADMIN_PASSWORD", body = ErrorResponse),
    )
)]
pub async fn unpair(
    State(state): State<AppState>,
    _guard: AdminGuard,
    Path(id): Path<String>,
) -> AppResult<ApiResponse<ChatUnpairResponse>> {
    Ok(ApiResponse::new(state.chat.unpair(&id).await?))
}
