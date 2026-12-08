//! 设备与会话端点（R-094）：设备列表、登出一个 / 登出其它、「新设备需批准」开关，
//! 以及新设备等待批准时登录方用的轮询 / 重发 / 取消。
//!
//! 账户隔离：`/me/*` 只用 `AuthUser.user_id`，所有查询都带它，只能看到、结束自己的会话；
//! `/auth/approval/*` 没有登录态，凭 256 位随机的 `request_id`（库里只存哈希）访问。

use axum::extract::{Path, State};
use axum::http::HeaderMap;
use axum::http::header::SET_COOKIE;
use axum::response::{IntoResponse, Response};

use crate::auth::AuthUser;
use crate::chat::ApprovalState;
use crate::error::{ApiJson, AppError, AppResult, ErrorResponse};
use crate::handlers::auth::build_auth_cookie;
use crate::models::common::OkResponse;
use crate::models::session::{
    ApprovalStatusResponse, SessionListResponse, SignOutOthersResponse, UpdateSettingsDto,
};
use crate::models::user::UserResponse;
use crate::openapi::ApiResponse;
use crate::services::{session_service, user_service};
use crate::state::AppState;

/// GET /me/sessions — 本账户当前登录着的设备（本次请求所在的标 `is_current`）。
#[utoipa::path(
    get,
    path = "/me/sessions",
    tag = "me",
    responses(
        (status = 200, description = "会话列表，最近活跃的在前", body = ApiResponse<SessionListResponse>),
        (status = 401, description = "认证失败", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn list(
    State(state): State<AppState>,
    user: AuthUser,
) -> AppResult<ApiResponse<SessionListResponse>> {
    let items = session_service::list(&state.db, &user.user_id, &user.session_id).await?;
    Ok(ApiResponse::new(SessionListResponse { items }))
}

/// DELETE /me/sessions/{id} — 登出一台设备：该会话的令牌立即失效，它上面的 SSE 流被切断。
#[utoipa::path(
    delete,
    path = "/me/sessions/{id}",
    tag = "me",
    params(("id" = String, Path, description = "会话 id")),
    responses(
        (status = 200, description = "已登出", body = ApiResponse<OkResponse>),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "没有这个会话（或不属于当前账户 / 已结束）", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn sign_out(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
) -> AppResult<ApiResponse<OkResponse>> {
    let ended = session_service::end(
        &state.db,
        &state.events,
        &user.user_id,
        Some(&id),
        None,
        "revoked",
    )
    .await?;
    if ended.is_empty() {
        return Err(AppError::NotFound);
    }
    crate::audit!(
        info,
        "session.signed_out",
        "one",
        user_id = %user.user_id,
        session_id = %id,
        "{}", crate::log_text!(SessionSignedOut)
    );
    Ok(ApiResponse::new(OkResponse { ok: true }))
}

/// POST /me/sessions/sign-out-others — 登出除当前设备外的所有设备。
#[utoipa::path(
    post,
    path = "/me/sessions/sign-out-others",
    tag = "me",
    responses(
        (status = 200, description = "被登出的其它会话数", body = ApiResponse<SignOutOthersResponse>),
        (status = 401, description = "认证失败", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn sign_out_others(
    State(state): State<AppState>,
    user: AuthUser,
) -> AppResult<ApiResponse<SignOutOthersResponse>> {
    let ended = session_service::end(
        &state.db,
        &state.events,
        &user.user_id,
        None,
        Some(&user.session_id),
        "revoked",
    )
    .await?;
    crate::audit!(
        info,
        "session.signed_out",
        "others",
        user_id = %user.user_id,
        count = ended.len(),
        "{}", crate::log_text!(SessionSignedOut)
    );
    Ok(ApiResponse::new(SignOutOthersResponse {
        signed_out: ended.len(),
    }))
}

/// PUT /me/settings — 打开 / 关闭「新设备需批准」。打开要求已绑定聊天，否则 409 `CHAT_NOT_LINKED`。
#[utoipa::path(
    put,
    path = "/me/settings",
    tag = "me",
    request_body = UpdateSettingsDto,
    responses(
        (status = 200, description = "已保存，返回最新的当前用户信息（含 `approve_new_devices`）", body = ApiResponse<UserResponse>),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 409, description = "CHAT_NOT_LINKED：没有绑定聊天，不能开启", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn update_settings(
    State(state): State<AppState>,
    user: AuthUser,
    ApiJson(dto): ApiJson<UpdateSettingsDto>,
) -> AppResult<ApiResponse<UserResponse>> {
    state
        .chat
        .set_approve_new_devices(&user.user_id, dto.approve_new_devices)
        .await?;
    let u = user_service::get(&state.db, &user.user_id).await?;
    let ids = user_service::identities(&state.db, &user.user_id).await?;
    Ok(ApiResponse::new(UserResponse::build(&u, &ids)))
}

/// GET /auth/approval/{request_id} — 新设备登录等待批准时的轮询。
///
/// 状态 `pending`（继续等）| `approved`（第一次领取时同时返回令牌并设置 `auth_token` Cookie，
/// 之后该凭证作废）| `declined` | `expired`（5 分钟内没批准）| `cancelled`。
#[utoipa::path(
    get,
    path = "/auth/approval/{request_id}",
    tag = "auth",
    params(("request_id" = String, Path, description = "登录响应（202）里的 request_id")),
    responses(
        (status = 200, description = "当前状态", body = ApiResponse<ApprovalStatusResponse>),
        (status = 404, description = "凭证未知，或已领取令牌", body = ErrorResponse),
    )
)]
pub async fn approval_status(
    State(state): State<AppState>,
    Path(request_id): Path<String>,
) -> AppResult<Response> {
    let state_now = state.chat.approval_state(&request_id).await?;
    let plain = |status, expires_at| {
        ApiResponse::new(ApprovalStatusResponse {
            status,
            expires_at,
            token: None,
            user: None,
        })
        .into_response()
    };
    Ok(match state_now {
        ApprovalState::Pending { expires_at } => plain("pending", Some(expires_at)),
        ApprovalState::Declined => plain("declined", None),
        ApprovalState::Expired => plain("expired", None),
        ApprovalState::Cancelled => plain("cancelled", None),
        ApprovalState::Approved {
            session_id,
            user_id,
        } => {
            let started = session_service::claim_approved(
                &state.db,
                &state.config,
                &request_id,
                &session_id,
                &user_id,
            )
            .await?
            .ok_or(AppError::NotFound)?;
            let u = user_service::get(&state.db, &user_id).await?;
            let ids = user_service::identities(&state.db, &user_id).await?;
            let mut headers = HeaderMap::new();
            headers.insert(
                SET_COOKIE,
                build_auth_cookie(&state, &started.token).parse().unwrap(),
            );
            let body = ApiResponse::new(ApprovalStatusResponse {
                status: "approved",
                expires_at: Some(started.expires_at),
                token: Some(started.token),
                user: Some(UserResponse::build(&u, &ids)),
            });
            (headers, body).into_response()
        }
    })
}

/// POST /auth/approval/{request_id}/resend — 重发批准请求（距上一条 30 秒后，最多 3 次）。
#[utoipa::path(
    post,
    path = "/auth/approval/{request_id}/resend",
    tag = "auth",
    params(("request_id" = String, Path, description = "登录响应（202）里的 request_id")),
    responses(
        (status = 200, description = "已重发", body = ApiResponse<OkResponse>),
        (status = 404, description = "凭证未知", body = ErrorResponse),
        (status = 409, description = "APPROVAL_NOT_PENDING 请求已结束 / CHAT_UNAVAILABLE 暂时发不到聊天", body = ErrorResponse),
        (status = 429, description = "RATE_LIMITED：太频繁或次数用完", body = ErrorResponse),
    )
)]
pub async fn approval_resend(
    State(state): State<AppState>,
    Path(request_id): Path<String>,
) -> AppResult<ApiResponse<OkResponse>> {
    state.chat.resend_approval(&request_id).await?;
    Ok(ApiResponse::new(OkResponse { ok: true }))
}

/// POST /auth/approval/{request_id}/cancel — 登录方放弃等待；聊天里的请求随之失效。
#[utoipa::path(
    post,
    path = "/auth/approval/{request_id}/cancel",
    tag = "auth",
    params(("request_id" = String, Path, description = "登录响应（202）里的 request_id")),
    responses(
        (status = 200, description = "已取消（已结束的请求也成功）", body = ApiResponse<OkResponse>),
        (status = 404, description = "凭证未知", body = ErrorResponse),
    )
)]
pub async fn approval_cancel(
    State(state): State<AppState>,
    Path(request_id): Path<String>,
) -> AppResult<ApiResponse<OkResponse>> {
    state.chat.cancel_approval(&request_id).await?;
    Ok(ApiResponse::new(OkResponse { ok: true }))
}
