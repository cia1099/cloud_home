//! 登录方式的解除与重新验证（R-103），以及没有密码的账户设第一个密码（R-129）。
//!
//! 规则：
//! - 最后一种登录方式永远不能解除（409 `LAST_SIGN_IN_METHOD`）；
//! - 账户绑定了聊天：解除要在聊天里批准（先 202，批准才真正解除，聊天发不出去就失败，不退回别的验证）；
//! - 账户没有聊天：本会话必须刚登录或刚用现有登录方式重新验证过（`POST /me/reauth`），
//!   否则 403 `REAUTH_REQUIRED`；
//! - 绑定一种方式不需要额外验证，但聊天会收到带「不是我，移除」的通知（见 `chat::methods`）。
//!
//! 第一个密码：打开着的会话本身不够，还要一个新鲜的证明，二选一——
//! 本账户已绑定的那个 Google 身份的一次新登录（`auth_time` 晚于本会话开始且在 5 分钟内），
//! 或发到本人聊天的一次性验证码（见 `chat::methods`）。账户已有密码一律 409。
//!
//! 账户隔离：所有端点只用 `AuthUser.user_id`，解除请求的查询同样按 `user_id` 限定，
//! 别人的请求 id 一律 404。

use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};

use crate::auth::AuthUser;
use crate::auth::firebase::PROVIDER as GOOGLE;
use crate::error::{ApiJson, AppError, AppResult, ErrorResponse};
use crate::handlers::me::assert_password;
use crate::models::common::OkResponse;
use crate::models::session::{ReauthDto, UnlinkPendingResponse, UnlinkStatusResponse};
use crate::models::user::{FirstPasswordDto, PROVIDER_PASSWORD, UserResponse};
use crate::openapi::ApiResponse;
use crate::services::{oauth_service, otp_service, session_service, user_service};
use crate::state::AppState;

/// DELETE /me/identities/{provider} — 解除一种第三方登录方式（如 `google`）。
///
/// 绑定了聊天：返回 202，聊天里收到批准请求，轮询 `GET /me/identities/unlink-requests/{request_id}`。
/// 没绑聊天：本会话刚登录或刚重新验证过就直接解除（200），否则 403 `REAUTH_REQUIRED`。
#[utoipa::path(
    delete,
    path = "/me/identities/{provider}",
    tag = "me",
    params(("provider" = String, Path, description = "第三方登录方式，如 `google`")),
    responses(
        (status = 200, description = "已解除（账户没有聊天、且本会话刚验证过），返回最新的当前用户信息", body = ApiResponse<UserResponse>),
        (status = 202, description = "要在聊天里批准：什么都还没改", body = ApiResponse<UnlinkPendingResponse>),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 403, description = "REAUTH_REQUIRED：没有聊天可批准，需要先重新登录或 `POST /me/reauth`", body = ErrorResponse),
        (status = 404, description = "账户没有绑定这种登录方式", body = ErrorResponse),
        (status = 409, description = "LAST_SIGN_IN_METHOD 这是最后一种登录方式 / CHAT_UNAVAILABLE 批准请求暂时发不到聊天", body = ErrorResponse),
        (status = 429, description = "RATE_LIMITED：批准请求太频繁", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn unlink(
    State(state): State<AppState>,
    user: AuthUser,
    Path(provider): Path<String>,
) -> AppResult<Response> {
    // 先判断能不能解除：不可能的事不打扰聊天。
    oauth_service::ensure_unlinkable(&state.db, &user.user_id, &provider).await?;

    if let Some(req) = state
        .chat
        .request_unlink(&user.user_id, &user.session_id, &provider)
        .await?
    {
        let body = ApiResponse::new(UnlinkPendingResponse {
            status: "pending_approval",
            request_id: req.id,
            expires_at: req.expires_at,
            chat_name: req.chat_name,
        });
        return Ok((StatusCode::ACCEPTED, body).into_response());
    }

    if !session_service::recently_authenticated(&state.db, &user.user_id, &user.session_id).await? {
        crate::audit!(
            warn,
            "method.unlinked",
            "reauth_required",
            user_id = %user.user_id,
            provider = %provider,
            "{}", crate::log_text!(MethodUnlinked)
        );
        return Err(AppError::Coded(
            StatusCode::FORBIDDEN,
            "REAUTH_REQUIRED",
            "请先重新登录，或用现有登录方式重新验证身份".into(),
        ));
    }
    oauth_service::unlink(&state.db, &user.user_id, &provider).await?;
    crate::audit!(
        info,
        "method.unlinked",
        "reauth",
        user_id = %user.user_id,
        provider = %provider,
        "{}", crate::log_text!(MethodUnlinked)
    );
    let u = user_service::get(&state.db, &user.user_id).await?;
    let ids = user_service::identities(&state.db, &user.user_id).await?;
    Ok(ApiResponse::new(UserResponse::build(&u, &ids)).into_response())
}

/// GET /me/identities/unlink-requests/{request_id} — 解除请求的状态。
#[utoipa::path(
    get,
    path = "/me/identities/unlink-requests/{request_id}",
    tag = "me",
    params(("request_id" = String, Path, description = "`DELETE /me/identities/{provider}` 的 202 响应里的 request_id")),
    responses(
        (status = 200, description = "当前状态", body = ApiResponse<UnlinkStatusResponse>),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "没有这个请求（或不属于当前账户）", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn unlink_status(
    State(state): State<AppState>,
    user: AuthUser,
    Path(request_id): Path<String>,
) -> AppResult<ApiResponse<UnlinkStatusResponse>> {
    let (status, expires_at) = state
        .chat
        .unlink_request_status(&user.user_id, &request_id)
        .await?;
    Ok(ApiResponse::new(UnlinkStatusResponse {
        status,
        expires_at,
    }))
}

/// POST /me/reauth — 用一种现有登录方式（密码，或已绑定的 Google）重新验证身份。
///
/// 成功后本会话在 10 分钟内可以做「没有聊天可批准」的敏感操作（解除登录方式）。
/// `id_token` 必须来自一次新的 Google 登录（规则见 `check_fresh_google`）：刷新出来的旧登录不算。
#[utoipa::path(
    post,
    path = "/me/reauth",
    tag = "me",
    request_body = ReauthDto,
    responses(
        (status = 200, description = "已重新验证", body = ApiResponse<OkResponse>),
        (status = 400, description = "`password` 与 `id_token` 必须恰好给一个", body = ErrorResponse),
        (status = 401, description = "认证失败，或密码 / ID token 不对", body = ErrorResponse),
        (status = 403, description = "账户没有密码（只能用 `id_token`）；REAUTH_REQUIRED：Google 登录不够新（须在本次会话开始之后且 5 分钟内重新登录）；GOOGLE_ACCOUNT_MISMATCH：不是本账户绑定的 Google 账号", body = ErrorResponse),
        (status = 404, description = "给了 `id_token` 但未配置 Firebase", body = ErrorResponse),
        (status = 503, description = "SIGNIN_UNAVAILABLE：Google 公钥暂时不可用", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn reauth(
    State(state): State<AppState>,
    user: AuthUser,
    ApiJson(dto): ApiJson<ReauthDto>,
) -> AppResult<ApiResponse<OkResponse>> {
    let method = match (dto.password.as_deref(), dto.id_token.as_deref()) {
        (Some(password), None) => {
            assert_password(&state, &user.user_id, password).await?;
            "password"
        }
        (None, Some(id_token)) => {
            check_fresh_google(&state, &user, id_token).await?;
            GOOGLE
        }
        _ => {
            return Err(AppError::BadRequest(
                "password 与 id_token 必须恰好给一个".into(),
            ));
        }
    };
    session_service::mark_reauthenticated(&state.db, &user.user_id, &user.session_id).await?;
    crate::audit!(
        info,
        "auth.reauth",
        "success",
        user_id = %user.user_id,
        method = method,
        "{}", crate::log_text!(MethodReauth)
    );
    Ok(ApiResponse::new(OkResponse { ok: true }))
}

/// 新鲜的 Google 登录最多多久以前（秒）。
const PROOF_MAX_AGE_SECS: i64 = 300;

/// POST /me/password/first/code — 把设置第一个密码的验证码发到本人绑定的聊天（6 位，5 分钟，单次）。
#[utoipa::path(
    post,
    path = "/me/password/first/code",
    tag = "me",
    responses(
        (status = 204, description = "验证码已发到聊天"),
        (status = 400, description = "请求过于频繁（每小时 3 次）", body = ErrorResponse),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 409, description = "PASSWORD_ALREADY_SET / CHAT_NOT_LINKED 没绑聊天 / CHAT_LINK_TOO_NEW 聊天是本次登录之后才绑定的 / CHAT_UNAVAILABLE 暂时发不出去", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn first_password_code(
    State(state): State<AppState>,
    user: AuthUser,
) -> AppResult<StatusCode> {
    ensure_no_password(&state, &user.user_id).await?;
    let started = session_service::started_at(&state.db, &user.user_id, &user.session_id).await?;
    state
        .chat
        .send_first_password_code(&user.user_id, &started)
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

/// POST /me/password/first — 没有密码的账户设第一个密码。已登录之外还要 `id_token` 或 `code` 恰好一个。
///
/// 成功后本人聊天收到带「不是我，移除」的通知；其他会话不受影响（与修改密码一致）。
#[utoipa::path(
    post,
    path = "/me/password/first",
    tag = "me",
    request_body = FirstPasswordDto,
    responses(
        (status = 200, description = "密码已设置，返回最新的当前用户信息", body = ApiResponse<UserResponse>),
        (status = 400, description = "新密码不合法；`id_token` 与 `code` 必须恰好给一个；验证码错误、过期、已用或试错太多", body = ErrorResponse),
        (status = 401, description = "认证失败，或 ID token 无效", body = ErrorResponse),
        (status = 403, description = "REAUTH_REQUIRED：Google 登录不够新（须在本次会话开始之后且 5 分钟内重新登录）；GOOGLE_ACCOUNT_MISMATCH：不是本账户绑定的 Google 账号", body = ErrorResponse),
        (status = 404, description = "给了 `id_token` 但未配置 Firebase", body = ErrorResponse),
        (status = 409, description = "PASSWORD_ALREADY_SET：账户已有密码，用 `POST /me/password`", body = ErrorResponse),
        (status = 503, description = "SIGNIN_UNAVAILABLE：Google 公钥暂时不可用", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn first_password(
    State(state): State<AppState>,
    user: AuthUser,
    ApiJson(dto): ApiJson<FirstPasswordDto>,
) -> AppResult<ApiResponse<UserResponse>> {
    if dto.new_password.len() < 8 {
        return Err(AppError::BadRequest("密码至少 8 个字符".into()));
    }
    ensure_no_password(&state, &user.user_id).await?;
    let method = match (dto.id_token.as_deref(), dto.code.as_deref()) {
        (Some(id_token), None) => {
            check_fresh_google(&state, &user, id_token).await?;
            GOOGLE
        }
        (None, Some(code)) => {
            otp_service::verify(
                &state.db,
                otp_service::PURPOSE_FIRST_PASSWORD,
                &user.user_id,
                code,
            )
            .await?;
            "chat_code"
        }
        _ => {
            return Err(AppError::BadRequest(
                "id_token 与 code 必须恰好给一个".into(),
            ));
        }
    };
    if !user_service::add_password(&state.db, &user.user_id, &dto.new_password).await? {
        return Err(password_already_set());
    }
    crate::audit!(
        info,
        "user.password_change",
        "first_set",
        user_id = %user.user_id,
        method = method,
        "{}", crate::log_text!(PasswordChanged)
    );
    state.chat.notify_method_added(
        user.user_id.clone(),
        user.session_id.clone(),
        PROVIDER_PASSWORD.to_string(),
    );
    let u = user_service::get(&state.db, &user.user_id).await?;
    let ids = user_service::identities(&state.db, &user.user_id).await?;
    Ok(ApiResponse::new(UserResponse::build(&u, &ids)))
}

fn password_already_set() -> AppError {
    AppError::CodedConflict("PASSWORD_ALREADY_SET", "账户已有密码，请用修改密码".into())
}

async fn ensure_no_password(state: &AppState, user_id: &str) -> AppResult<()> {
    match user_service::password_credential(&state.db, user_id).await? {
        Some(_) => Err(password_already_set()),
        None => Ok(()),
    }
}

/// Google 证明：本账户的身份，且是本会话开始之后、5 分钟内真正登录过一次。
/// 「开始之后」使登录这条会话用的 token（以及更早的缓存登录）不能当证明。
async fn check_fresh_google(state: &AppState, user: &AuthUser, id_token: &str) -> AppResult<()> {
    let profile = state.firebase.verify(id_token).await?;
    let refuse = |code: &'static str, message: &str| {
        crate::audit!(
            warn,
            "user.reauth",
            "failure",
            reason = code,
            user_id = %user.user_id,
            "{}", crate::log_text!(GoogleProofRefused)
        );
        Err(AppError::Coded(StatusCode::FORBIDDEN, code, message.into()))
    };
    let mine: Option<(i64,)> = sqlx::query_as(
        "SELECT 1 FROM user_identities WHERE user_id = ? AND provider = ? AND identifier = ?",
    )
    .bind(&user.user_id)
    .bind(GOOGLE)
    .bind(profile.subject.trim())
    .fetch_optional(&state.db)
    .await?;
    if mine.is_none() {
        return refuse("GOOGLE_ACCOUNT_MISMATCH", "这不是本账户绑定的 Google 账号");
    }
    let started = session_service::started_at(&state.db, &user.user_id, &user.session_id).await?;
    // 读不出开始时刻就当作没有任何 token 够新（fail-closed）。
    let started =
        chrono::DateTime::parse_from_rfc3339(&started).map_or(i64::MAX, |t| t.timestamp());
    let auth_time = i64::try_from(profile.auth_time).unwrap_or(0);
    if auth_time <= started || chrono::Utc::now().timestamp() - auth_time > PROOF_MAX_AGE_SECS {
        return refuse("REAUTH_REQUIRED", "请重新用 Google 登录一次再试");
    }
    Ok(())
}
