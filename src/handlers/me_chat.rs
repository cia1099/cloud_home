//! 成员聊天绑定端点：签发绑定码、查看状态、解除绑定。
//!
//! 账户隔离：这些端点都只用 `AuthUser.user_id`，不接受任何 id 参数，
//! 因此只能读写自己的绑定。绑定不授予管理权限。

use axum::extract::{Path, State};

use crate::auth::AuthUser;
use crate::error::{ApiJson, AppError, AppResult, ErrorResponse};
use crate::models::chat::{ChatApp, ChatAppRequest, MemberChatStatus, MemberLinkResponse};
use crate::models::common::OkResponse;
use crate::openapi::ApiResponse;
use crate::state::AppState;

/// POST /me/chat/link — 为某个应用签发一次性聊天绑定码（8 位，10 分钟，单次，只能在该应用里使用）与深链；账户在每个应用里各可绑定一个聊天。
#[utoipa::path(
    post,
    path = "/me/chat/link",
    tag = "me",
    request_body = ChatAppRequest,
    responses(
        (status = 200, description = "绑定码与深链：Telegram `https://t.me/<bot>?start=<code>`；LINE `friend_link`（加好友）+ `link`（预填绑定码的发消息链接）", body = ApiResponse<MemberLinkResponse>),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 409, description = "`CHAT_NOT_CONFIGURED` 这个应用未启用 / `CHAT_ALREADY_LINKED` 已在这个应用里绑定 / `CHAT_UNAVAILABLE` 暂时连不上聊天服务", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn create_link(
    State(state): State<AppState>,
    user: AuthUser,
    ApiJson(dto): ApiJson<ChatAppRequest>,
) -> AppResult<ApiResponse<MemberLinkResponse>> {
    Ok(ApiResponse::new(
        state
            .chat
            .create_member_link(&user.user_id, dto.app)
            .await?,
    ))
}

/// GET /me/chat — 每个聊天应用（Telegram、LINE）是否启用、本账户在其中是否已绑定及脱敏的聊天名称。
#[utoipa::path(
    get,
    path = "/me/chat",
    tag = "me",
    responses(
        (status = 200, description = "绑定状态", body = ApiResponse<MemberChatStatus>),
        (status = 401, description = "认证失败", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn status(
    State(state): State<AppState>,
    user: AuthUser,
) -> AppResult<ApiResponse<MemberChatStatus>> {
    Ok(ApiResponse::new(
        state.chat.member_status(&user.user_id).await?,
    ))
}

/// DELETE /me/chat/{app} — 解除在这个应用里的绑定并作废该应用未用的绑定码（幂等）；别的应用里的绑定不受影响。
#[utoipa::path(
    delete,
    path = "/me/chat/{app}",
    tag = "me",
    params(("app" = ChatApp, Path, description = "聊天应用：`telegram` | `line`")),
    responses(
        (status = 200, description = "已解除（本来就没绑定也成功）", body = ApiResponse<OkResponse>),
        (status = 400, description = "应用名不对", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn disconnect(
    State(state): State<AppState>,
    user: AuthUser,
    Path(app): Path<String>,
) -> AppResult<ApiResponse<OkResponse>> {
    let app: ChatApp = app
        .parse()
        .map_err(|_| AppError::BadRequest("app 只能是 telegram|line".into()))?;
    state.chat.disconnect_member(&user.user_id, app).await?;
    Ok(ApiResponse::new(OkResponse { ok: true }))
}

/// POST /me/chat/unlinked-notice/dismiss — 关掉「管理员解除了你的聊天绑定」提示（幂等）。
#[utoipa::path(
    post,
    path = "/me/chat/unlinked-notice/dismiss",
    tag = "me",
    responses(
        (status = 200, description = "提示标记已清除（本来就没有也成功）", body = ApiResponse<OkResponse>),
        (status = 401, description = "认证失败", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn dismiss_unlinked_notice(
    State(state): State<AppState>,
    user: AuthUser,
) -> AppResult<ApiResponse<OkResponse>> {
    state.chat.dismiss_unlinked_notice(&user.user_id).await?;
    Ok(ApiResponse::new(OkResponse { ok: true }))
}
