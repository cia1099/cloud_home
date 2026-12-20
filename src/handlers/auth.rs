//! 认证端点：注册、登录、登出、获取当前用户。

use axum::extract::{Path, State};
use axum::http::header::{SET_COOKIE, USER_AGENT};
use axum::http::request::Parts;
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};

use crate::auth::extractor::cookie_value;
use crate::auth::{AuthUser, password};
use crate::error::{ApiJson, AppError, AppResult, ErrorResponse};
use crate::models::common::OkResponse;
use crate::models::session::ApprovalPendingResponse;
use crate::models::user::{
    APPROVAL_PENDING, AuthResponse, CreateUserDto, ForgotPasswordDto, LoginDto,
    RegisterPendingResponse, ResetCheckResponse, ResetPasswordDto, User, UserResponse,
};
use crate::openapi::ApiResponse;
use crate::services::session_service::{self, DEVICE_COOKIE, DeviceInfo, NewSession};
use crate::services::user_service;
use crate::state::AppState;

/// POST /auth/register
#[utoipa::path(
    post,
    path = "/auth/register",
    tag = "auth",
    request_body = CreateUserDto,
    responses(
        (status = 201, description = "已启用并登录（`REGISTRATION_MODE=open`，或首个账户由本机 / 内网引导批准）；返回 token 并设置 Cookie", body = ApiResponse<AuthResponse>),
        (status = 202, description = "申请已提交，等待管理员批准（`REGISTRATION_MODE=approval`）；不签发 token、不设 Cookie", body = ApiResponse<RegisterPendingResponse>),
        (status = 400, description = "参数校验失败，或未提供邮箱与手机号", body = ErrorResponse),
        (status = 403, description = "REGISTRATION_CLOSED：当前不开放注册", body = ErrorResponse),
        (status = 409, description = "邮箱或手机号已被注册，或其申请近期被拒绝（冷却期内）", body = ErrorResponse),
        (status = 429, description = "REGISTRATION_BUSY：待批准队列已满或同一来源注册过于频繁", body = ErrorResponse),
    )
)]
pub async fn register(
    State(state): State<AppState>,
    parts: Parts,
    ApiJson(dto): ApiJson<CreateUserDto>,
) -> AppResult<Response> {
    let username = dto.username.trim();
    if username.chars().count() < 3 {
        return Err(AppError::BadRequest("用户名至少 3 个字符".into()));
    }
    if dto.password.len() < 8 {
        return Err(AppError::BadRequest("密码至少 8 个字符".into()));
    }

    // 邮箱与手机号至少给一个——否则账户没有任何可登录的标识。
    let email = dto
        .email
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .map(user_service::normalize_email)
        .transpose()?;
    let phone = dto
        .phone
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .map(user_service::normalize_phone)
        .transpose()?;
    if email.is_none() && phone.is_none() {
        return Err(AppError::BadRequest("请至少提供邮箱或手机号".into()));
    }

    let ip = crate::logging::client_ip(
        &parts.headers,
        &parts.extensions,
        state.config.trust_proxy_headers,
    );

    // 用户名不再要求唯一；重复的邮箱/手机号由唯一索引在 service 层转成 409。
    let (user, outcome) = user_service::register(
        &state.db,
        &state.config.registration,
        user_service::NewAccount {
            username,
            password: &dto.password,
            email: email.as_deref(),
            phone: phone.as_deref(),
        },
        user_service::RegisterSource {
            ip: ip.map(|i| i.to_string()),
            is_local: ip.is_some_and(super::admin::is_local),
        },
    )
    .await
    .inspect_err(|e| {
        if matches!(e, AppError::Conflict(_)) {
            crate::audit!(
                warn,
                "user.register",
                "failure",
                reason = "duplicate_identifier",
                username = %username,
                "{}", crate::log_text!(RegisterDuplicate)
            );
        }
    })?;

    crate::audit!(
        info,
        "user.register",
        outcome.as_str(),
        user_id = %user.id,
        username = %user.username,
        "{}", crate::log_text!(RegisterSucceeded)
    );

    if outcome == user_service::RegisterOutcome::Pending {
        // 通知已配对的管理员（入队即返回；聊天不可用也不影响注册）。
        state.chat.notify_registration(&user).await;
        // 待批准：不签发令牌、不设 Cookie。
        let body = ApiResponse::new(RegisterPendingResponse {
            status: "pending_approval",
        });
        return Ok((StatusCode::ACCEPTED, body).into_response());
    }
    // 刚注册的账户：这台设备就是它的第一台设备，不提醒、不审批。
    sign_in(
        &state,
        &parts,
        user,
        "password",
        StatusCode::CREATED,
        true,
        None,
    )
    .await
}

/// POST /auth/login
#[utoipa::path(
    post,
    path = "/auth/login",
    tag = "auth",
    request_body = LoginDto,
    responses(
        (status = 200, description = "登录成功：设置 `auth_token` 与 `device_token` Cookie；从没见过的设备且账户绑定了聊天时，聊天里同时收到「是你吗」提醒", body = ApiResponse<AuthResponse>),
        (status = 202, description = "新设备需批准（账户开了「新设备需批准」且已绑定聊天）：不签发令牌，响应里的 `request_id` 用于轮询 `GET /auth/approval/{request_id}`", body = ApiResponse<ApprovalPendingResponse>),
        (status = 401, description = "认证失败（账户不存在或密码错误）", body = ErrorResponse),
        (status = 403, description = "密码正确但账户未获批准：ACCOUNT_PENDING（等待批准）/ ACCOUNT_REJECTED（已被拒绝）", body = ErrorResponse),
        (status = 409, description = "CHAT_UNAVAILABLE：需要批准，但批准请求暂时发不到聊天", body = ErrorResponse),
        (status = 429, description = "RATE_LIMITED：同一账户的新设备请求过于频繁", body = ErrorResponse),
    )
)]
pub async fn login(
    State(state): State<AppState>,
    parts: Parts,
    ApiJson(dto): ApiJson<LoginDto>,
) -> AppResult<Response> {
    // identifier 可以是邮箱或手机号；两者都规范化后再查，避免大小写/空白错配。
    let identifier = normalize_login_identifier(&dto.identifier);

    let Some(user) = user_service::find_for_login(&state.db, &identifier).await? else {
        crate::audit!(
            warn,
            "auth.login",
            "failure",
            reason = "unknown_user",
            identifier = %crate::services::otp_service::mask(&identifier),
            "{}", crate::log_text!(LoginUnknownUser)
        );
        return Err(AppError::Unauthorized);
    };

    let Some(credential) = user_service::password_credential(&state.db, &user.id).await? else {
        crate::audit!(
            warn,
            "auth.login",
            "failure",
            reason = "no_password_credential",
            user_id = %user.id,
            "{}", crate::log_text!(LoginNoPassword)
        );
        return Err(AppError::Unauthorized);
    };

    if !password::verify(&dto.password, credential.secret.as_deref().unwrap_or("")) {
        crate::audit!(
            warn,
            "auth.login",
            "failure",
            reason = "bad_password",
            user_id = %user.id,
            username = %user.username,
            "{}", crate::log_text!(LoginBadPassword)
        );
        return Err(AppError::Unauthorized);
    }

    // 密码正确才揭示审批状态（错误密码一律 401，不泄露账户是否存在 / 处于何态）。
    if user.is_active == 0 {
        let (reason, err) = if user.approval_status == APPROVAL_PENDING {
            ("pending_approval", AppError::AccountPending)
        } else {
            ("rejected", AppError::AccountRejected)
        };
        crate::audit!(
            warn,
            "auth.login",
            "failure",
            reason = reason,
            user_id = %user.id,
            "{}", crate::log_text!(LoginNotApproved)
        );
        return Err(err);
    }

    crate::audit!(
        info,
        "auth.login",
        "success",
        user_id = %user.id,
        username = %user.username,
        "{}", crate::log_text!(LoginSucceeded)
    );
    sign_in(
        &state,
        &parts,
        user,
        "password",
        StatusCode::OK,
        false,
        None,
    )
    .await
}

/// 登录标识既可能是邮箱也可能是手机号，按形态分别规范化；
/// 规范化失败就原样返回，交给后续查表落到「用户不存在」。
fn normalize_login_identifier(raw: &str) -> String {
    if raw.contains('@') {
        user_service::normalize_email(raw).unwrap_or_else(|_| raw.trim().to_lowercase())
    } else {
        user_service::normalize_phone(raw).unwrap_or_else(|_| raw.trim().to_string())
    }
}

/// POST /auth/forgot — 申请重置密码；无论账户是否存在、是否绑定聊天，回答完全相同。
///
/// 账户已启用且绑定了聊天时，机器人向该私聊发一条 15 分钟、单次有效的重置链接。
/// 回答里不含任何账户信息；唯一会改变回答的是按来源 IP 的限流（429），它只取决于访问者。
#[utoipa::path(
    post,
    path = "/auth/forgot",
    tag = "auth",
    request_body = ForgotPasswordDto,
    responses(
        (status = 200, description = "固定回答：如果该账户绑定了聊天，重置链接已发送", body = ApiResponse<OkResponse>),
        (status = 429, description = "RATE_LIMITED：同一来源 IP 申请过于频繁（15 分钟 10 次）", body = ErrorResponse),
    )
)]
pub async fn forgot_password(
    State(state): State<AppState>,
    parts: Parts,
    ApiJson(dto): ApiJson<ForgotPasswordDto>,
) -> AppResult<ApiResponse<OkResponse>> {
    let ip = crate::logging::client_ip(
        &parts.headers,
        &parts.extensions,
        state.config.trust_proxy_headers,
    )
    .map(|i| i.to_string())
    .unwrap_or_else(|| "unknown".into());
    state
        .chat
        .request_reset(normalize_login_identifier(&dto.identifier), ip)?;
    Ok(ApiResponse::new(OkResponse { ok: true }))
}

/// GET /auth/reset/{token}/check — 检查重置令牌是否仍可用，不消费它。
#[utoipa::path(
    get,
    path = "/auth/reset/{token}/check",
    tag = "auth",
    params(("token" = String, Path, description = "重置链接里的令牌")),
    responses(
        (status = 200, description = "令牌可用", body = ApiResponse<ResetCheckResponse>),
        (status = 409, description = "RESET_LINK_INVALID：已过期、已使用或不存在（三种情形同一回答）", body = ErrorResponse),
    )
)]
pub async fn reset_check(
    State(state): State<AppState>,
    Path(token): Path<String>,
) -> AppResult<ApiResponse<ResetCheckResponse>> {
    let expires_at = state.chat.check_reset(&token).await?;
    Ok(ApiResponse::new(ResetCheckResponse {
        valid: true,
        expires_at,
    }))
}

/// POST /auth/reset — 用重置令牌设置新密码。
///
/// 成功后令牌作废，该账户此前签发的全部登录令牌失效，聊天收到确认；不自动登录。
#[utoipa::path(
    post,
    path = "/auth/reset",
    tag = "auth",
    request_body = ResetPasswordDto,
    responses(
        (status = 200, description = "密码已修改", body = ApiResponse<OkResponse>),
        (status = 400, description = "新密码少于 8 个字符", body = ErrorResponse),
        (status = 409, description = "RESET_LINK_INVALID：已过期、已使用或不存在", body = ErrorResponse),
    )
)]
pub async fn reset_password(
    State(state): State<AppState>,
    ApiJson(dto): ApiJson<ResetPasswordDto>,
) -> AppResult<ApiResponse<OkResponse>> {
    state
        .chat
        .complete_reset(&dto.token, &dto.new_password)
        .await?;
    Ok(ApiResponse::new(OkResponse { ok: true }))
}

/// POST /auth/logout
#[utoipa::path(
    post,
    path = "/auth/logout",
    tag = "auth",
    responses(
        (status = 200, description = "已登出：服务端会话立即结束（令牌作废、SSE 流断开）", body = ApiResponse<OkResponse>,
         headers(("Set-Cookie" = String, description = "清除 auth_token cookie"))),
        (status = 401, description = "认证失败", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn logout(
    State(state): State<AppState>,
    parts: Parts,
    user: AuthUser,
) -> AppResult<(HeaderMap, ApiResponse<OkResponse>)> {
    session_service::end(
        &state.db,
        &state.events,
        &user.user_id,
        Some(&user.session_id),
        None,
        "signed_out",
    )
    .await?;
    crate::audit!(info, "auth.logout", "success", user_id = %user.user_id, "{}", crate::log_text!(Logout));
    let mut headers = HeaderMap::new();
    let secure = secure_suffix(&state, &parts.headers);
    let clear = format!("auth_token=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0{secure}");
    headers.insert(SET_COOKIE, clear.parse().unwrap());
    Ok((headers, ApiResponse::new(OkResponse { ok: true })))
}

/// GET /auth/me
#[utoipa::path(
    get,
    path = "/auth/me",
    tag = "auth",
    responses(
        (status = 200, description = "当前用户信息", body = ApiResponse<UserResponse>),
        (status = 401, description = "认证失败", body = ErrorResponse),
        (status = 404, description = "用户不存在", body = ErrorResponse),
    ),
    security(("cookie_auth" = []), ("bearer_auth" = []))
)]
pub async fn me(
    State(state): State<AppState>,
    user: AuthUser,
) -> AppResult<ApiResponse<UserResponse>> {
    let u = user_service::get(&state.db, &user.user_id).await?;
    let ids = user_service::identities(&state.db, &user.user_id).await?;
    Ok(ApiResponse::new(UserResponse::build(&u, &ids)))
}

// ---- 辅助 ----

/// 登录成功后的统一出口（密码、Google、注册都走这里）：识别设备、开会话、签发令牌。
///
/// - 设备由 Cookie `device_token` 识别（库里只存哈希，按账户记录）；已知设备静默放行；
/// - 新设备：账户开了「新设备需批准」且绑定了聊天 → 202，会话停在 pending，等聊天里点批准；
///   否则照常放行，并向已绑定的聊天发「是你吗」提醒（没绑聊天的账户在设备页看到）；
/// - `trusted`：刚注册的账户，这台设备就是第一台，不提醒也不审批；
/// - `added_method`：这次登录让账户多了一种登录方式（第三方登录经已验证邮箱并入既有账户）：
///   聊天里收到带「不是我，移除」的通知，按钮会移除它并登出这条会话。
pub(crate) async fn sign_in(
    state: &AppState,
    parts: &Parts,
    user: User,
    method: &str,
    status: StatusCode,
    trusted: bool,
    added_method: Option<&str>,
) -> AppResult<Response> {
    let device = DeviceInfo::new(
        parts.headers.get(USER_AGENT).and_then(|v| v.to_str().ok()),
        crate::logging::client_ip(
            &parts.headers,
            &parts.extensions,
            state.config.trust_proxy_headers,
        ),
    );
    let presented = cookie_value(&parts.headers, DEVICE_COOKIE).map(|t| {
        let hash = crate::chat::digest(&t);
        (t, hash)
    });
    let known_device = match &presented {
        Some((_, hash)) => session_service::device_known(&state.db, &user.id, hash).await?,
        None => false,
    };
    // 已知设备沿用它的令牌；否则换一个新的（清除 Cookie 或被「不是我」忘掉的设备都从头来）。
    let (device_token, device_hash) = match presented {
        Some(p) if known_device => p,
        _ => session_service::new_device_token(),
    };
    let new_device = !known_device && !trusted;
    let new_session = NewSession {
        user_id: &user.id,
        device_hash: &device_hash,
        device: &device,
        auth_method: method,
        new_device,
    };

    let device_cookie = build_device_cookie(state, &parts.headers, &device_token)
        .parse()
        .unwrap();

    if new_device
        && user.approve_new_devices == 1
        && let Some(pending) = state.chat.request_approval(&user, &new_session).await?
    {
        if let Some(provider) = added_method {
            state.chat.notify_method_added(
                user.id.clone(),
                pending.session_id.clone(),
                provider.to_string(),
            );
        }
        let body = ApiResponse::new(ApprovalPendingResponse {
            status: "pending_approval",
            request_id: pending.request_id,
            expires_at: pending.expires_at,
            chat_name: pending.chat_name,
            device_label: device.label,
            ip: device.ip,
        });
        let mut headers = HeaderMap::new();
        headers.insert(SET_COOKIE, device_cookie);
        return Ok((StatusCode::ACCEPTED, headers, body).into_response());
    }

    let started = session_service::start(&state.db, &state.config, &new_session).await?;
    session_service::remember_device(&state.db, &user.id, &device_hash).await?;
    if let Some(provider) = added_method {
        state
            .chat
            .notify_method_added(user.id.clone(), started.id.clone(), provider.to_string());
    }
    if new_device {
        state
            .chat
            .alert_new_sign_in(user.id.clone(), started.id, device);
    }
    let mut headers = HeaderMap::new();
    headers.append(
        SET_COOKIE,
        build_auth_cookie(state, &parts.headers, &started.token)
            .parse()
            .unwrap(),
    );
    headers.append(SET_COOKIE, device_cookie);
    let ids = user_service::identities(&state.db, &user.id).await?;
    let body = AuthResponse {
        token: started.token,
        expires_at: started.expires_at,
        user: UserResponse::build(&user, &ids),
    };
    Ok((status, headers, ApiResponse::new(body)).into_response())
}

/// Cookie 的 `Secure` 后缀：只在这次请求本身是 HTTPS 时加（见 [`crate::logging::request_is_https`]）。
fn secure_suffix(state: &AppState, headers: &HeaderMap) -> &'static str {
    if crate::logging::request_is_https(headers, state.config.trust_proxy_headers) {
        "; Secure"
    } else {
        ""
    }
}

/// 构造 auth_token Set-Cookie 值。
pub(crate) fn build_auth_cookie(state: &AppState, headers: &HeaderMap, token: &str) -> String {
    let max_age = state.config.jwt_expires_in_hours * 3600;
    let secure = secure_suffix(state, headers);
    format!("auth_token={token}; HttpOnly; SameSite=Lax; Path=/; Max-Age={max_age}{secure}")
}

/// 构造 device_token Set-Cookie 值：长期有效，HttpOnly，只用来认设备。
fn build_device_cookie(state: &AppState, headers: &HeaderMap, token: &str) -> String {
    let max_age = session_service::DEVICE_COOKIE_MAX_AGE;
    let secure = secure_suffix(state, headers);
    format!("{DEVICE_COOKIE}={token}; HttpOnly; SameSite=Lax; Path=/; Max-Age={max_age}{secure}")
}
