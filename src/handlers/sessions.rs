//! 设备与会话端点（R-094）：设备列表、登出一个 / 登出其它、「新设备需批准」开关，
//! 以及新设备等待批准时登录方用的轮询 / 重发 / 取消。
//!
//! 账户隔离：`/me/*` 只用 `AuthUser.user_id`，所有查询都带它，只能看到、结束自己的会话；
//! `/auth/approval/*` 没有登录态，凭 256 位随机的 `request_id`（库里只存哈希）访问。

use axum::extract::{Path, State};
use axum::http::HeaderMap;
use axum::http::header::SET_COOKIE;
use axum::http::request::Parts;
use axum::response::{IntoResponse, Response};

use crate::auth::AuthUser;
use crate::chat::ApprovalState;
use crate::error::{ApiJson, AppError, AppResult, ErrorResponse};
use crate::handlers::auth::build_auth_cookie;
use crate::models::common::OkResponse;
use crate::models::session::{
    ApprovalCodeDto, ApprovalStatusResponse, SessionListResponse, SignOutOthersResponse,
    UpdateSettingsDto,
};
use crate::models::user::{AuthResponse, UserResponse};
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

/// POST /me/sessions/seen — 用户看过设备页：清除其它会话的「新登录」标记（`is_new`）。
///
/// 标记最长保留 7 天，看过之后就不再提示「不是你？」。界面在设备页渲染完列表后调用一次；
/// 当前会话自己的标记不受影响。
#[utoipa::path(
    post,
    path = "/me/sessions/seen",
    tag = "me",
    responses(
        (status = 200, description = "已清除", body = ApiResponse<OkResponse>),
        (status = 401, description = "认证失败", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn mark_seen(
    State(state): State<AppState>,
    user: AuthUser,
) -> AppResult<ApiResponse<OkResponse>> {
    session_service::mark_seen(&state.db, &user.user_id, &user.session_id).await?;
    Ok(ApiResponse::new(OkResponse { ok: true }))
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
/// 状态 `pending`（等聊天里点批准）| `code_required`（已批准，用 `POST .../code` 提交聊天里显示的数字码，
/// 同时给出还能试几次）| `declined` | `expired`（5 分钟内没批准，或数字码错误次数用完）| `cancelled`。
/// 这里从不签发令牌：令牌只在数字码正确时由 `POST .../code` 给出。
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
) -> AppResult<ApiResponse<ApprovalStatusResponse>> {
    let plain = |status, expires_at, attempts_left| {
        ApiResponse::new(ApprovalStatusResponse {
            status,
            expires_at,
            attempts_left,
        })
    };
    Ok(match state.chat.approval_state(&request_id).await? {
        ApprovalState::Pending { expires_at } => plain("pending", Some(expires_at), None),
        ApprovalState::CodeRequired {
            expires_at,
            attempts_left,
        } => plain("code_required", Some(expires_at), Some(attempts_left)),
        ApprovalState::Declined => plain("declined", None, None),
        ApprovalState::Expired => plain("expired", None, None),
        ApprovalState::Cancelled => plain("cancelled", None, None),
    })
}

/// POST /auth/approval/{request_id}/code — 提交聊天里点「批准」后显示的数字码，完成新设备登录。
///
/// 码对：签发令牌并设置 `auth_token` Cookie（只能领一次）。码错：400 `APPROVAL_CODE_WRONG`，
/// 累计 3 次后请求作废（409 `APPROVAL_CODE_LOCKED`），需重新登录。
#[utoipa::path(
    post,
    path = "/auth/approval/{request_id}/code",
    tag = "auth",
    params(("request_id" = String, Path, description = "登录响应（202）里的 request_id")),
    request_body = ApprovalCodeDto,
    responses(
        (status = 200, description = "登录完成：令牌与用户信息，同时设置 `auth_token` Cookie", body = ApiResponse<AuthResponse>),
        (status = 400, description = "APPROVAL_CODE_WRONG：数字码不对（消息里写剩余次数）", body = ErrorResponse),
        (status = 404, description = "凭证未知", body = ErrorResponse),
        (status = 409, description = "APPROVAL_NOT_PENDING 请求已结束 / APPROVAL_NOT_APPROVED 还没在聊天里批准 / APPROVAL_CODE_LOCKED 错误次数用完", body = ErrorResponse),
    )
)]
pub async fn approval_code(
    State(state): State<AppState>,
    parts: Parts,
    Path(request_id): Path<String>,
    ApiJson(dto): ApiJson<ApprovalCodeDto>,
) -> AppResult<Response> {
    let accepted = state
        .chat
        .submit_approval_code(&request_id, &dto.code)
        .await?;
    let started = session_service::claim_approved(
        &state.db,
        &state.config,
        &request_id,
        &accepted.session_id,
        &accepted.user_id,
    )
    .await?
    .ok_or(AppError::NotFound)?;
    let u = user_service::get(&state.db, &accepted.user_id).await?;
    let ids = user_service::identities(&state.db, &accepted.user_id).await?;
    let mut headers = HeaderMap::new();
    headers.insert(
        SET_COOKIE,
        build_auth_cookie(&state, &parts.headers, &started.token)
            .parse()
            .unwrap(),
    );
    let body = ApiResponse::new(AuthResponse {
        token: started.token,
        expires_at: started.expires_at,
        user: UserResponse::build(&u, &ids),
    });
    Ok((headers, body).into_response())
}

/// POST /auth/approval/{request_id}/resend — 重发批准请求（距上一条 30 秒后，最多 3 次；已批准后不可再发）。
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
